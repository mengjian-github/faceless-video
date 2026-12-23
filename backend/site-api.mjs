import { payment } from './payment.mjs';
// Faceless Video's own API. The launch is free-first: no sign-in or checkout
// control is shown, and the paid routes answer honestly until the owner adds
// the provider keys and approves sales. Contact and aggregate events work now.
import { handleAuth } from './auth.mjs';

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

const EVENTS = new Set(['task_start', 'task_complete', 'task_error', 'cta_click', 'paywall_shown', 'price_view', 'first_paid_use', 'page_view', 'dwell', 'file_selected', 'input_change', 'export', 'download', 'copy', 'signup_started', 'signin_started']);
// Short-lived, per-isolate abuse protection, separate from stored counts.
const eventRates = new Map();
let rateMinute = 0;
function eventLimited(headers) {
  const minute = Math.floor(Date.now() / 60000);
  if (minute !== rateMinute) { eventRates.clear(); rateMinute = minute; }
  const key = headers.get('x-shipsite-qa-visit') || headers.get('cf-connecting-ip') || 'local';
  const n = eventRates.get(key) || 0;
  if (n >= 120 || (!n && eventRates.size >= 20000)) return true;
  eventRates.set(key, n + 1);
  return false;
}
async function events(request, env) {
  if (request.method !== 'POST') return fail(405, 'invalid_request');
  const body = await readJson(request, 16384);
  if (body instanceof Response) return body;
  const name = text(body.name, 40);
  // trial_task rows are settled server-side only (backend/trial-task.mjs);
  // a browser can never create one, not even a well-formed one.
  if (name === 'trial_task') return fail(400, 'trial_task_server_only');
  if (!EVENTS.has(name)) return fail(400, 'invalid_input');
  const props = body.props || {};
  const marked = (v) => v.probe || v.synthetic || v.qa_probe || v.is_test || v.self_test || v.own_or_test || v.ownOrTest || v.smoke || v.test || v.test_run_id || v.testRunId ||
    v.livemode === false || /^(test|sandbox)$/i.test(v.mode);
  if (request.headers.get('DNT') === '1' || request.headers.get('Sec-GPC') === '1')
    return json({ ok: true, counted: false });
  if (eventLimited(request.headers)) return fail(429, 'rate_limited');
  const probe = request.headers.has('x-shipsite-probe') || request.headers.has('x-shipsite-test') ||
    request.headers.has('x-shipsite-qa-visit') || marked(body) || marked(props);
  const path = /^\/(?:privacy\/|terms\/|contact\/|pricing\/|cookies\/|refund\/)?$/.test(body.path) && typeof body.path === 'string' ? body.path : '/';
  // Keep the kit's short scalars (entrance, referrer host, utm_*, probe, job
  // outcome, plan ids); identifier-shaped keys never reach the row.
  const clean = {};
  // The version the server itself knows, validated, or null. A browser claim is
  // kept only when it validates and agrees with it; a claim that disagrees is
  // dropped, never overwritten — the row never carries a version the page did
  // not render (no forged server version).
  const envVersion = typeof env.SHIPSITE_EVENT_VERSION === 'string' && /^ver_[a-zA-Z0-9_.-]{1,124}$/.test(env.SHIPSITE_EVENT_VERSION) ? env.SHIPSITE_EVENT_VERSION : null;
  if (props && typeof props === 'object' && !Array.isArray(props)) {
    for (const [key, value] of Object.entries(props).slice(0, 24)) {
      if (key === 'site_version_id') {
        if (typeof value === 'string' && /^ver_[a-zA-Z0-9_.-]{1,124}$/.test(value) && (!envVersion || value === envVersion)) clean.site_version_id = value;
        continue;
      }
      if (!/^[a-z][a-z0-9_]{0,39}$/.test(key) || /sid|attempt|checkout|session|token|email|ip|user/i.test(key)) continue;
      if (typeof value === 'string' && value.length <= 80) clean[key] = value;
      else if (typeof value === 'number' && Number.isFinite(value)) clean[key] = value;
      else if (typeof value === 'boolean') clean[key] = value;
    }
  }
  // An event without a valid claim carries the server's own validated version;
  // with neither source the row is left without one, not given an invented one.
  if (!clean.site_version_id && envVersion) clean.site_version_id = envVersion;
  if (probe) clean.probe = 1;
  // Aggregate mode: no sid, attempt_id or checkout reference is retained.
  try {
    await db(env).prepare('INSERT INTO shipsite_events (id,name,path,props,created_at,occurred_at,sid) VALUES (?1,?2,?3,?4,?5,?5,?6)')
      .bind(id('evt_'), name, path, JSON.stringify(clean), now(), null).run();
    return json({ ok: true });
  } catch { return fail(503, 'storage_unavailable'); }
}

function plans() {
  return { ok: true, plan: 'free', publicSalesAllowed: true, plans: [
    { id: 'free', name: 'Free', price_usd: 0, period: 'month', available: true, limits: { usage_per_month: 0, versions_per_batch: 1, style_presets: 0 }, entitlements: ['Local editing', 'Local exports', 'No account required'] },
    { id: 'creator', name: 'Creator', price_usd: 9, period: 'month', annual_usd: 90, available: true, limits: { usage_per_month: 30, versions_per_batch: 2, style_presets: 3 }, entitlements: ['30 batches a month', '2 tailored versions per batch', '3 reusable style presets'] },
    { id: 'creator-year', name: 'Creator (annual)', price_usd: 90, period: 'year', available: true, limits: { usage_per_month: 30, versions_per_batch: 2, style_presets: 3 }, entitlements: ['30 batches a month', '2 tailored versions per batch', '3 reusable style presets'] },
    { id: 'studio', name: 'Studio', price_usd: 18, period: 'month', annual_usd: 180, available: true, limits: { usage_per_month: 90, versions_per_batch: 4, style_presets: 12 }, entitlements: ['90 batches a month', '4 tailored versions per batch', '12 reusable style presets'] },
    { id: 'studio-year', name: 'Studio (annual)', price_usd: 180, period: 'year', available: true, limits: { usage_per_month: 90, versions_per_batch: 4, style_presets: 12 }, entitlements: ['90 batches a month', '4 tailored versions per batch', '12 reusable style presets'] },
  ] };
}

export async function handleApi(request, env) {
  const url = new URL(request.url), path = url.pathname;
  if (path === '/api/_site/contact') return contact(request, env);
  if (path === '/api/_site/events') return events(request, env);
  const auth = await handleAuth(request, env, path);
  if (auth) return auth;
  if (path === '/api/pay/batch') {
    if (request.method !== 'POST' || request.headers.get('origin') !== new URL(request.url).origin) return json({ok:false},403);
    const session = await handleAuth(new Request(request.url,{headers:request.headers}),env,'/api/auth/me');
    if (!session.ok) return json({ok:false},401);
    const {user,plan} = await session.json();
    const limit = plans().plans.find(p=>p.id===plan)?.limits.usage_per_month;
    if (!user?.email || !limit) return json({ok:false},403);
    const row = await env.DB.prepare(`INSERT INTO batch_usage(account,month,uses) VALUES(?1,?2,1)
      ON CONFLICT(account,month) DO UPDATE SET uses=uses+1 WHERE uses<?3 RETURNING uses`)
      .bind(user.email.toLowerCase(),new Date().toISOString().slice(0,7),limit).first();
    return row ? json({ok:true,remaining:limit-row.uses}) : json({ok:false},429);
  }
  if (path === '/api/pay/plan') {
    const result=plans();
    const session=await handleAuth(request,env,'/api/auth/me');
    const id=session.ok ? (await session.json()).plan : 'free';
    const current=result.plans.find(p=>p.id===id) ?? result.plans.find(p=>p.id==='free');
    result.plan=current.id;
    result.limits=current.limits;
    return json(result);
  }
  if(path.startsWith('/api/pay/')) {
    try { return await payment(request,env,url); }
    catch { return path.endsWith('/webhook') || path.endsWith('/relay') ? fail(503,'provider_unavailable') : html('Billing unavailable','Please try again shortly.',503,'/pricing/'); }
  }
  return fail(404,'not_found');
}
