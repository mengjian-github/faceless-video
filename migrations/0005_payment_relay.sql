-- Durable payment identity and idempotence shared by Stripe's direct webhook
-- and the separately signed relay. A local order is created before checkout;
-- every provider object links back to that stable id.
CREATE TABLE IF NOT EXISTS payment_orders (
  local_order TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  account TEXT NOT NULL,
  customer TEXT,
  checkout_session TEXT UNIQUE,
  subscription TEXT UNIQUE,
  payment_intent TEXT,
  charge TEXT,
  tier TEXT NOT NULL,
  price TEXT NOT NULL,
  product TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount >= 0),
  regular_amount INTEGER NOT NULL CHECK(regular_amount >= 0),
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  period_end INTEGER,
  event_created INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_payment_orders_customer ON payment_orders(customer);
CREATE INDEX IF NOT EXISTS idx_payment_orders_intent ON payment_orders(payment_intent);
CREATE INDEX IF NOT EXISTS idx_payment_orders_charge ON payment_orders(charge);

CREATE TABLE IF NOT EXISTS payment_events (
  event_id TEXT PRIMARY KEY,
  fingerprint TEXT NOT NULL,
  event_type TEXT NOT NULL,
  local_order TEXT,
  source TEXT NOT NULL,
  committed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_payment_events_order ON payment_events(local_order);

CREATE TABLE IF NOT EXISTS payment_refunds (
  refund_reference TEXT PRIMARY KEY,
  local_order TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  committed_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(local_order) REFERENCES payment_orders(local_order)
);
CREATE TABLE IF NOT EXISTS payment_events_analytics (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  tier TEXT,
  amount_usd REAL NOT NULL,
  currency TEXT NOT NULL,
  account TEXT,
  reference TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

ALTER TABLE billing_accounts ADD COLUMN period_end INTEGER;
ALTER TABLE billing_accounts ADD COLUMN status TEXT NOT NULL DEFAULT 'free';
ALTER TABLE billing_accounts ADD COLUMN email TEXT;
ALTER TABLE billing_accounts ADD COLUMN updated_at TEXT;
