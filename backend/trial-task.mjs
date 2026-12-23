// Server-only trial_task settlement writer (measurement policy, 2026-12).
//
// Faceless Video runs every logical job — a local export and a paid style
// batch alike — on the visitor's device. The server never executes a job and
// has no reliable evidence of a job's outcome (the aggregate
// /api/_site/events rows are browser claims, not server evidence), so nothing
// on this site calls this module today: per the policy, no trial_task rows
// are invented for device work, and the gap is reported instead.
//
// When a genuine server-side job settlement appears (a route that finishes a
// job with server evidence), call settleTrialTask() from that handler only.
// Never expose it to a browser: /api/_site/events rejects the trial_task
// name outright, and no other route may accept it.
//
// Row: one per logical job, INSERT OR IGNORE into the existing
// shipsite_events table.
//   id    = "evs_" + first 16 lowercase hex chars of SHA-256 over the UTF-8
//           JSON array ["trial_task", projectId, stableJobId]
//   name  = "trial_task"
//   props = { access, outcome, cost_micros, allowance, hit, covered_from,
//             stable_job_id }
// Unknowns stay null. Nothing is inferred from the lane, page copy, prices
// or the account's current plan — the caller passes only values it can prove
// server-side (access from the entitlement actually reserved, including
// packs; outcome "ok" only for a delivery proven usable server-side, else
// "error"; cost_micros the actual total USD millionths including retries;
// allowance the per-30-day job limit that was actually in force; hit 1 on
// the one settlement where the account reached that limit, else 0;
// covered_from an ISO instant only once measurement has been continuous and
// complete under this policy since it).

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const JOB_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;

export async function settleTrialTask(env, job) {
  const projectId = env.SHIPSITE_PROJECT_ID;
  if (!env.DB || typeof projectId !== 'string' || projectId.length === 0)
    throw new Error('trial_task_unavailable'); // wrong or unset project: never write
  if (!JOB_ID.test(String(job?.stable_job_id ?? job?.stableJobId ?? '')))
    throw new Error('invalid_stable_job_id');
  const stableJobId = (job.stable_job_id ?? job.stableJobId).trim();
  const access = job.access;
  if (access !== 'free' && access !== 'paid') throw new Error('invalid_access');
  const outcome = job.outcome ?? null; // unknown -> null, never guessed
  if (outcome !== null && outcome !== 'ok' && outcome !== 'error') throw new Error('invalid_outcome');
  let costMicros = job.cost_micros ?? job.costMicros ?? null;
  if (costMicros !== null) {
    costMicros = Math.round(Number(costMicros));
    if (!Number.isFinite(costMicros) || costMicros < 0) throw new Error('invalid_cost_micros');
  }
  let allowance = job.allowance ?? null;
  if (allowance !== null) {
    allowance = Math.round(Number(allowance));
    if (!Number.isFinite(allowance) || allowance < 0) throw new Error('invalid_allowance');
  }
  const hit = job.hit ?? 0;
  if (hit !== 0 && hit !== 1) throw new Error('invalid_hit');
  const coveredFrom = job.covered_from ?? job.coveredFrom ?? null;
  if (coveredFrom !== null && !(typeof coveredFrom === 'string' && ISO.test(coveredFrom)))
    throw new Error('invalid_covered_from');
  const occurredAt = typeof job.occurred_at === 'string' && ISO.test(job.occurred_at) ? job.occurred_at : new Date().toISOString();
  const path = typeof job.path === 'string' && job.path.startsWith('/') ? job.path.slice(0, 300) : '/';
  const payload = JSON.stringify(['trial_task', projectId, stableJobId]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  const rowId = 'evs_' + Array.from(new Uint8Array(digest).slice(0, 8), b => b.toString(16).padStart(2, '0')).join('');
  const props = JSON.stringify({
    access,
    outcome,
    cost_micros: costMicros,
    allowance,
    hit,
    covered_from: coveredFrom,
    stable_job_id: stableJobId,
  });
  const createdAt = new Date().toISOString();
  const result = await env.DB.prepare(
    'INSERT OR IGNORE INTO shipsite_events (id,name,path,props,created_at,occurred_at,sid) VALUES (?1,?2,?3,?4,?5,?6,NULL)'
  ).bind(rowId, 'trial_task', path, props, createdAt, occurredAt).run();
  return { id: rowId, ignored: (result?.meta?.changes ?? 1) === 0 };
}
