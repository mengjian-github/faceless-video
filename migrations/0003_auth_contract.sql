-- Align sessions with the site's documented QA/session contract and retain
-- single-use OAuth state in D1. Existing sessions are carried across.
CREATE TABLE IF NOT EXISTS shipsite_sessions_next (
  id TEXT PRIMARY KEY,
  token_hash TEXT UNIQUE NOT NULL,
  user_sub TEXT NOT NULL,
  user_email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
INSERT INTO shipsite_sessions_next (id,token_hash,user_sub,user_email,created_at,expires_at)
SELECT s.id,s.token_hash,u.provider_subject,u.email,s.created_at,s.expires_at
FROM shipsite_sessions s JOIN shipsite_users u ON u.id=s.user_id;
DROP TABLE shipsite_sessions;
ALTER TABLE shipsite_sessions_next RENAME TO shipsite_sessions;
CREATE INDEX idx_sessions_user ON shipsite_sessions(user_sub);
CREATE INDEX idx_sessions_expiry ON shipsite_sessions(expires_at);
CREATE TABLE IF NOT EXISTS oauth_states (
  state_hash TEXT PRIMARY KEY,
  nonce TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_oauth_expiry ON oauth_states(expires_at);
