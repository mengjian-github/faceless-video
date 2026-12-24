import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { handleAuth } from "../backend/auth.mjs";
import { handleShipsiteAuth } from "../lib/shipsite-auth.mjs";

// Offline regression tests for /api/auth/me and /api/auth/logout against a
// standard shipsite_sessions row, plus the mount fixtures: the site's direct
// Google handlers serve before the platform bridge is bound, the broker module
// serves after, and a failed broker callback never creates a session. No
// network, no credentials, no real provider.

const migrationsDir = new URL("../migrations/", import.meta.url);

function openDb() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(new URL(file, migrationsDir), "utf8"));
  }
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() { const row = sqlite.prepare(sql).get(...values); return row ? { ...row } : null; },
            async run() { return sqlite.prepare(sql).run(...values); },
          };
        },
        async first() { const row = sqlite.prepare(sql).get(); return row ? { ...row } : null; },
        async run() { return sqlite.prepare(sql).run(); },
      };
    },
    async batch(statements) {
      for (const statement of statements) sqlite.prepare(statement.sql).run(...statement.values);
      return statements.map(() => ({ success: true }));
    },
  };
  return { sqlite, db };
}

async function sha256Hex(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const TOKEN = "abcdef0123456789abcdefghij0123456789abcdefghij"; // base64url-shaped
const TOKEN_HASH = await sha256Hex(TOKEN);
const SUB = "google-sub-123";
const EMAIL = "buyer@example.com";
const ORIGIN = "https://site.example";

function seedUser(sqlite, { plan = "free" } = {}) {
  sqlite.prepare(
    "INSERT INTO shipsite_users (id,provider,provider_subject,email,name,picture,plan,created_at,updated_at) VALUES (?,'google',?,?,?,?,?,?,?)",
  ).run("u1", SUB, EMAIL, "Buyer Name", "https://pic.example/a.png", plan, "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z");
}

function seedSession(sqlite, { tokenHash = TOKEN_HASH, expiresAt = new Date(Date.now() + 86400_000).toISOString() } = {}) {
  sqlite.prepare(
    "INSERT INTO shipsite_sessions (id,token_hash,user_sub,user_email,created_at,expires_at) VALUES (?,?,?,?,?,?)",
  ).run("s1", tokenHash, SUB, EMAIL, "2026-01-01T00:00:00Z", expiresAt);
}

function seedEntitlement(sqlite, tier) {
  sqlite.prepare("INSERT INTO billing_accounts (account,customer,tier,paid) VALUES (?,?,?,1)").run(EMAIL, "cus_1", tier);
}

function cookieValues(response, name) {
  const out = [];
  for (const header of response.headers.getSetCookie?.() || []) {
    const entry = header.split(";")[0];
    const at = entry.indexOf("=");
    if (entry.slice(0, at).trim() === name) out.push(entry.slice(at + 1), /Max-Age=0/.test(header) ? "cleared" : "set");
  }
  return out;
}

function request(path, { method = "GET", cookie, headers = {} } = {}) {
  return new Request(ORIGIN + path, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(headers),
    },
  });
}

test("site handler: /api/auth/me with a standard unexpired session row is signed in", async () => {
  const { sqlite, db } = openDb();
  seedUser(sqlite);
  seedSession(sqlite);
  const response = await handleAuth(request("/api/auth/me", { cookie: `shipsite_session=${TOKEN}` }), { DB: db }, "/api/auth/me");
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.signedIn, true);
  assert.equal(body.user.email, EMAIL);
  assert.equal(body.user.name, "Buyer Name");
  assert.equal(body.user.picture, "https://pic.example/a.png");
  assert.equal(body.plan, "free");
  assert.equal(body.subscription, false);
});

test("site handler: /api/auth/me reports the paid tier and subscription from billing_accounts", async () => {
  const { sqlite, db } = openDb();
  seedUser(sqlite);
  seedSession(sqlite);
  seedEntitlement(sqlite, "creator");
  const response = await handleAuth(request("/api/auth/me", { cookie: `shipsite_session=${TOKEN}` }), { DB: db }, "/api/auth/me");
  const body = await response.json();
  assert.equal(body.plan, "creator");
  assert.equal(body.subscription, true);
});

test("site handler: /api/auth/me returns 401 signedIn:false without a session cookie", async () => {
  const { db } = openDb();
  const response = await handleAuth(request("/api/auth/me"), db, "/api/auth/me");
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.signedIn, false);
});

test("site handler: /api/auth/me with an expired session is 401, deletes the row and clears the cookies", async () => {
  const { sqlite, db } = openDb();
  seedUser(sqlite);
  seedSession(sqlite, { expiresAt: new Date(Date.now() - 1000).toISOString() });
  const response = await handleAuth(request("/api/auth/me", { cookie: `shipsite_session=${TOKEN}; shipsite_session_hint=1` }), { DB: db }, "/api/auth/me");
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.signedIn, false);
  const remaining = sqlite.prepare("SELECT COUNT(*) AS n FROM shipsite_sessions").get().n;
  assert.equal(remaining, 0);
  assert.deepEqual(cookieValues(response, "shipsite_session"), ["", "cleared"]);
  assert.deepEqual(cookieValues(response, "shipsite_session_hint"), ["", "cleared"]);
});

test("site handler: logout over fetch deletes the row and clears both cookies with JSON", async () => {
  const { sqlite, db } = openDb();
  seedUser(sqlite);
  seedSession(sqlite);
  const response = await handleAuth(request("/api/auth/logout", {
    method: "POST",
    cookie: `shipsite_session=${TOKEN}; shipsite_session_hint=1`,
    headers: { "x-requested-with": "fetch" },
  }), { DB: db }, "/api/auth/logout");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM shipsite_sessions").get().n, 0);
  assert.deepEqual(cookieValues(response, "shipsite_session"), ["", "cleared"]);
  assert.deepEqual(cookieValues(response, "shipsite_session_hint"), ["", "cleared"]);
});

test("site handler: logout from browser navigation is a 303 home redirect and still revokes the row", async () => {
  const { sqlite, db } = openDb();
  seedUser(sqlite);
  seedSession(sqlite);
  const response = await handleAuth(request("/api/auth/logout", {
    method: "POST",
    cookie: `shipsite_session=${TOKEN}`,
    headers: { accept: "text/html" },
  }), { DB: db }, "/api/auth/logout");
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM shipsite_sessions").get().n, 0);
});

test("direct login before binding: the site's own Google handlers serve while the broker is unbound", async () => {
  const { db } = openDb();
  const pathnames = ["/api/auth/me", "/api/auth/logout", "/api/auth/config", "/api/auth/google/start", "/api/auth/google/callback"];
  for (const pathname of pathnames) {
    const response = await handleShipsiteAuth(request(pathname), { DB: db }, { projectId: "prj_test1234" });
    assert.equal(response, null, `broker module must stay null for ${pathname} without bridge secrets`);
  }
  // And the site handler owns them: config reports the not-connected state,
  // start refuses with the sign-in-unavailable error rather than a dead link.
  const config = await handleAuth(request("/api/auth/config"), { DB: db }, "/api/auth/config");
  const configBody = await config.json();
  assert.equal(configBody.enabled, false);
  assert.equal(configBody.reason, "sign_in_not_connected");
  const start = await handleAuth(request("/api/auth/google/start", { headers: { accept: "application/json" } }), { DB: db }, "/api/auth/google/start");
  assert.equal(start.status, 503);
  assert.equal((await start.json()).error, "sign_in_not_connected");
});

test("broker after binding: the platform module serves /api/auth/me and /api/auth/logout from shipsite_sessions", async () => {
  const { sqlite, db } = openDb();
  seedUser(sqlite);
  seedSession(sqlite);
  const brokerEnv = {
    DB: db,
    SHIPSITE_SIGN_IN_BROKER: "https://bridge.example/start",
    SHIPSITE_SIGN_IN_BROKER_KEY: "broker-key-0123456789abcdef0123456789abcdef",
    SHIPSITE_PROJECT_ID: "prj_test1234",
  };
  const me = await handleShipsiteAuth(request("/api/auth/me", { cookie: `shipsite_session=${TOKEN}` }), brokerEnv, { projectId: "prj_test1234" });
  assert.ok(me, "broker module must answer /api/auth/me once bound");
  assert.equal(me.status, 200);
  const body = await me.json();
  assert.equal(body.signedIn, true);
  assert.equal(body.user.email, EMAIL);
  assert.equal(body.plan, "free");
  assert.equal(body.subscription, false);

  const logout = await handleShipsiteAuth(request("/api/auth/logout", {
    method: "POST",
    cookie: `shipsite_session=${TOKEN}`,
    headers: { "x-requested-with": "fetch" },
  }), brokerEnv, { projectId: "prj_test1234" });
  assert.equal(logout.status, 200);
  assert.deepEqual(await logout.json(), { ok: true });
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM shipsite_sessions").get().n, 0);
});

test("broker after binding: expired sessions stay signed out", async () => {
  const { sqlite, db } = openDb();
  seedSession(sqlite, { expiresAt: new Date(Date.now() - 1000).toISOString() });
  const brokerEnv = {
    DB: db,
    SHIPSITE_SIGN_IN_BROKER: "https://bridge.example/start",
    SHIPSITE_SIGN_IN_BROKER_KEY: "broker-key-0123456789abcdef0123456789abcdef",
    SHIPSITE_PROJECT_ID: "prj_test1234",
  };
  const me = await handleShipsiteAuth(request("/api/auth/me", { cookie: `shipsite_session=${TOKEN}` }), brokerEnv, { projectId: "prj_test1234" });
  assert.equal(me.status, 401);
  assert.equal((await me.json()).signedIn, false);
});

test("a failed broker callback never creates a session", async () => {
  const { sqlite, db } = openDb();
  const brokerEnv = {
    DB: db,
    SHIPSITE_SIGN_IN_BROKER: "https://bridge.example/start",
    SHIPSITE_SIGN_IN_BROKER_KEY: "broker-key-0123456789abcdef0123456789abcdef",
    SHIPSITE_PROJECT_ID: "prj_test1234",
  };
  // Broker-side cancellation (shipsite_broker_error param) redirects back to
  // the site and never writes a session row.
  const cancelled = await handleShipsiteAuth(request("/api/auth/google/callback?shipsite_broker_error=1"), brokerEnv, { projectId: "prj_test1234" });
  assert.equal(cancelled.status, 302);
  assert.match(cancelled.headers.get("location"), /sign_in_error=google_login_cancelled/);
  // An invalid assertion is refused outright.
  const invalid = await handleShipsiteAuth(request("/api/auth/google/callback?shipsite_assertion=not-a-token", { headers: { accept: "application/json" } }), brokerEnv, { projectId: "prj_test1234" });
  assert.ok([400, 401].includes(invalid.status), `unexpected status ${invalid.status}`);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM shipsite_sessions").get().n, 0);
});

test("without any configured provider a broker-bound start shows sign-in unavailable, not a dead link", async () => {
  const { db } = openDb();
  // Broker bound but no storage: JSON clients get 409, browsers get redirected
  // home with the sign_in query flag.
  const env = { SHIPSITE_SIGN_IN_BROKER: "https://bridge.example/start", SHIPSITE_SIGN_IN_BROKER_KEY: "broker-key-0123456789abcdef0123456789abcdef" };
  const jsonStart = await handleShipsiteAuth(request("/api/auth/google/start", { headers: { accept: "application/json" } }), env, { projectId: "prj_test1234" });
  assert.equal(jsonStart.status, 409);
  assert.equal((await jsonStart.json()).error, "google_auth_not_configured");
  const browserStart = await handleShipsiteAuth(request("/api/auth/google/start"), env, { projectId: "prj_test1234" });
  assert.equal(browserStart.status, 302);
  assert.match(browserStart.headers.get("location"), /sign_in=google_auth_not_configured/);
});
