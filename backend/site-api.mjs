// Faceless Video's own API. The launch is free-first: no sign-in or checkout
// control is shown, and the paid routes answer honestly until the owner adds
// the provider keys and approves sales. Contact and aggregate events work now.
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
});
const fail = (status, error, extra = {}) => json({ ok: false, error, ...extra }, status);
const hex = (bytes) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('');
const id = (prefix) => prefix + hex(8);
const text = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
const safePath = (v) => typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v.slice(0, 300) : '/';
const returnTo = (v, origin) => { try { const base = new URL(origin); const u = new URL(v || '/', base); return u.origin === base.origin && u.pathname.startsWith('/') ? u.pathname + u.search : '/'; } catch { return '/'; } };
const redirect = (location, status = 302) => new Response(null, { status, headers: { location, 'cache-control': 'no-store' } });
const html = (title, body, status = 200, location = '/') => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font-family:system-ui;max-width:42rem;margin:4rem auto;padding:0 1.5rem;line-height:1.6"><h1>${title}</h1><p>${body}</p><p><a href="${location}">Back to Faceless Video</a></p></body></html>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
const db = (env) => { if (!env.DB) throw new Error('db_unavailable'); return env.DB; };
const now = () => new Date().toISOString();
const clientKey = (request) => request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
const sha = async (v) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))), b => b.toString(16).padStart(2, '0')).join('');

async function readJson(request, limit = 65536) {
  const type = request.headers.get('content-type') || '';
  if (!type.includes('application/json') && !type.includes('application/x-www-form-urlencoded') && !type.includes('multipart/form-data')) return fail(415, 'unsupported_media_type');
  const raw = await request.text();
  if (raw.length > limit) return fail(413, 'too_large');
  try {
    if (type.includes('json')) return JSON.parse(raw || '{}');
    const form = type.includes('urlencoded') ? new URLSearchParams(raw) : await new Response(raw, { headers: { 'content-type': type } }).formData().catch(() => new URLSearchParams());
    return Object.fromEntries(form.entries());
  } catch { return fail(400, 'invalid_input'); }
}

async function contact(request, env) {
  if (request.method !== 'POST') return fail(405, 'invalid_request');
  const body = await readJson(request);
  if (body instanceof Response) return body;
  if (body.website || body.company_url) return json({ ok: true }); // honeypot: accept without storing
  const message = text(body.message, 4000), email = text(body.email, 254), name = text(body.name, 120);
  const path = safePath(body.path || '/contact/');
  if (!message || (email && !emailOk(email))) return fail(400, 'invalid_input');
  const requestKey = text(request.headers.get('idempotency-key') || body.request_key, 128);
  const visitor = await sha(clientKey(request) + '|' + (env.SHIPSITE_PROJECT_ID || ''));
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  try {
    const d = db(env);
    if (requestKey) {
      const prior = await d.prepare('SELECT id FROM shipsite_contact_messages WHERE request_key=?1').bind(requestKey).first();
      if (prior) return json({ ok: true, id: prior.id });
    }
    const recent = await d.prepare("SELECT count(*) n FROM shipsite_contact_messages WHERE json_extract(payload,'$.visitor')=?1 AND created_at>?2").bind(visitor, since).first();
    if ((recent?.n || 0) >= 5) return fail(429, 'rate_limited');
    const messageId = id('msg_'), createdAt = now();
    const payload = JSON.stringify({ name, email, message, date: createdAt, path, visitor, request_key: requestKey || null });
    await d.prepare('INSERT INTO shipsite_contact_messages (id,path,payload,created_at,request_key,status) VALUES (?1,?2,?3,?4,?5,?6)')
      .bind(messageId, path, payload, createdAt, requestKey || null, 'new').run();
    return json({ ok: true, id: messageId });
  } catch (e) {
    if (String(e?.message || e).includes('UNIQUE') && requestKey) {
      const prior = await db(env).prepare('SELECT id FROM shipsite_contact_messages WHERE request_key=?1').bind(requestKey).first();
      if (prior) return json({ ok: true, id: prior.id });
    }
    return fail(503, 'storage_unavailable');
  }
}

const EVENTS = new Set(['task_start', 'task_complete', 'task_error', 'cta_click', 'paywall_shown', 'price_view', 'first_paid_use', 'page_view', 'dwell']);
async function events(request, env) {
  if (request.method !== 'POST') return fail(405, 'invalid_request');
  const body = await readJson(request, 16384);
  if (body instanceof Response) return body;
  const name = text(body.name, 40);
  if (!EVENTS.has(name)) return fail(400, 'invalid_input');
  const path = safePath(body.path);
  const props = body.props && typeof body.props === 'object' && !Array.isArray(body.props) ? body.props : {};
  const clean = {};
  for (const [k, v] of Object.entries(props).slice(0, 24)) {
    if (/sid|attempt|checkout|session|token|email|ip|user/i.test(k)) continue;
    if (typeof v === 'string') clean[k] = v.slice(0, 160);
    else if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
    else if (typeof v === 'boolean') clean[k] = v;
  }
  // Aggregate mode: no sid, attempt_id or checkout reference is retained.
  try {
    await db(env).prepare('INSERT INTO shipsite_events (id,name,path,props,created_at) VALUES (?1,?2,?3,?4,?5)')
      .bind(id('evt_'), name, path, JSON.stringify(clean), now()).run();
    return json({ ok: true });
  } catch { return fail(503, 'storage_unavailable'); }
}

function payStatus(env) {
  const production = env.SHIPSITE_ENVIRONMENT === 'production';
  const key = production ? env.PAYMENT_SECRET_KEY : (env.PAYMENT_TEST_SECRET_KEY || env.PAYMENT_SECRET_KEY);
  const bound = Boolean(key);
  const mode = /_live_|^sk_live|^rk_live/.test(key || '') ? 'live' : 'test';
  return { ok: true, keysBound: bound, mode, project: env.SHIPSITE_PROJECT_ID || '', products: {}, publicSalesAllowed: false };
}
function plans() {
  return { ok: true, plan: 'free', publicSalesAllowed: false, plans: [
    { id: 'free', name: 'Free', price_usd: 0, period: 'month', available: true, limits: { usage_per_month: 0, versions_per_batch: 1, style_presets: 0 }, entitlements: ['Local editing', 'Local exports', 'No account required'] },
    { id: 'creator', name: 'Creator', price_usd: 9, period: 'month', annual_usd: 90, available: false, limits: { usage_per_month: 30, versions_per_batch: 2, style_presets: 3 }, entitlements: ['30 finished versions a month', '2 tailored versions per batch', '3 reusable style presets'] },
    { id: 'creator-year', name: 'Creator (annual)', price_usd: 90, period: 'year', available: false, limits: { usage_per_month: 30, versions_per_batch: 2, style_presets: 3 }, entitlements: ['30 finished versions a month', '2 tailored versions per batch', '3 reusable style presets'] },
    { id: 'studio', name: 'Studio', price_usd: 18, period: 'month', annual_usd: 180, available: false, limits: { usage_per_month: 90, versions_per_batch: 4, style_presets: 12 }, entitlements: ['90 finished versions a month', '4 tailored versions per batch', '12 reusable style presets'] },
    { id: 'studio-year', name: 'Studio (annual)', price_usd: 180, period: 'year', available: false, limits: { usage_per_month: 90, versions_per_batch: 4, style_presets: 12 }, entitlements: ['90 finished versions a month', '4 tailored versions per batch', '12 reusable style presets'] },
  ] };
}

export async function handleApi(request, env) {
  const url = new URL(request.url), path = url.pathname;
  if (path === '/api/_site/contact') return contact(request, env);
  if (path === '/api/_site/events') return events(request, env);
  if (path === '/api/auth/config') return json({ ok: true, enabled: false, provider: 'google', reason: 'free_first_launch' });
  if (path === '/api/auth/me') return json({ ok: true, user: null });
  if (path === '/api/auth/logout') return request.method === 'POST' ? json({ ok: true }) : fail(405, 'invalid_request');
  if (path === '/api/auth/google/start' || path === '/api/auth/google/callback') {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return html('Sign-in is not available yet', 'Faceless Video is free to use without an account. Sign-in will open once the owner connects it.', 503, '/');
    return fail(503, 'provider_unavailable');
  }
  if (path === '/api/pay/status') return json(payStatus(env));
  if (path === '/api/pay/plan') return json(plans());
  if (path === '/api/pay/checkout' || path === '/api/pay/portal') {
    return html('Paid plans are coming soon', 'Editing and exports are free in your browser today. Paid plans are not on sale yet, so no payment was started.', 503, '/pricing/');
  }
  if (path === '/api/pay/return') return redirect(returnTo(url.searchParams.get('returnTo') || '/', url.origin));
  if (path === '/api/pay/webhook') return request.method === 'POST' ? fail(503, 'provider_unavailable') : fail(405, 'invalid_request');
  return fail(404, 'not_found');
}
