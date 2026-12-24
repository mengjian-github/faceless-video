// Google sign-in uses this site's own OAuth client whenever both values are
// present. Anonymous editing stays independent of accounts and sessions.
const SESSION_COOKIE = 'shipsite_session';
const HINT_COOKIE = 'shipsite_session_hint';
const OAUTH_COOKIE = 'shipsite_google_oauth';
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const OAUTH_SECONDS = 10 * 60;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const fail = (status, error) => json({ ok: false, error }, status);
// /api/auth/me's signed-out contract: 401 with signedIn:false, so a client
// can branch on the flag without parsing the error code.
const signedOut = () => json({ ok: false, signedIn: false, error: 'not_signed_in' }, 401);
const redirect = (location, status = 303) => new Response(null, {
  status,
  headers: { location, 'cache-control': 'no-store' },
});
const random = (bytes = 32) => base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
const now = () => new Date().toISOString();

function base64Url(value) {
  const bytes = typeof value === 'string'
    ? new TextEncoder().encode(value)
    : value instanceof ArrayBuffer ? new Uint8Array(value) : value;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64 + '='.repeat((4 - base64.length % 4) % 4)), char => char.charCodeAt(0));
}

function cookies(request) {
  const result = {};
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    result[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return result;
}

function cookie(name, value, maxAge, httpOnly = true) {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax; Secure${httpOnly ? '; HttpOnly' : ''}`;
}

function clearCookie(name, httpOnly = true) {
  return `${name}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax; Secure${httpOnly ? '; HttpOnly' : ''}`;
}

function withCookies(response, values) {
  for (const value of values) response.headers.append('set-cookie', value);
  return response;
}

function safeReturnTo(value, origin) {
  try {
    const target = new URL(value || '/', origin);
    const base = new URL(origin);
    return target.origin === base.origin && target.pathname.startsWith('/')
      ? target.pathname + target.search
      : '/';
  } catch {
    return '/';
  }
}

async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function sealState(payload, secret) {
  const encoded = base64Url(JSON.stringify(payload));
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), new TextEncoder().encode(encoded));
  return `${encoded}.${base64Url(signature)}`;
}

async function openState(value, secret) {
  try {
    const [encoded, signature, extra] = String(value || '').split('.');
    if (!encoded || !signature || extra) return null;
    const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromBase64Url(signature), new TextEncoder().encode(encoded));
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded)));
    if (!payload || typeof payload !== 'object') return null;
    return payload;
  } catch {
    return null;
  }
}

function ready(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.DB);
}

function config(request, env) {
  if (request.method !== 'GET') return fail(405, 'invalid_request');
  const hasClient = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  const signInReady = ready(env);
  return json({
    ok: true,
    enabled: signInReady,
    sign_in_ready: signInReady,
    provider: 'google',
    ...(signInReady ? {} : { reason: hasClient ? 'storage_unavailable' : 'sign_in_not_connected' }),
  });
}

async function googleStart(request, env) {
  if (request.method !== 'GET') return fail(405, 'invalid_request');
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return fail(503, 'sign_in_not_connected');
  if (!env.DB) return fail(503, 'storage_unavailable');

  const url = new URL(request.url);
  const state = random(24);
  const nonce = random(24);
  const returnTo = safeReturnTo(url.searchParams.get('returnTo'), url.origin);
  try {
    await env.DB.prepare('INSERT INTO oauth_states (state_hash,nonce,created_at,expires_at) VALUES (?1,?2,?3,?4)')
      .bind(await digest(state), nonce, now(), new Date(Date.now() + OAUTH_SECONDS * 1000).toISOString()).run();
  } catch {
    return fail(503, 'storage_unavailable');
  }
  const sealed = await sealState({ state, nonce, returnTo, createdAt: Date.now() }, env.GOOGLE_CLIENT_SECRET);
  const callback = `${url.origin}/api/auth/google/callback`;
  const target = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  target.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: callback,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    prompt: 'select_account',
  }).toString();
  return withCookies(redirect(target.toString()), [cookie(OAUTH_COOKIE, sealed, OAUTH_SECONDS)]);
}

function decodePart(value) {
  return JSON.parse(new TextDecoder().decode(fromBase64Url(value)));
}

async function verifyIdToken({id_token: token, access_token}, clientId, nonce) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('invalid_id_token');
  const header = decodePart(parts[0]);
  const claims = decodePart(parts[1]);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('invalid_id_token');

  // Only used with exchangeCode's authenticated, direct HTTPS response,
  // never with a browser-supplied JWT. Confirm the same subject at UserInfo.
  if (!access_token || typeof access_token !== 'string') throw new Error('google_exchange_failed');
  const identity = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    redirect: 'manual', headers: { authorization: `Bearer ${access_token}`, accept: 'application/json' },
  });
  if (identity.status >= 300 && identity.status < 400) throw new Error('invalid_access_token');
  if (!identity.ok) throw new Error('invalid_access_token');
  const profile = await identity.json();
  if (profile.sub !== claims.sub || profile.email !== claims.email || profile.email_verified !== true)
    throw new Error('invalid_id_token');

  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const time = Math.floor(Date.now() / 1000);
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss)) throw new Error('invalid_id_token');
  if (!audience.includes(clientId)) throw new Error('invalid_id_token');
  if (!Number.isFinite(claims.exp) || claims.exp <= time) throw new Error('invalid_id_token');
  if (!Number.isFinite(claims.iat) || claims.iat > time + 60) throw new Error('invalid_id_token');
  if (claims.nonce !== nonce || typeof claims.sub !== 'string' || !claims.sub) throw new Error('invalid_id_token');
  if (claims.email_verified !== true || typeof claims.email !== 'string' || !claims.email.includes('@')) throw new Error('invalid_id_token');
  return {
    subject: claims.sub.slice(0, 255),
    email: claims.email.trim().slice(0, 254),
    name: typeof claims.name === 'string' ? claims.name.trim().slice(0, 160) : '',
    picture: typeof claims.picture === 'string' && /^https:\/\//.test(claims.picture) ? claims.picture.slice(0, 1000) : '',
  };
}

async function exchangeCode(code, env, callback) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    redirect: 'manual',
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: callback,
      grant_type: 'authorization_code',
    }),
  });
  if (!response.ok) throw new Error('google_exchange_failed');
  const body = await response.json();
  if (typeof body.id_token !== 'string') throw new Error('google_exchange_failed');
  return body;
}

async function createSession(env, profile) {
  const createdAt = now();
  await env.DB.prepare(`INSERT INTO shipsite_users
    (id,provider,provider_subject,email,name,picture,created_at,updated_at)
    VALUES (?1,'google',?2,?3,?4,?5,?6,?6)
    ON CONFLICT(provider,provider_subject) DO UPDATE SET email=excluded.email,name=excluded.name,picture=excluded.picture,updated_at=excluded.updated_at`)
    .bind(crypto.randomUUID(), profile.subject, profile.email, profile.name || null, profile.picture || null, createdAt).run();
  const user = await env.DB.prepare('SELECT id,plan FROM shipsite_users WHERE provider=?1 AND provider_subject=?2')
    .bind('google', profile.subject).first();
  if (!user?.id) throw new Error('storage_unavailable');

  const token = random();
  const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000).toISOString();
  await env.DB.prepare('INSERT INTO shipsite_sessions (id,token_hash,user_sub,user_email,created_at,expires_at) VALUES (?1,?2,?3,?4,?5,?6)')
    .bind(crypto.randomUUID(), await digest(token), profile.subject, profile.email, createdAt, expiresAt).run();
  return { token, expiresAt };
}

async function googleCallback(request, env) {
  if (request.method !== 'GET') return fail(405, 'invalid_request');
  if (!ready(env)) return fail(503, env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? 'storage_unavailable' : 'sign_in_not_connected');
  const url = new URL(request.url);
  const stored = cookies(request)[OAUTH_COOKIE];
  const state = await openState(stored, env.GOOGLE_CLIENT_SECRET);
  const expired = !state || !Number.isFinite(state.createdAt) || Date.now() - state.createdAt > OAUTH_SECONDS * 1000 || state.createdAt > Date.now() + 60000;

  if (url.searchParams.get('error')) {
    const destination = state && !expired ? safeReturnTo(state.returnTo, url.origin) : '/';
    const target = new URL(destination, url.origin);
    target.searchParams.set('auth_error', 'google_sign_in_cancelled');
    return withCookies(redirect(target.pathname + target.search), [clearCookie(OAUTH_COOKIE)]);
  }
  if (expired || !url.searchParams.get('state') || url.searchParams.get('state') !== state.state) {
    return withCookies(fail(400, 'invalid_state'), [clearCookie(OAUTH_COOKIE)]);
  }
  const code = url.searchParams.get('code');
  if (!code) return withCookies(fail(400, 'missing_code'), [clearCookie(OAUTH_COOKIE)]);
  try {
    const consumed = await env.DB.prepare(
      'UPDATE oauth_states SET used_at=?1 WHERE state_hash=?2 AND nonce=?3 AND used_at IS NULL AND expires_at>?4',
    ).bind(now(), await digest(url.searchParams.get('state')), state.nonce, now()).run();
    if (consumed.meta?.changes !== 1) {
      return withCookies(fail(400, 'invalid_state'), [clearCookie(OAUTH_COOKIE)]);
    }
  } catch {
    return withCookies(fail(503, 'storage_unavailable'), [clearCookie(OAUTH_COOKIE)]);
  }

  try {
    const callback = `${url.origin}/api/auth/google/callback`;
    const token = await exchangeCode(code, env, callback);
    const profile = await verifyIdToken(token, env.GOOGLE_CLIENT_ID, state.nonce);
    const session = await createSession(env, profile);
    const destination = safeReturnTo(state.returnTo, url.origin);
    return withCookies(redirect(destination), [
      clearCookie(OAUTH_COOKIE),
      cookie(SESSION_COOKIE, session.token, SESSION_SECONDS),
      cookie(HINT_COOKIE, '1', SESSION_SECONDS, false),
    ]);
  } catch (error) {
    const message = String(error?.message || error);
    if (message === 'google_exchange_failed' || message === 'google_keys_unavailable') {
      return withCookies(fail(502, message), [clearCookie(OAUTH_COOKIE)]);
    }
    if (message === 'invalid_id_token') return withCookies(fail(401, message), [clearCookie(OAUTH_COOKIE)]);
    return withCookies(fail(503, 'storage_unavailable'), [clearCookie(OAUTH_COOKIE)]);
  }
}

async function me(request, env) {
  if (request.method !== 'GET') return fail(405, 'invalid_request');
  const token = cookies(request)[SESSION_COOKIE];
  if (!token) return signedOut();
  if (!env.DB) return fail(503, 'storage_unavailable');
  try {
    const tokenHash = await digest(token);
    const row = await env.DB.prepare(`SELECT s.id AS session_id,s.expires_at,s.user_email,u.name,u.picture,COALESCE(b.tier,u.plan) AS plan
      FROM shipsite_sessions s LEFT JOIN shipsite_users u
      ON u.provider='google' AND u.provider_subject=s.user_sub LEFT JOIN billing_accounts b ON b.account=s.user_email WHERE s.token_hash=?1`).bind(tokenHash).first();
    if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
      if (row?.session_id) await env.DB.prepare('DELETE FROM shipsite_sessions WHERE id=?1').bind(row.session_id).run();
      return withCookies(signedOut(), [clearCookie(SESSION_COOKIE), clearCookie(HINT_COOKIE, false)]);
    }
    return json({
      ok: true,
      signedIn: true,
      user: { email: row.user_email, name: row.name || null, picture: row.picture || null },
      plan: row.plan || 'free',
      subscription: Boolean(row.plan && row.plan !== 'free'),
    });
  } catch {
    return fail(503, 'storage_unavailable');
  }
}

async function logout(request, env) {
  if (request.method !== 'POST') return fail(405, 'invalid_request');
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return fail(403, 'invalid_origin');
  const token = cookies(request)[SESSION_COOKIE];
  if (token && env.DB) {
    try {
      await env.DB.prepare('DELETE FROM shipsite_sessions WHERE token_hash=?1').bind(await digest(token)).run();
    } catch {
      // The browser cookies are still cleared, so storage trouble cannot trap a visitor in a session.
    }
  }
  const navigation = request.headers.get('x-requested-with') !== 'fetch' && (request.headers.get('accept') || '').includes('text/html');
  const response = navigation ? redirect('/') : json({ ok: true });
  return withCookies(response, [clearCookie(SESSION_COOKIE), clearCookie(HINT_COOKIE, false), clearCookie(OAUTH_COOKIE)]);
}

export async function handleAuth(request, env, path) {
  if (path === '/api/auth/config') return config(request, env);
  if (path === '/api/auth/google/start') return googleStart(request, env);
  if (path === '/api/auth/google/callback') return googleCallback(request, env);
  if (path === '/api/auth/me') return me(request, env);
  if (path === '/api/auth/logout') return logout(request, env);
  return null;
}
