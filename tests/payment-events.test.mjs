import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { processPaymentEvent } from "../backend/payment-events.mjs";

// Offline regression tests for verified payment effects. They run against a
// local SQLite copy of the site's own migrations: no network, no credentials,
// no provider call, and no hosted checkout.

const PROJECT = "proj_test";
const ORDER = "fv_order_1";
const ACCOUNT = "buyer@example.com";
const PRICE = "price_creator_month";
const PRODUCT = "prod_creator";

const migrationsDir = new URL("../migrations/", import.meta.url);

function openDb() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(new URL(file, migrationsDir), "utf8"));
  }
  const db = {
    batches: 0,
    failNextBatch: false,
    prepare(sql) {
      const run = (values) => sqlite.prepare(sql).run(...values);
      return {
        sql,
        values: [],
        bind(...values) { return { sql, values, async first() { const row = sqlite.prepare(sql).get(...values); return row ? { ...row } : null; }, async run() { return run(values); } }; },
        async first() { const row = sqlite.prepare(sql).get(); return row ? { ...row } : null; },
        async run() { return run([]); },
      };
    },
    async batch(statements) {
      db.batches += 1;
      if (db.failNextBatch) { db.failNextBatch = false; throw new Error("simulated write failure"); }
      sqlite.exec("BEGIN");
      try {
        for (const statement of statements) sqlite.prepare(statement.sql).run(...statement.values);
        sqlite.exec("COMMIT");
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
      return statements.map(() => ({ success: true }));
    },
  };
  return { sqlite, db };
}

function seedOrder(sqlite, overrides = {}) {
  sqlite.prepare(`INSERT INTO payment_orders(local_order,project,account,customer,checkout_session,subscription,payment_intent,charge,tier,price,product,amount,regular_amount,currency,status,event_created)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,'creator',?9,?10,?11,?12,'usd','pending',0)`)
    .run(ORDER, PROJECT, ACCOUNT, "cus_1", "cs_1", null, "pi_1", null, PRICE, PRODUCT, 700, 900);
}

function sessionEvent(id, { type = "checkout.session.completed", created = 1000, object = {} } = {}) {
  return {
    id,
    type,
    created,
    livemode: false,
    data: {
      object: {
        id: "cs_1",
        object: "checkout.session",
        customer: "cus_1",
        subscription: "sub_1",
        payment_intent: "pi_1",
        currency: "usd",
        amount_total: 700,
        payment_status: "paid",
        metadata: { shipsite_project_id: PROJECT, shipsite_local_order: ORDER, shipsite_tier_id: "creator" },
        ...object,
      },
    },
  };
}

function refundEvent(id, created = 2000) {
  return {
    id,
    type: "charge.refunded",
    created,
    livemode: false,
    data: { object: { id: "ch_1", object: "charge", payment_intent: "pi_1", currency: "usd", amount: 700, amount_refunded: 700, refunds: { data: [{ id: "re_1" }] } } },
  };
}

function invoiceEvent(id, created = 3000) {
  return {
    id,
    type: "invoice.paid",
    created,
    livemode: false,
    data: { object: { id: "in_1", object: "invoice", subscription: "sub_1", currency: "usd", amount_paid: 900 } },
  };
}

async function deliver(db, event, source = "direct") {
  return processPaymentEvent({ event, body: JSON.stringify(event), env: { DB: db, SHIPSITE_PROJECT_ID: PROJECT, SHIPSITE_ENVIRONMENT: "preview" }, source });
}

const plain = (value) => value ? { ...value } : null;
const row = (sqlite, sql, ...values) => plain(sqlite.prepare(sql).get(...values));
const accountRow = (sqlite) => row(sqlite, "SELECT * FROM billing_accounts WHERE account=?", ACCOUNT);
const orderRow = (sqlite) => row(sqlite, "SELECT * FROM payment_orders WHERE local_order=?", ORDER);
const analytics = (sqlite) => sqlite.prepare("SELECT event_type, amount_usd, reference FROM payment_events_analytics ORDER BY event_type").all().map(plain);

test("a paid checkout for the saved amount grants a paid active entitlement once", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const response = await deliver(db, sessionEvent("evt_paid"));
  assert.equal(response.status, 200);
  assert.deepEqual(accountRow(sqlite), { account: ACCOUNT, customer: "cus_1", subscription: null, tier: "creator", paid: 1, period_end: null, status: "active", email: null, updated_at: accountRow(sqlite).updated_at });
  assert.equal(orderRow(sqlite).status, "active");
  assert.equal(orderRow(sqlite).subscription, "sub_1");
  assert.deepEqual(analytics(sqlite), [{ event_type: "purchase", amount_usd: 7, reference: "cs_1" }]);
});

test("an unpaid checkout grants no entitlement and records no revenue", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const response = await deliver(db, sessionEvent("evt_unpaid", { object: { payment_status: "unpaid" } }));
  assert.equal(response.status, 200);
  assert.equal(accountRow(sqlite), null);
  assert.equal(orderRow(sqlite).status, "pending");
  assert.deepEqual(analytics(sqlite), []);
  // The provider reference is kept so a later settled event still resolves.
  assert.equal(orderRow(sqlite).subscription, "sub_1");
});

test("a missing payment status grants nothing", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const response = await deliver(db, sessionEvent("evt_missing", { object: { payment_status: undefined } }));
  assert.equal(response.status, 200);
  assert.equal(accountRow(sqlite), null);
  assert.deepEqual(analytics(sqlite), []);
});

test("a no_payment_required checkout grants nothing", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const response = await deliver(db, sessionEvent("evt_free", { object: { payment_status: "no_payment_required", amount_total: 0 } }));
  assert.equal(response.status, 200);
  assert.equal(accountRow(sqlite), null);
  assert.equal(orderRow(sqlite).status, "pending");
  assert.deepEqual(analytics(sqlite), []);
});

test("a paid checkout for another amount is rejected and grants nothing", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  await assert.rejects(deliver(db, sessionEvent("evt_wrong_amount", { object: { amount_total: 500 } })), (error) => error.code === "unexpected_checkout_amount" && error.status === 403);
  assert.equal(accountRow(sqlite), null);
  assert.deepEqual(analytics(sqlite), []);
  assert.equal(row(sqlite, "SELECT * FROM payment_events WHERE event_id=?", "evt_wrong_amount"), null);
});

test("a paid checkout for another currency is rejected and grants nothing", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  await assert.rejects(deliver(db, sessionEvent("evt_wrong_currency", { object: { currency: "eur" } })), (error) => error.code === "unexpected_currency");
  assert.equal(accountRow(sqlite), null);
});

test("delayed paid fulfilment after an unpaid session grants exactly once", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  await deliver(db, sessionEvent("evt_unpaid_first", { object: { payment_status: "unpaid" } }));
  assert.equal(accountRow(sqlite), null);
  const response = await deliver(db, sessionEvent("evt_settled_later", { type: "checkout.session.async_payment_succeeded", created: 1500 }));
  assert.equal(response.status, 200);
  assert.equal(accountRow(sqlite).status, "active");
  assert.equal(accountRow(sqlite).paid, 1);
  assert.equal(orderRow(sqlite).status, "active");
  assert.deepEqual(analytics(sqlite), [{ event_type: "purchase", amount_usd: 7, reference: "cs_1" }]);
});

test("a relay delivery then the direct replay of the same event grant once", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const event = sessionEvent("evt_replay");
  assert.equal((await deliver(db, event, "relay")).status, 200);
  assert.equal((await deliver(db, event, "direct")).status, 200);
  assert.equal(accountRow(sqlite).paid, 1);
  assert.equal(analytics(sqlite).length, 1);
  assert.equal(row(sqlite, "SELECT COUNT(*) AS n FROM payment_events", ).n, 1);
});

test("the same event id with another body is refused", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  await deliver(db, sessionEvent("evt_same"));
  await assert.rejects(deliver(db, sessionEvent("evt_same", { object: { payment_status: "unpaid" } })), (error) => error.code === "idempotency_conflict");
  assert.equal(accountRow(sqlite).paid, 1);
});

test("a refund on an order with no entitlement row inserts a canceled unpaid row", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const response = await deliver(db, refundEvent("evt_refund"));
  assert.equal(response.status, 200);
  assert.equal(accountRow(sqlite).status, "canceled");
  assert.equal(accountRow(sqlite).paid, 0);
  assert.equal(accountRow(sqlite).tier, "free");
  assert.equal(orderRow(sqlite).status, "refunded");
  assert.deepEqual(analytics(sqlite), [{ event_type: "refund", amount_usd: 7, reference: "re_1" }]);
});

test("a refund after a paid grant updates the entitlement to canceled unpaid", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  await deliver(db, sessionEvent("evt_paid_before_refund"));
  await deliver(db, refundEvent("evt_refund_after", 2000));
  assert.equal(accountRow(sqlite).status, "canceled");
  assert.equal(accountRow(sqlite).paid, 0);
  assert.equal(orderRow(sqlite).status, "refunded");
});

test("a renewal invoice on a paid subscription records renewal revenue", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  await deliver(db, sessionEvent("evt_paid_for_renewal"));
  assert.equal((await deliver(db, invoiceEvent("evt_invoice"))).status, 200);
  assert.deepEqual(analytics(sqlite).map((item) => item.event_type), ["purchase", "renewal"]);
  assert.equal(accountRow(sqlite).paid, 1);
});

test("a failed write leaves nothing granted and the retry grants once", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  db.failNextBatch = true;
  await assert.rejects(deliver(db, sessionEvent("evt_retry")));
  assert.equal(accountRow(sqlite), null);
  assert.equal(analytics(sqlite).length, 0);
  assert.equal((await deliver(db, sessionEvent("evt_retry"))).status, 200);
  assert.equal(accountRow(sqlite).paid, 1);
  assert.equal(analytics(sqlite).length, 1);
});

test("a foreign project on the session is refused", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  await assert.rejects(deliver(db, sessionEvent("evt_foreign", { object: { metadata: { shipsite_project_id: "proj_other", shipsite_local_order: ORDER } } })), (error) => error.status === 403 && ["foreign_project", "project_required"].includes(error.code));
  assert.equal(accountRow(sqlite), null);
});

function subscriptionEvent(id, { type = "customer.subscription.updated", created = 5000, status = "active", object = {} } = {}) {
  return {
    id,
    type,
    created,
    livemode: false,
    data: {
      object: {
        id: "sub_1",
        object: "subscription",
        customer: "cus_1",
        status,
        current_period_end: 1750000000,
        items: { data: [{ price: { id: PRICE, product: PRODUCT, currency: "usd", unit_amount: 900 } }] },
        metadata: { shipsite_project_id: PROJECT, shipsite_local_order: ORDER, shipsite_tier_id: "creator" },
        ...object,
      },
    },
  };
}

test("a subscription activation on status alone grants no entitlement", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const response = await deliver(db, subscriptionEvent("evt_sub_unpaid_active"));
  assert.equal(response.status, 200);
  // No billing row, no revenue: an `active` status is not a payment.
  assert.equal(accountRow(sqlite), null);
  assert.deepEqual(analytics(sqlite), []);
  // The provider references and period are recorded; the order keeps its own
  // status so a later settled checkout still grants exactly once.
  assert.equal(orderRow(sqlite).status, "pending");
  assert.equal(orderRow(sqlite).subscription, "sub_1");
  assert.equal(orderRow(sqlite).period_end, 1750000000);
});

test("a later settled checkout after an unverified subscription update grants exactly once", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  await deliver(db, subscriptionEvent("evt_sub_before_checkout", { created: 500 }));
  assert.equal(accountRow(sqlite), null);
  const response = await deliver(db, sessionEvent("evt_paid_after_sub"));
  assert.equal(response.status, 200);
  assert.equal(accountRow(sqlite).status, "active");
  assert.equal(accountRow(sqlite).paid, 1);
  assert.equal(accountRow(sqlite).tier, "creator");
  assert.equal(analytics(sqlite).length, 1);
});

test("a trialing subscription is preserved as an unpaid row that grants nothing", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const response = await deliver(db, subscriptionEvent("evt_sub_trial", { status: "trialing" }));
  assert.equal(response.status, 200);
  assert.deepEqual(accountRow(sqlite), { account: ACCOUNT, customer: "cus_1", subscription: null, tier: "free", paid: 0, period_end: 1750000000, status: "trialing", email: null, updated_at: accountRow(sqlite).updated_at });
  assert.equal(orderRow(sqlite).status, "pending");
  assert.equal(orderRow(sqlite).subscription, "sub_1");
  assert.deepEqual(analytics(sqlite), []);
});

test("an active subscription carrying the paid first invoice for the order's amount grants the entitlement", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const response = await deliver(db, subscriptionEvent("evt_sub_invoice_paid", {
    object: { latest_invoice: { id: "in_first", object: "invoice", status: "paid", amount_paid: 700, currency: "usd" } },
  }));
  assert.equal(response.status, 200);
  assert.equal(accountRow(sqlite).status, "active");
  assert.equal(accountRow(sqlite).paid, 1);
  assert.equal(accountRow(sqlite).tier, "creator");
  assert.equal(orderRow(sqlite).status, "active");
  // The subscription branch records no purchase revenue of its own; the
  // settled checkout event does that.
  assert.deepEqual(analytics(sqlite), []);
});

test("a paid invoice in the wrong amount or currency grants nothing through the subscription", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  // A mismatched invoice is not a payment, so it neither grants nor rejects:
  // the order keeps pending until a verifiable paid invoice or settled checkout.
  const short = await deliver(db, subscriptionEvent("evt_sub_invoice_short", {
    object: { latest_invoice: { id: "in_short", object: "invoice", status: "paid", amount_paid: 500, currency: "usd" } },
  }));
  assert.equal(short.status, 200);
  assert.equal(accountRow(sqlite), null);
  const eur = await deliver(db, subscriptionEvent("evt_sub_invoice_eur", {
    object: { latest_invoice: { id: "in_eur", object: "invoice", status: "paid", amount_paid: 700, currency: "eur" } },
  }));
  assert.equal(eur.status, 200);
  assert.equal(accountRow(sqlite), null);
  assert.equal(orderRow(sqlite).status, "pending");
  assert.deepEqual(analytics(sqlite), []);
});

test("an active subscription after a settled checkout keeps the paid entitlement without granting twice", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  await deliver(db, sessionEvent("evt_paid_then_sub"));
  assert.equal(accountRow(sqlite).paid, 1);
  const response = await deliver(db, subscriptionEvent("evt_sub_reaffirm", { created: 6000 }));
  assert.equal(response.status, 200);
  assert.equal(accountRow(sqlite).status, "active");
  assert.equal(accountRow(sqlite).paid, 1);
  assert.equal(analytics(sqlite).length, 1);
});

test("a subscription price that does not match the order is refused and grants nothing", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  await assert.rejects(deliver(db, subscriptionEvent("evt_sub_wrong_price", {
    object: { items: { data: [{ price: { id: "price_other", product: PRODUCT, currency: "usd", unit_amount: 900 } }] } },
  })), (error) => error.code === "unexpected_price" && error.status === 403);
  assert.equal(accountRow(sqlite), null);
  assert.equal(orderRow(sqlite).status, "pending");
});

test("a past_due subscription ends a paid entitlement", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  await deliver(db, sessionEvent("evt_paid_then_lapse"));
  const response = await deliver(db, subscriptionEvent("evt_sub_past_due", { status: "past_due", created: 6000 }));
  assert.equal(response.status, 200);
  assert.equal(accountRow(sqlite).status, "canceled");
  assert.equal(accountRow(sqlite).paid, 0);
  assert.equal(orderRow(sqlite).status, "canceled");
});

test("a deleted subscription cancels a paid entitlement", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  await deliver(db, sessionEvent("evt_paid_then_delete"));
  const response = await deliver(db, subscriptionEvent("evt_sub_deleted", { type: "customer.subscription.deleted", status: "canceled", created: 6000 }));
  assert.equal(response.status, 200);
  assert.equal(accountRow(sqlite).status, "canceled");
  assert.equal(accountRow(sqlite).paid, 0);
  assert.equal(orderRow(sqlite).status, "canceled");
});

// Server event writers stamp site_version_id only from the server's own
// validated SHIPSITE_EVENT_VERSION, never from anything the event carries;
// absent or invalid, the column stays empty.
async function deliverVersioned(db, event, version) {
  const env = { DB: db, SHIPSITE_PROJECT_ID: PROJECT, SHIPSITE_ENVIRONMENT: "preview" };
  if (version !== undefined) env.SHIPSITE_EVENT_VERSION = version;
  return processPaymentEvent({ event, body: JSON.stringify(event), env, source: "direct" });
}
const versions = (sqlite) => sqlite.prepare("SELECT event_type, site_version_id FROM payment_events_analytics ORDER BY event_type").all().map((item) => ({ ...item }));

test("a settled purchase stamps the server's validated version on its analytics row", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const response = await deliverVersioned(db, sessionEvent("evt_versioned"), "ver_a2af3ce4-bbc");
  assert.equal(response.status, 200);
  assert.deepEqual(versions(sqlite), [{ event_type: "purchase", site_version_id: "ver_a2af3ce4-bbc" }]);
});

test("an absent SHIPSITE_EVENT_VERSION leaves the analytics version empty", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const response = await deliverVersioned(db, sessionEvent("evt_no_version"));
  assert.equal(response.status, 200);
  assert.deepEqual(versions(sqlite), [{ event_type: "purchase", site_version_id: null }]);
});

test("an invalid SHIPSITE_EVENT_VERSION is not stored", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const response = await deliverVersioned(db, sessionEvent("evt_bad_version"), "definitely-not-ver-shaped");
  assert.equal(response.status, 200);
  assert.deepEqual(versions(sqlite), [{ event_type: "purchase", site_version_id: null }]);
});

test("a version forged inside the event is ignored for the server's own one", async () => {
  const { sqlite, db } = openDb();
  seedOrder(sqlite);
  const response = await deliverVersioned(db, sessionEvent("evt_forged", { object: { site_version_id: "ver_forged_by_client" } }), "ver_a2af3ce4-bbc");
  assert.equal(response.status, 200);
  assert.deepEqual(versions(sqlite), [{ event_type: "purchase", site_version_id: "ver_a2af3ce4-bbc" }]);
});
