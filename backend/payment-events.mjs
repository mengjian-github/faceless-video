import { createHash } from "node:crypto";

const TOLERANCE_SECONDS = 300;
const json = (value, status = 200) => Response.json(value, { status });
const id = (value) => typeof value === "string" ? value : value && typeof value.id === "string" ? value.id : "";
const text = (value) => typeof value === "string" ? value : "";
const metadata = (object) => object && object.metadata && typeof object.metadata === "object" ? object.metadata : {};
const localOrderOf = (object) => text(metadata(object).shipsite_local_order || metadata(object).shipsite_order_id);
const projectOf = (object) => text(metadata(object).shipsite_project_id);

class EventError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const requireField = (condition, code, status = 422) => { if (!condition) throw new EventError(status, code); };
const digest = (body) => createHash("sha256").update(body).digest("hex");
const analyticsId = (value) => createHash("sha256").update(value).digest("hex");

/** Verify the exact signed bytes. All signature comparisons have equal-length,
 * constant-time inputs; a malformed signature never selects a cheaper path. */
export async function verifyStripeSignature(body, header, secret, tolerance = TOLERANCE_SECONDS, now = Date.now()) {
  const fields = new Map();
  for (const part of text(header).split(",")) {
    const at = part.indexOf("=");
    if (at < 1) continue;
    const key = part.slice(0, at).trim(), value = part.slice(at + 1).trim();
    if (!fields.has(key)) fields.set(key, []);
    fields.get(key).push(value);
  }
  const stamps = fields.get("t") || [], signatures = (fields.get("v1") || []).filter((v) => /^[a-f0-9]{64}$/i.test(v));
  if (stamps.length !== 1 || !/^\d+$/.test(stamps[0]) || !signatures.length) return false;
  const timestamp = Number(stamps[0]);
  if (!Number.isSafeInteger(timestamp) || Math.abs(Math.floor(now / 1000) - timestamp) > tolerance) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${stamps[0]}.${body}`));
  const expected = new Uint8Array(signed);
  return signatures.some((signature) => {
    const candidate = Uint8Array.from(signature.match(/.{2}/g), (pair) => parseInt(pair, 16));
    if (candidate.length !== expected.length) return false;
    let difference = 0;
    for (let index = 0; index < expected.length; index++) difference |= expected[index] ^ candidate[index];
    return difference === 0;
  });
}

async function storedEvent(db, eventId) {
  return db.prepare("SELECT event_id,fingerprint FROM payment_events WHERE event_id=?1").bind(eventId).first();
}
async function duplicateOrNull(db, eventId, fingerprint) {
  if (!eventId) return null;
  const existing = await storedEvent(db, eventId);
  if (!existing) return null;
  if (existing.fingerprint !== fingerprint) throw new EventError(409, "idempotency_conflict");
  return json({ received: true, duplicate: true });
}
async function findOrder(db, object, type) {
  const local = localOrderOf(object);
  if (local) return db.prepare("SELECT * FROM payment_orders WHERE local_order=?1").bind(local).first();
  const candidates = type.startsWith("checkout.session.")
    ? [["checkout_session", id(object)], ["subscription", id(object.subscription)]]
    : type.startsWith("customer.subscription.")
      ? [["subscription", id(object)]]
      : type === "charge.refunded"
        ? [["charge", id(object)], ["payment_intent", id(object.payment_intent)]]
        : [["payment_intent", id(object.payment_intent)], ["charge", id(object.charge)]];
  for (const [column, value] of candidates) {
    if (!value) continue;
    const order = await db.prepare(`SELECT * FROM payment_orders WHERE ${column}=?1`).bind(value).first();
    if (order) return order;
  }
  return null;
}
function validateOrder(order, object, env) {
  requireField(order.project === env.SHIPSITE_PROJECT_ID, "foreign_project", 403);
  const eventProject = projectOf(object);
  requireField(!eventProject || eventProject === order.project, "foreign_project", 403);
  requireField(order.account && order.tier && order.price && order.product && order.currency, "incomplete_order");
  requireField(Number.isInteger(order.amount) && Number.isInteger(order.regular_amount), "expected_amount_missing");
  const local = localOrderOf(object);
  requireField(!local || local === order.local_order, "foreign_order", 403);
  const customer = id(object.customer);
  requireField(!order.customer || !customer || customer === order.customer, "buyer_mismatch", 403);
}
/** The version the server itself knows, validated, or null: server event
 * writers never trust a version claimed from the browser, and omit rather than
 * invent one. */
export const eventVersion = (env) => typeof env?.SHIPSITE_EVENT_VERSION === "string" && /^ver_[a-zA-Z0-9_.-]{1,124}$/.test(env.SHIPSITE_EVENT_VERSION) ? env.SHIPSITE_EVENT_VERSION : null;

function analyticsInsert(env, db, account, tier, eventType, amount, currency, reference) {
  const version = eventVersion(env);
  return db.prepare("INSERT OR IGNORE INTO payment_events_analytics(event_id,event_type,tier,amount_usd,currency,account,reference,site_version_id,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,datetime('now'))")
    .bind(analyticsId(`${eventType}:${reference}`), eventType, tier || null, amount, currency, account || null, reference, version);
}
function billingStatement(db, order, status, periodEnd = null, customer = order.customer) {
  return db.prepare(`INSERT INTO billing_accounts(account,customer,tier,status,period_end,paid,updated_at) VALUES (?1,?2,?3,?4,?5,?6,datetime('now'))
    ON CONFLICT(account) DO UPDATE SET customer=COALESCE(excluded.customer,billing_accounts.customer),tier=excluded.tier,status=excluded.status,period_end=excluded.period_end,paid=excluded.paid,updated_at=datetime('now')`)
    .bind(order.account, customer, status === "active" ? order.tier : "free", status, periodEnd, status === "active" ? 1 : 0);
}
async function commit(db, event, fingerprint, source, localOrder, statements) {
  try {
    await db.batch([
      db.prepare("INSERT INTO payment_events(event_id,fingerprint,event_type,local_order,source) VALUES (?1,?2,?3,?4,?5)")
        .bind(event.id, fingerprint, event.type, localOrder || null, source),
      ...statements,
    ]);
  } catch (error) {
    const existing = await storedEvent(db, event.id).catch(() => null);
    if (existing && existing.fingerprint === fingerprint) return json({ received: true, duplicate: true });
    console.error("payment_event_commit_failed", event.type, error instanceof Error ? error.message : "storage error");
    throw new EventError(500, "event_commit_failed");
  }
  return json({ received: true });
}

function subscriptionDetails(object) {
  const items = Array.isArray(object.items?.data) ? object.items.data : [];
  requireField(items.length === 1, "expected_price_required");
  const item = items[0], price = item.price || {};
  return { item, price, periodEnd: Number(object.current_period_end || item.current_period_end || 0) };
}
function validatePrice(order, price) {
  requireField(id(price) === order.price, "unexpected_price", 403);
  requireField(!price.product || id(price.product) === order.product, "unexpected_product", 403);
  requireField(!price.currency || String(price.currency).toLowerCase() === order.currency, "unexpected_currency", 403);
  if (price.unit_amount != null) requireField(Number(price.unit_amount) === order.regular_amount, "unexpected_amount", 403);
}

/** Handle one already authenticated event. The event row and every local effect
 * commit in one D1 batch, so a 200 response never precedes a partial write. */
export async function processPaymentEvent({ event, body, env, source = "direct", legacySync = null }) {
  if (!env.DB) return json({ error: "stripe_not_connected" }, 503);
  const db = env.DB, object = event.data?.object;
  if (!object || typeof event.type !== "string") return json({ error: "invalid_event" }, 400);

  if (event.type === "shipsite.relay.probe") return json({ error: "probe_requires_http_context" }, 400);
  requireField(typeof event.id === "string" && event.id.length > 0, "event_id_required", 400);
  // The fingerprint is derived from the canonical event, never from the raw
  // signed bytes: the direct webhook and the shared relay authenticate
  // different bytes, so a retry arriving by the other path must still dedupe
  // by event id instead of raising 409 idempotency_conflict.
  const fingerprint = digest(body ?? JSON.stringify(event));
  const duplicate = await duplicateOrNull(db, event.id, fingerprint);
  if (duplicate) return duplicate;

  const expectedLive = env.SHIPSITE_ENVIRONMENT === "production";
  requireField(event.livemode === expectedLive, "wrong_event_mode", 400);
  requireField(event.livemode === true || env.SHIPSITE_ENVIRONMENT === "preview", "wrong_event_mode", 400);
  requireField(Number.isInteger(event.created) && event.created > 0, "event_created_required");

  const supported = ["checkout.session.completed", "checkout.session.async_payment_succeeded", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "charge.refunded", "refund.created", "refund.updated", "invoice.paid"];
  if (!supported.includes(event.type)) {
    if (source === "relay") return json({ error: "unsupported_event" }, 400);
    return commit(db, event, fingerprint, source, null, []);
  }

  let order = await findOrder(db, object, event.type);
  if (!order && event.type === "invoice.paid" && id(object.subscription)) {
    order = await db.prepare("SELECT * FROM payment_orders WHERE subscription=?1").bind(id(object.subscription)).first();
  }
  if (!order) {
    // Existing subscriptions created before local-order metadata keep the
    // original direct callback behavior. Relay traffic must name a local order.
    if (source === "direct" && legacySync && ["invoice.paid", "customer.subscription.updated", "customer.subscription.deleted"].includes(event.type)) {
      const statements = await legacySync(event, object);
      return commit(db, event, fingerprint, source, null, statements);
    }
    return json({ error: "order_not_found" }, 422);
  }
  validateOrder(order, object, env);
  const statements = [];

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    requireField(localOrderOf(object) === order.local_order, "local_order_required");
    requireField(projectOf(object) === order.project, "project_required", 403);
    requireField(id(object) && id(object.customer), "buyer_required");
    requireField(!order.customer || order.customer === id(object.customer), "buyer_mismatch", 403);
    requireField(object.currency === order.currency, "unexpected_currency", 403);
    requireField(!order.checkout_session || order.checkout_session === id(object), "provider_reference_conflict", 409);
    const subscription = id(object.subscription), intent = id(object.payment_intent);
    if (order.subscription && order.subscription !== subscription) throw new EventError(409, "provider_reference_conflict");
    const settled = String(object.payment_status) === "paid";
    if (settled) requireField(Number(object.amount_total) === order.amount, "unexpected_checkout_amount", 403);
    if (!settled) {
      // Not settled: no entitlement, no purchase revenue, and the order keeps
      // its own status. Only the provider references are stored, so a later
      // settled event for this same session still resolves the order.
      statements.push(db.prepare(`UPDATE payment_orders SET customer=COALESCE(customer,?2),checkout_session=COALESCE(checkout_session,?3),
        subscription=COALESCE(subscription,?4),payment_intent=COALESCE(?5,payment_intent),updated_at=datetime('now') WHERE local_order=?1`)
        .bind(order.local_order, id(object.customer), id(object), subscription || null, intent || null));
      return commit(db, event, fingerprint, source, order.local_order, statements);
    }
    requireField(subscription, "subscription_required");
    const terminal = ["canceled", "refunded"].includes(order.status);
    statements.push(db.prepare(`UPDATE payment_orders SET customer=?2,checkout_session=?3,subscription=?4,payment_intent=COALESCE(?5,payment_intent),
      status=CASE WHEN status IN ('canceled','refunded') THEN status ELSE 'active' END,event_created=MAX(event_created,?6),updated_at=datetime('now') WHERE local_order=?1`)
      .bind(order.local_order, id(object.customer), id(object), subscription, intent || null, event.created));
    if (!terminal) statements.push(billingStatement(db, order, "active", order.period_end, id(object.customer)));
    statements.push(analyticsInsert(env, db, order.account, order.tier, "purchase", Number(object.amount_total) / 100, object.currency, id(object)));
  } else if (event.type.startsWith("customer.subscription.")) {
    const { price, periodEnd } = subscriptionDetails(object);
    requireField(id(object) === order.subscription || !order.subscription, "subscription_mismatch", 403);
    requireField(projectOf(object) === order.project || source === "direct", "project_required", 403);
    requireField(localOrderOf(object) === order.local_order || source === "direct", "local_order_required");
    requireField(id(object.customer), "buyer_required");
    validatePrice(order, price);
    requireField(Number.isInteger(periodEnd) && periodEnd > 0, "period_end_required");
    const deleted = event.type === "customer.subscription.deleted";
    const status = text(object.status);
    // A subscription status alone is not a payment: the paid active
    // entitlement is granted only when the order already carries a settled
    // checkout (order.status === "active", verified as payment_status=paid
    // against the order's amount) or the event itself carries the paid first
    // invoice for the order's exact amount and currency. A trialing status is
    // not a payment either: it is preserved separately as an unpaid row that
    // grants no tier and no access.
    const invoice = object.latest_invoice && typeof object.latest_invoice === "object" ? object.latest_invoice : null;
    const invoicePaid = invoice !== null && invoice.status === "paid"
      && Number(invoice.amount_paid) === order.amount
      && (!invoice.currency || String(invoice.currency).toLowerCase() === order.currency);
    const paidActive = !deleted && status === "active" && (order.status === "active" || invoicePaid);
    const trial = !deleted && status === "trialing" && !paidActive;
    const lapsing = ["past_due", "unpaid", "incomplete_expired"].includes(status);
    const next = deleted ? "canceled" : paidActive ? "active" : lapsing ? "canceled" : order.status;
    const stale = event.created < order.event_created || order.status === "refunded";
    if (!stale) {
      statements.push(db.prepare(`UPDATE payment_orders SET subscription=?2,status=?3,period_end=?4,event_created=?5,updated_at=datetime('now')
        WHERE local_order=?1 AND event_created<=?5 AND status<>'refunded'`).bind(order.local_order, id(object), next, periodEnd, event.created));
      if (paidActive || deleted || lapsing) {
        statements.push(billingStatement(db, order, next, periodEnd, id(object.customer)));
      } else if (trial) {
        statements.push(billingStatement(db, order, "trialing", periodEnd, id(object.customer)));
      }
      // An active status with no verified payment behind it touches neither
      // the entitlement nor the order status: the order keeps its own status
      // and only records the subscription and period, so a later settled
      // checkout event still grants exactly once.
    }
  } else if (event.type === "charge.refunded") {
    requireField(id(object), "provider_reference_required");
    requireField(object.currency === order.currency, "unexpected_currency", 403);
    const amount = Number(object.amount), refunded = Number(object.amount_refunded);
    requireField([order.amount, order.regular_amount].includes(amount) && refunded > 0 && refunded <= amount, "unexpected_refund_amount", 403);
    const reference = id(object.refunds?.data?.[0]) || `charge:${id(object)}`;
    statements.push(db.prepare("INSERT OR IGNORE INTO payment_refunds(refund_reference,local_order,amount,currency) VALUES (?1,?2,?3,?4)").bind(reference, order.local_order, refunded, object.currency));
    statements.push(db.prepare("UPDATE payment_orders SET charge=COALESCE(charge,?2),updated_at=datetime('now') WHERE local_order=?1").bind(order.local_order, id(object)));
    if (event.created >= order.event_created && order.status !== "refunded") {
      statements.push(db.prepare("UPDATE payment_orders SET status='refunded',event_created=?2,updated_at=datetime('now') WHERE local_order=?1 AND event_created<=?2").bind(order.local_order, event.created));
      statements.push(billingStatement(db, order, "canceled", order.period_end));
    }
    statements.push(analyticsInsert(env, db, order.account, order.tier, "refund", refunded / 100, object.currency, reference));
  } else if (event.type === "refund.created" || event.type === "refund.updated") {
    requireField(id(object) && (id(object.payment_intent) || id(object.charge)), "provider_reference_required");
    requireField(object.currency === order.currency, "unexpected_currency", 403);
    const amount = Number(object.amount);
    requireField(Number.isInteger(amount) && amount > 0 && amount <= order.regular_amount, "unexpected_refund_amount", 403);
    const failed = ["failed", "canceled"].includes(object.status);
    if (!failed) {
      statements.push(db.prepare("INSERT OR IGNORE INTO payment_refunds(refund_reference,local_order,amount,currency) VALUES (?1,?2,?3,?4)").bind(id(object), order.local_order, amount, object.currency));
      if (event.created >= order.event_created && order.status !== "refunded") {
        statements.push(db.prepare("UPDATE payment_orders SET status='refunded',event_created=?2,updated_at=datetime('now') WHERE local_order=?1 AND event_created<=?2").bind(order.local_order, event.created));
        statements.push(billingStatement(db, order, "canceled", order.period_end));
      }
      statements.push(analyticsInsert(env, db, order.account, order.tier, "refund", amount / 100, object.currency, id(object)));
    }
  } else if (event.type === "invoice.paid") {
    const amount = Number(object.amount_paid), currency = text(object.currency);
    requireField(id(object) && id(object.subscription) === order.subscription, "provider_reference_conflict", 403);
    requireField(currency === order.currency && amount > 0 && amount <= order.regular_amount, "unexpected_invoice_amount", 403);
    statements.push(analyticsInsert(env, db, order.account, order.tier, "renewal", amount / 100, currency, id(object)));
  }
  return commit(db, event, fingerprint, source, order.local_order, statements);
}

/** Shared fulfillment for both authenticated paths: the direct
 * /api/pay/webhook handler (after verifyStripeSignature on the raw bytes) and
 * the platform relay (after handleShipsiteRelay's OWNER_RELAY_SECRET check).
 * The event arrives ALREADY VERIFIED — no signature or relay-secret check
 * happens here. Both paths pass body: undefined, so processPaymentEvent
 * fingerprints the canonical event and dedupes by event id + order across
 * webhook and relay. Resolves {received:true} only after the D1 batch
 * commits; throws EventError on failure. */
export async function fulfillStripeEvent(event, env, options = {}) {
  return processPaymentEvent({ event, body: undefined, env, source: options.source ?? "relay", legacySync: options.legacySync ?? null });
}
