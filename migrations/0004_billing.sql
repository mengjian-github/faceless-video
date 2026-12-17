CREATE TABLE billing_accounts (
 account TEXT PRIMARY KEY,
 customer TEXT NOT NULL UNIQUE,
 subscription TEXT,
 tier TEXT NOT NULL DEFAULT 'free',
 paid INTEGER NOT NULL DEFAULT 0
);
