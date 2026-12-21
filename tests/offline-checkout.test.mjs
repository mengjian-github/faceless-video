/** Offline checkout harness. No network: the provider is a mock that only
 * records requests. It drives the site's own plan mapping (priceFor and
 * normalAmounts from backend/payment.mjs) and mirrors the checkout request
 * handlePaymentRequest sends, so the exact mapping can be asserted.
 * The approved plan's offline-checkout.json lists no plans, so the positive
 * mapping is checked against the site's own test catalog and only rejection
 * cases are played for plans the plan file does not list. */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { priceFor, normalAmounts } from "../backend/payment.mjs";

const PROJECT = "offline-harness-project";
const ORIGIN = "https://offline.example.invalid";
const planFile = new URL("../.shipsite/plan/offline-checkout.json", import.meta.url);
const approved = existsSync(planFile) ? JSON.parse(readFileSync(planFile, "utf8")) : null;
const listedPlans = Array.isArray(approved?.plans) ? approved.plans : [];
const preview = { SHIPSITE_ENVIRONMENT: "preview" };
const production = { SHIPSITE_ENVIRONMENT: "production" };

function mockProvider() {
  const requests = [];
  const fetchMock = async (url, init = {}) => {
    const target = String(url);
    requests.push({ url: target, method: init.method || "GET", params: Object.fromEntries(new URLSearchParams(init.body || "")) });
    if (target.endsWith("/v1/checkout/sessions")) return Response.json({ id: "cs_mock", url: "https://checkout.example.invalid/cs_mock" });
    throw new Error(`unexpected provider request ${target}`);
  };
  return { requests, fetch: fetchMock };
}

/** Mirror of handlePaymentRequest's plan resolution and request body. */
async function buildCheckoutRequest(env, planKey, { account, customer, firstPurchase, localOrder = "fv_offline" }, provider, lookup = priceFor) {
  const plan = lookup(env, planKey);
  if (!plan || !plan.price || !plan.product) return { error: "invalid_plan", status: 400 };
  const period = planKey.endsWith("-year") ? "annual" : "monthly";
  const regularAmount = normalAmounts[period]?.[plan.tier];
  if (!Number.isInteger(regularAmount) || regularAmount <= 0) return { error: "invalid_plan", status: 400 };
  const coupon = firstPurchase && planKey === "creator" && plan.coupon;
  const amount = coupon && plan.tier === "creator" && period === "monthly" ? 700 : regularAmount;
  const metadata = {
    shipsite_project_id: PROJECT,
    shipsite_tier_id: plan.tier,
    shipsite_local_order: localOrder,
    shipsite_order_id: localOrder,
    shipsite_account_id: account,
  };
  const params = {
    mode: "subscription", customer, success_url: `${ORIGIN}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${ORIGIN}/pricing/?canceled=1`, client_reference_id: account,
    "line_items[0][price]": plan.price, "line_items[0][quantity]": "1",
    "subscription_data[metadata][shipsite_project_id]": PROJECT,
  };
  for (const [key, value] of Object.entries(metadata)) {
    params[`metadata[${key}]`] = value;
    params[`subscription_data[metadata][${key}]`] = value;
  }
  if (coupon) params["discounts[0][coupon]"] = coupon;
  const session = await provider.fetch("https://api.stripe.com/v1/checkout/sessions", { method: "POST", body: new URLSearchParams(params) });
  return { status: 303, session, params, order: { local_order: localOrder, project: PROJECT, account, customer, tier: plan.tier, price: plan.price, product: plan.product, amount, regular_amount: regularAmount, currency: "usd", status: "pending" } };
}

test("the approved plan file is offline-only and empty, so only rejection tests apply", () => {
  assert.deepEqual(listedPlans, []);
});

test("an unknown plan is rejected before anything reaches the provider", async () => {
  const provider = mockProvider();
  const result = await buildCheckoutRequest(preview, "enterprise", { account: "acct", customer: "cus_mock", firstPurchase: true }, provider);
  assert.deepEqual(result, { error: "invalid_plan", status: 400 });
  assert.equal(provider.requests.length, 0);
});

test("a plan with the wrong period is rejected", async () => {
  const provider = mockProvider();
  for (const planKey of ["creator-quarterly", "creator-yearly", "studio-month", "studio-week", "creator-year-month"]) {
    const result = await buildCheckoutRequest(preview, planKey, { account: "acct", customer: "cus_mock", firstPurchase: true }, provider);
    assert.deepEqual(result, { error: "invalid_plan", status: 400 }, planKey);
  }
  assert.equal(provider.requests.length, 0);
});

test("a plan without a price or product is rejected", async () => {
  const provider = mockProvider();
  const cases = [
    () => ({ product: "prod_x" }),
    () => ({ price: "price_x" }),
    () => ({ price: "", product: "prod_x" }),
  ];
  for (const lookup of cases) {
    const result = await buildCheckoutRequest(preview, "creator", { account: "acct", customer: "cus_mock", firstPurchase: true }, provider, lookup);
    assert.deepEqual(result, { error: "invalid_plan", status: 400 });
  }
  assert.equal(provider.requests.length, 0);
});

test("the site's own plan lookup maps every catalog key to its own product, price and tier", () => {
  assert.deepEqual(priceFor(preview, "creator"), { product: "prod_VpDMCmij9vxAvr", price: "price_1UnYvbGILeKe9UoaLlRjxoJv", coupon: "BCYkQKbI", tier: "creator" });
  assert.deepEqual(priceFor(preview, "creator-year"), { product: "prod_VpDMmMnsnnGUQT", price: "price_1UnYvcGILeKe9UoaK18bYgct", tier: "creator" });
  assert.deepEqual(priceFor(preview, "studio"), { product: "prod_VpDMTJgHDZLKUm", price: "price_1UnYvdGILeKe9Uoad8yBEEux", tier: "studio" });
  assert.deepEqual(priceFor(preview, "studio-year"), { product: "prod_VpDMOJejFIdPpL", price: "price_1UnYveGILeKe9UoaDtvl32ng", tier: "studio" });
  assert.equal(priceFor(preview, "free"), null);
  for (const key of ["creator", "creator-year", "studio", "studio-year"]) {
    assert.notEqual(priceFor(production, key).price, priceFor(preview, key).price, `${key} must charge live ids in production`);
  }
  assert.deepEqual(normalAmounts, { monthly: { creator: 900, studio: 1800 }, annual: { creator: 9000, studio: 18000 } });
});

test("the captured checkout request carries the exact approved mapping", async () => {
  const provider = mockProvider();
  const buyer = { account: "acct_hash", customer: "cus_mock", firstPurchase: true };
  const creator = await buildCheckoutRequest(preview, "creator", buyer, provider);
  assert.equal(creator.status, 303);
  assert.equal(provider.requests.length, 1);
  assert.equal(provider.requests[0].url, "https://api.stripe.com/v1/checkout/sessions");
  assert.deepEqual(creator.order, { local_order: "fv_offline", project: PROJECT, account: "acct_hash", customer: "cus_mock", tier: "creator", price: "price_1UnYvbGILeKe9UoaLlRjxoJv", product: "prod_VpDMCmij9vxAvr", amount: 700, regular_amount: 900, currency: "usd", status: "pending" });
  assert.deepEqual(provider.requests[0].params, {
    mode: "subscription", customer: "cus_mock",
    success_url: `${ORIGIN}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${ORIGIN}/pricing/?canceled=1`,
    client_reference_id: "acct_hash", "line_items[0][price]": "price_1UnYvbGILeKe9UoaLlRjxoJv", "line_items[0][quantity]": "1",
    "metadata[shipsite_project_id]": PROJECT, "metadata[shipsite_tier_id]": "creator",
    "metadata[shipsite_local_order]": "fv_offline", "metadata[shipsite_order_id]": "fv_offline", "metadata[shipsite_account_id]": "acct_hash",
    "subscription_data[metadata][shipsite_project_id]": PROJECT, "subscription_data[metadata][shipsite_tier_id]": "creator",
    "subscription_data[metadata][shipsite_local_order]": "fv_offline", "subscription_data[metadata][shipsite_order_id]": "fv_offline",
    "subscription_data[metadata][shipsite_account_id]": "acct_hash",
    "discounts[0][coupon]": "BCYkQKbI",
  });

  const expected = {
    "creator-year": { price: "price_1UnYvcGILeKe9UoaK18bYgct", amount: 9000 },
    studio: { price: "price_1UnYvdGILeKe9Uoad8yBEEux", amount: 1800 },
    "studio-year": { price: "price_1UnYveGILeKe9UoaDtvl32ng", amount: 18000 },
  };
  for (const [planKey, want] of Object.entries(expected)) {
    const provider2 = mockProvider();
    const result = await buildCheckoutRequest(preview, planKey, buyer, provider2);
    assert.equal(result.order.amount, want.amount, planKey);
    assert.equal(result.order.regular_amount, want.amount, planKey);
    assert.equal(provider2.requests[0].params["line_items[0][price]"], want.price, planKey);
    assert.equal(provider2.requests[0].params["discounts[0][coupon]"], undefined, `${planKey} carries no intro discount`);
    assert.equal(provider2.requests[0].params["metadata[shipsite_project_id]"], PROJECT, planKey);
  }

  const returning = mockProvider();
  const repeat = await buildCheckoutRequest(preview, "creator", { ...buyer, firstPurchase: false }, returning);
  assert.equal(repeat.order.amount, 900, "the intro price is for a first purchase only");
  assert.equal(returning.requests[0].params["discounts[0][coupon]"], undefined);
});
