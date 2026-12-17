import { randomUUID, createHash } from "node:crypto";
import catalog from "./catalog.mjs";
import { handleAuth } from "./auth.mjs";
import { processPaymentEvent, verifyStripeSignature } from "./payment-events.mjs";

export const PAYMENT_BASE = "https://api.stripe.com";
const json = (body, status = 200) => Response.json(body, { status });
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const priceFor = (env, key) => { const item = (env.SHIPSITE_ENVIRONMENT === "production" ? catalog.live : catalog.test)[key]; return item ? { ...item, tier: key.replace(/-year$/, "") } : null; };
async function readAccount(request, env) { const me = await handleAuth(request, env, "/api/auth/me"); if (!me.ok) return null; const data = await me.json(); const email = data.user?.email; return email ? { account: email, email } : null; }
const providerId = (value) => typeof value === "string" ? value : value && typeof value.id === "string" ? value.id : "";
const isLiveKey = (key) => /^(?:sk|rk)_live_/.test(String(key || ""));
const normalAmounts = { monthly: { creator: 900, studio: 1800 }, annual: { creator: 9000, studio: 18000 } };

export async function stripeRequest(env, method, path, params) {
  const key = env.SHIPSITE_ENVIRONMENT === "preview" ? env.PAYMENT_TEST_SECRET_KEY : env.PAYMENT_SECRET_KEY;
  if (!key) throw new Error("stripe_not_connected");
  const response = await fetch(`${PAYMENT_BASE}/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: params ? new URLSearchParams(params) : undefined,
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error?.message || "stripe_error");
  return payload;
}

export async function paidRecord(env, customer) {
  if (!env.DB || !customer) return null;
  return env.DB.prepare("SELECT * FROM billing_accounts WHERE customer=?1").bind(customer).first();
}

/** Compatibility fallback for subscriptions created before local-order metadata.
 * New orders never need a Stripe API read during webhook processing. */
export async function sync(env, customer) {
  if (!env.DB || !customer) return null;
  const subscriptions = await stripeRequest(env, "GET", `subscriptions?customer=${encodeURIComponent(customer)}&status=all&expand%5B%5D=latest_invoice.payment_intent&limit=1`);
  const subscription = subscriptions.data?.[0];
  if (!subscription) return null;
  const item = subscription.items?.data?.[0];
  const productId = providerId(item?.price?.product), customerId = providerId(subscription.customer);
  const invoice = subscription.latest_invoice;
  const email = invoice?.customer_email || "";
  const record = { account: sha256(customerId), tier: item?.price?.id === env.STRIPE_PRICE_CREATOR || item?.price?.id === env.STRIPE_PRICE_CREATOR_ANNUAL ? "creator" : "studio", status: subscription.status, customer: customerId, email };
  await env.DB.prepare(`INSERT INTO billing_accounts(account,customer,email,tier,status,updated_at) VALUES (?1,?2,?3,?4,?5,datetime('now'))
    ON CONFLICT(account) DO UPDATE SET customer=excluded.customer,email=COALESCE(NULLIF(excluded.email,''),billing_accounts.email),tier=excluded.tier,status=excluded.status,updated_at=datetime('now')`)
    .bind(record.account, record.customer, record.email, record.tier, record.status).run();
  return record;
}

async function legacyStatements(env, event, object) {
  const customer = providerId(object.customer);
  if (!customer) return [];
  const existing = await paidRecord(env, customer);
  const record = existing || await sync(env, customer);
  if (!record) return [];
  const statements = [];
  if (event.type === "invoice.paid") {
    const invoiceId = providerId(object), amount = Number(object.amount_paid) / 100;
    statements.push(env.DB.prepare(`INSERT INTO billing_accounts(account,customer,tier,status,period_end,updated_at) VALUES (?1,?2,?3,'active',?4,datetime('now'))
      ON CONFLICT(account) DO UPDATE SET tier=excluded.tier,status='active',period_end=excluded.period_end,updated_at=datetime('now')`)
      .bind(record.account, customer, record.tier, Number(object.lines?.data?.[0]?.period?.end || 0) || null));
    if (Number.isInteger(amount * 100) && amount > 0 && invoiceId) {
      statements.push(env.DB.prepare(`INSERT OR IGNORE INTO payment_events_analytics(event_id,event_type,tier,amount_usd,currency,account,reference,created_at)
        VALUES (?1,'renewal',?2,?3,?4,?5,?6,datetime('now'))`)
        .bind(createHash("sha256").update(`renewal:${invoiceId}`).digest("hex"), record.tier, amount, object.currency || "usd", record.account, invoiceId));
    }
  } else {
    const item = object.items?.data?.[0];
    const status = event.type === "customer.subscription.deleted" ? "canceled" : object.status;
    const periodEnd = Number(object.current_period_end || item?.current_period_end || 0) || null;
    statements.push(env.DB.prepare(`INSERT INTO billing_accounts(account,customer,tier,status,period_end,updated_at) VALUES (?1,?2,?3,?4,?5,datetime('now'))
      ON CONFLICT(account) DO UPDATE SET customer=excluded.customer,tier=excluded.tier,status=excluded.status,period_end=excluded.period_end,updated_at=datetime('now')`)
      .bind(record.account, customer, record.tier, status, periodEnd));
  }
  return statements;
}

export async function paymentPlan(env, account) {
  const base = await planResponse(env);
  if (!account?.account || !env.DB) return base;
  const row = await env.DB.prepare("SELECT tier,status FROM billing_accounts WHERE account=?1").bind(account.account).first();
  const tier = row?.status === "active" ? row.tier : "free";
  return { ...base, authenticated: true, account: account.account, plan: tier, tier, limits: base.limits[tier] || base.limits.free };
}

async function resolveCustomer(env, accountId, email) {
  const account = await env.DB.prepare("SELECT * FROM billing_accounts WHERE account=?1").bind(accountId).first();
  if (account?.customer) return account.customer;
  const existing = await stripeRequest(env, "GET", `customers?email=${encodeURIComponent(email)}&limit=1`);
  const customer = existing.data?.[0] || await stripeRequest(env, "POST", "customers", { email, "metadata[shipsite_project_id]": env.SHIPSITE_PROJECT_ID, "metadata[shipsite_account_id]": accountId });
  await env.DB.prepare(`INSERT INTO billing_accounts(account,customer,email,tier,status,updated_at) VALUES (?1,?2,?3,'free','inactive',datetime('now'))
    ON CONFLICT(account) DO UPDATE SET customer=excluded.customer,email=excluded.email,updated_at=datetime('now')`).bind(accountId, customer.id, email).run();
  return customer.id;
}

export async function handlePaymentRequest(request, env) {
  const url = new URL(request.url);
  const planKey = url.searchParams.get("plan") || "creator";
  const plan = priceFor(env, planKey);
  if (!plan) return json({ error: "invalid_plan" }, 400);
  const account = await readAccount(request, env);
  if (!account) return new Response(null, { status: 303, headers: { Location: `${url.origin}/api/auth/google?return_to=${encodeURIComponent(`/pricing/?plan=${plan.tier}`)}` } });
  if (!env.DB || !env.SHIPSITE_PROJECT_ID) return json({ error: "stripe_not_connected" }, 503);
  const project = env.SHIPSITE_PROJECT_ID;
  const customer = await resolveCustomer(env, account.account, account.email);
  const subscriptions = await stripeRequest(env, "GET", `subscriptions?customer=${encodeURIComponent(customer)}&status=all&limit=100`);
  const firstPurchase = !(subscriptions.data || []).some((subscription) => subscription.status !== "incomplete_expired");
  const coupon = firstPurchase && (plan.tier === "creator" ? env.STRIPE_COUPON_CREATOR_INTRO : env.STRIPE_COUPON_STUDIO_INTRO);
  const period = planKey.endsWith("-annual") ? "annual" : "monthly";
  const amount = coupon && plan.tier === "creator" && period === "monthly" ? 700 : normalAmounts[period][plan.tier];
  const regularAmount = normalAmounts[period][plan.tier];
  const localOrder = `fv_${randomUUID()}`;
  await env.DB.prepare(`INSERT INTO payment_orders(local_order,project,account,customer,tier,price,product,amount,regular_amount,currency,status)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,'usd','pending')`)
    .bind(localOrder, project, account.account, customer, plan.tier, plan.price, plan.product, amount, regularAmount).run();
  const metadata = {
    shipsite_project_id: project,
    shipsite_tier_id: plan.tier,
    shipsite_local_order: localOrder,
    shipsite_order_id: localOrder,
    shipsite_account_id: account.account,
  };
  const params = {
    mode: "subscription", customer, success_url: `${url.origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${url.origin}/pricing/?canceled=1`, client_reference_id: account.account,
    "line_items[0][price]": plan.price, "line_items[0][quantity]": "1",
    "metadata[shipsite_project_id]": project,
    "subscription_data[metadata][shipsite_project_id]": project,
    "payment_intent_data[metadata][shipsite_project_id]": project,
  };
  for (const [key, value] of Object.entries(metadata)) {
    params[`metadata[${key}]`] = value;
    params[`subscription_data[metadata][${key}]`] = value;
    params[`payment_intent_data[metadata][${key}]`] = value;
  }
  if (coupon) params["discounts[0][coupon]"] = coupon;
  const session = await stripeRequest(env, "POST", "checkout/sessions", params);
  if (!session.url) return json({ error: "checkout_unavailable" }, 502);
  await env.DB.prepare("UPDATE payment_orders SET checkout_session=?2,updated_at=datetime('now') WHERE local_order=?1 AND checkout_session IS NULL").bind(localOrder, session.id).run();
  return new Response(null, { status: 303, headers: { Location: session.url, "Cache-Control": "no-store" } });
}

export async function handlePaymentReturn(request, env) {
  // Redirects prove no payment. A verified direct or relay event is the only
  // operation allowed to change billing_accounts or payment_orders.
  const url = new URL(request.url);
  const session = url.searchParams.get("session_id") || "";
  return new Response(null, { status: 303, headers: { Location: `${url.origin}/pricing/?purchase=pending${session ? "&session=" + encodeURIComponent(session) : ""}` } });
}

/** Map a processing failure to its own status: validation rejections keep their
 * 4xx (Stripe must not retry a foreign or malformed event forever), while a
 * failed write answers 5xx so the delivery is retried. */
function eventFailure(error) {
  if (error && Number.isInteger(error.status) && error.code) return json({ error: error.code }, error.status);
  console.error("payment_event_failed", error instanceof Error ? error.message : "unknown");
  return json({ error: "write_failed" }, 500);
}

export async function handlePaymentWebhook(request, env) {
  const body = await request.text();
  const secret = env.SHIPSITE_ENVIRONMENT === "preview" ? env.PAYMENT_TEST_WEBHOOK_SECRET : env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || !await verifyStripeSignature(body, request.headers.get("Stripe-Signature"), secret)) return json({ error: "invalid_signature" }, 400);
  let event;
  try { event = JSON.parse(body); } catch { return json({ error: "invalid_event" }, 400); }
  try {
    return await processPaymentEvent({ event, body, env, source: "direct", legacySync: (current, object) => legacyStatements(env, current, object) });
  } catch (error) { return eventFailure(error); }
}

/** A relay has its own credential and trust boundary. It cannot fall back to
 * Stripe's direct webhook secret, and its probe performs no database access. */
export async function handlePaymentRelay(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const secret = env.OWNER_RELAY_SECRET;
  if (!secret) return json({ error: "relay_not_configured" }, 503);
  const body = await request.text();
  if (!await verifyStripeSignature(body, request.headers.get("Stripe-Signature"), secret)) return json({ error: "invalid_signature" }, 400);
  let event;
  try { event = JSON.parse(body); } catch { return json({ error: "invalid_event" }, 400); }
  if (event?.type === "shipsite.relay.probe") {
    const object = event.data?.object || {};
    const project = object.project || event.project || object.metadata?.shipsite_project_id;
    const host = object.host || event.host || object.metadata?.host;
    if (project !== env.SHIPSITE_PROJECT_ID) return json({ error: "foreign_project" }, 403);
    if (host !== new URL(request.url).host) return json({ error: "host_mismatch" }, 403);
    return new Response(null, { status: 204 });
  }
  try {
    return await processPaymentEvent({ event, body, env, source: "relay" });
  } catch (error) { return eventFailure(error); }
}

export async function handlePortal(request, env) {
  const account = await readAccount(request, env);
  if (!account) return json({ error: "unauthorized" }, 401);
  const record = await env.DB.prepare("SELECT customer FROM billing_accounts WHERE account=?1").bind(account.account).first();
  if (!record?.customer) return json({ error: "no_subscription" }, 404);
  const url = new URL(request.url);
  const session = await stripeRequest(env, "POST", "billing_portal/sessions", { customer: record.customer, return_url: `${url.origin}/pricing/` });
  return json({ url: session.url });
}

export async function payment(request, env, url = new URL(request.url)) {
  if (url.pathname === "/api/pay/relay") return handlePaymentRelay(request, env);
  if (url.pathname === "/api/pay/webhook") return handlePaymentWebhook(request, env);
  if (url.pathname === "/api/pay/return") return handlePaymentReturn(request, env);
  if (url.pathname === "/api/pay/portal") {
    const result = await handlePortal(request, env);
    if (result.status === 200) { const data = await result.json(); return new Response(null, { status: 303, headers: { Location: data.url, "Cache-Control": "no-store" } }); }
    return result;
  }
  if (url.pathname === "/api/pay/checkout") return handlePaymentRequest(request, env);
  if (url.pathname === "/api/pay/status") {
    const key = env.SHIPSITE_ENVIRONMENT === "production" ? env.PAYMENT_SECRET_KEY : env.PAYMENT_TEST_SECRET_KEY;
    const tiers = env.SHIPSITE_ENVIRONMENT === "production" ? catalog.live : catalog.test;
    return json({ ok: true, keysBound: Boolean(key), mode: isLiveKey(key) ? "live" : "test", project: env.SHIPSITE_PROJECT_ID, products: Object.fromEntries(Object.entries(tiers).map(([id, value]) => [id, value.product])) });
  }
  return json({ error: "not_found" }, 404);
}
