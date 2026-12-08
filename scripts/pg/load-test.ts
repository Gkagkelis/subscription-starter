// HYPERADAR 2027 — Φάση 8 · Δοκιμές αντοχής της Research Queue + Credit Engine (ΤΟΠΙΚΗ Postgres, ψεύτικες μηχανές AI, καμία κλήση AI/πληρωμή).
// Για κάθε επίπεδο Ν (10 → 10.000 εικονικοί χρήστες): Ν ταυτόχρονες υποβολές έρευνας (+ διπλά κλικ/ανανεώσεις) → εργάτες αδειάζουν την ουρά
// με «κρασαρίσματα» (χαμένα leases), 429 του παρόχου και διπλές αποστολές. ΜΕΤΡΑΜΕ: χρόνους υποβολής (p50/p95/p99), ρυθμό ολοκλήρωσης,
// σφάλματα, διπλές χρεώσεις, αρνητικά υπόλοιπα, ορφανές δεσμεύσεις, δικαιοσύνη. Τα αποτελέσματα είναι ΜΕΤΡΗΣΕΙΣ ΑΥΤΟΥ ΤΟΥ ΜΗΧΑΝΗΜΑΤΟΣ
// (1 τοπική Postgres) — όχι της παραγωγής (Supabase/Vercel/OpenAI): η μετάφραση σε παραγωγή είναι ΕΚΤΙΜΗΣΗ (βλ. QA_TEST_MATRIX §17).
import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { CATALOG } from '../../lib/hyperadar/plans2027';
import * as L from '../../lib/hyperadar/ledger';
import { enqueueResearch } from '../../lib/hyperadar/queue';
import { tick, type EngineDeps } from '../../lib/hyperadar/worker';
import { fromMicrodata } from '../../lib/hyperadar/single';
import type { MeterFail } from '../../lib/hyperadar/meter';

const CFG = { host: '127.0.0.1', port: Number(process.env.HPG_PORT || 54329), user: 'postgres' };
const DBN = process.env.LOAD_DB ?? 'hyperadar_load_test';
const ROOT = path.resolve(__dirname.includes('/tmp') ? process.cwd() : path.join(__dirname, '..', '..'));
const LEVELS = (process.env.LEVELS ?? '10,100,500,1000,5000,10000').split(',').map(Number);
const POOL = Number(process.env.POOL ?? 40);          // συνδέσεις όπως ένας περιορισμένος pooler (Supabase Free ~60 μέσω pooler)
const WORKERS = Number(process.env.WORKERS ?? 8);     // εργάτες = όριο ταυτόχρονων (εγκεκριμένο 8)
const prep = (v: unknown) => (v !== null && typeof v === 'object' && !(v instanceof Date) && !(Array.isArray(v) && v.every((x) => typeof x === 'string'))) ? JSON.stringify(v) : v;
function pgDb(c: pg.Pool): L.Db {
  const sig = (args: Record<string, unknown>) => { const k = Object.keys(args); return { s: k.map((x, i) => `${x} => $${i + 1}`).join(', '), v: k.map((x) => prep(args[x])) }; };
  return { fn: async (name, args) => { const { s, v } = sig(args); return (await c.query(`select ${name}(${s}) as v`, v)).rows[0].v; },
    rows: async (name, args) => { const { s, v } = sig(args); return (await c.query(`select * from ${name}(${s})`, v)).rows; } };
}
const pct = (a: number[], q: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const OPTS = ['Α', 'Β', 'Γ', 'Δ'];
const Q = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'q' + (i + 1), text: `Ερώτηση ${i + 1};`, type: 'single', options: OPTS }));
let fails: MeterFail[] = []; let rate429 = 0; let crash = 0;
const mk = (q: any) => ({ ...q, kind: 'estimate', distribution: OPTS.map((label, i) => ({ label, pct: [40, 30, 20, 10][i] })), by_age: null });
const deps: EngineDeps = {
  deepStart: async (i) => ({ published: [], facts: [], ageGroups: ['<25', '25–39', '40–54', '55+'], libUsed: [], evidence: {}, sampleBlock: { n: i.sample.n }, marketCard: null }),
  deepChunk: async (_j, qs) => { if (Math.random() < crash) throw new Error('fetch failed: simulated crash'); return { results: qs.map(mk) }; },
  deepQC: async () => ({ checks: 0 }),
  assembleFinal: (results) => ({ results }),
  runSurvey: async (i) => { if (Math.random() < crash) throw new Error('fetch failed: simulated crash'); return { results: i.questions.map(mk), qc_internal: {} }; },
  buildMicrodata: async () => ({ none: true }), fromMicrodata,
  meter: (fn) => { const f: MeterFail[] = Math.random() < rate429 ? [{ status: 429, retry_after: 1 }] : []; return { result: fn(), rows: async () => [{ kind: 'mock', model: 'mock', in: 1, cached: 0, out: 1, ms: 1 }], fails: () => f, uses: () => [] }; },
  usd: () => 0.001
};

async function main() {
  const root = new pg.Client({ ...CFG, database: 'postgres' }); await root.connect();
  await root.query(`drop database if exists ${DBN} with (force)`); await root.query(`create database ${DBN}`); await root.end();
  const pool = new pg.Pool({ ...CFG, database: DBN, max: POOL });
  const c = await pool.connect();
  for (const f of ['scripts/pg/supabase_stub.sql', 'supabase/migrations/20261205000000_hyperadar_credits.sql', 'supabase/migrations/20261205000100_hyperadar_credits_v2.sql', ...['002_hyperadar_2027_phase2', '003_hyperadar_cron', '004_hyperadar_intelligence', '005_hyperadar_queue', '006_hyperadar_workspaces', '007_hyperadar_corporate', '008_hyperadar_models', '009_hyperadar_billing', '010_hyperadar_decisions', '011_hyperadar_admin', ...(process.env.QUEUE_V2 === '0' ? [] : ['012_hyperadar_queue_perf'])].map((x) => `supabase/drafts_2027/${x}.sql`)])
    await c.query(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  // ουρά: όριο ανά λογαριασμό χαλαρό για το τεστ, συνολικό = WORKERS· φρένο κόστους υψηλό (το μετράμε χωριστά στα τεστ λειτουργίας)
  await c.query(`update hyperadar_settings set value = value || jsonb_build_object('global_max_running', ${WORKERS}::int, 'daily_cost_cap_usd', 100000, 'account_daily_cost_cap_usd', 1000) where key = 'queue'`);
  c.release();
  const db = pgDb(pool);
  const results: any[] = [];
  const maxN = LEVELS.reduce((a, b) => a + b, 0);   // κάθε επίπεδο με ΝΕΟΥΣ χρήστες
  // λογαριασμοί Pro με 100 credits (ένα SQL statement — όπως θα τα έδινε το webhook)
  const t0 = Date.now();
  const pro = CATALOG.pro;
  await pool.query(`insert into auth.users(id, email) select gen_random_uuid(), 'lt' || g || '@test.gr' from generate_series(1, $1) g`, [maxN]);
  const ids: string[] = (await pool.query(`select id from auth.users where email like 'lt%@test.gr' order by email`)).rows.map((r) => r.id);
  const startIso = new Date(Date.now() - 864e5).toISOString(), endIso = new Date(Date.now() + 29 * 864e5).toISOString();
  for (let i = 0; i < ids.length; i += 500) {
    await pool.query(`select hyperadar_grant(u, 'month', 100, $2::timestamptz, 'lt:' || u, hyperadar_entitle(u, 'pro', $3, 'subscription', 'polar_subscription', 'lt_' || u, $1::timestamptz, $2::timestamptz, '{}'::jsonb, 'user'), null, 'load', 'user', null) from unnest($4::uuid[]) u`,
      [startIso, endIso, pro.version, ids.slice(i, i + 500)]);
  }
  console.log(`setup: ${ids.length} λογαριασμοί Pro σε ${((Date.now() - t0) / 1000).toFixed(1)}″`);
  const ents = new Map<string, any[]>();
  const entRows = (await pool.query('select * from hyperadar_entitlements')).rows;
  for (const e of entRows) ents.set(e.account_id, [{ ...e, starts_at: new Date(e.starts_at).toISOString(), ends_at: e.ends_at ? new Date(e.ends_at).toISOString() : null }]);

  let used = 0;
  for (const N of LEVELS) {
    rate429 = 0.03; crash = 0.02;
    const users = ids.slice(used, used + N); used += N;
    // 1) Ν ταυτόχρονες υποβολές · 10% των χρηστών κάνει «διπλό κλικ» (ίδιο idem) · ανά 5 ερωτήσεις → Basic (1 credit)
    const lat: number[] = []; let okN = 0, errN = 0, dupReplays = 0; const errMsgs: Record<string, number> = {};
    const tA = Date.now();
    await Promise.all(users.flatMap((u, i) => {
      const one = async (idem: string) => { const s = Date.now(); try { const r: any = await enqueueResearch(db, { account: u, user: u, ents: ents.get(u)!, idem, brief: 'Δοκιμή αντοχής', questions: Q(5), sample: { n: 300 }, features: { analytics: true, micro: false } }); lat.push(Date.now() - s); if (r.ok) { okN++; if (r.replay) dupReplays++; } else { errN++; errMsgs[r.msg] = (errMsgs[r.msg] ?? 0) + 1; } } catch (e: any) { errN++; const k = String(e?.message ?? e).slice(0, 80); errMsgs[k] = (errMsgs[k] ?? 0) + 1; lat.push(Date.now() - s); } };
      return i % 10 === 0 ? [one('a' + i), one('a' + i)] : [one('a' + i)];
    }));
    const enqueueSec = (Date.now() - tA) / 1000;
    // 2) εργάτες αδειάζουν την ουρά (κάθε «κλήση εργάτη» = ένα tick)· 1% των ticks «πεθαίνει» πριν αποθηκεύσει (χαμένο lease → ανάκτηση)
    const tB = Date.now(); let ticks = 0, lostLeases = 0; let idle = 0;
    const deadline = Date.now() + 15 * 60 * 1000;
    while (Date.now() < deadline) {
      const r = await Promise.all(Array.from({ length: WORKERS }, async (_, w) => {
        ticks++;
        if (Math.random() < 0.01) { lostLeases++; return pool.query(`select hyperadar_job_claim(p_worker => $1, p_now => $2)`, ['ghost' + w, new Date().toISOString()]).then(() => ({ processed: 1, reason: 'ghost' })).catch(() => ({ processed: 0 })); }
        return tick(db, deps, { worker: 'w' + w, budgetMs: 40000 }).catch(() => ({ processed: 0, reason: 'err' }));
      }));
      const left = Number((await pool.query(`select count(*) n from hyperadar_jobs where status not in ('completed','failed','cancelled')`)).rows[0].n);
      if (left === 0) break;
      if (r.every((x: any) => !x.processed)) { idle++; await pool.query(`update hyperadar_jobs set run_after = now(), lease_until = case when lease_until > now() then now() - interval '1 second' else lease_until end where status in ('retry_wait','running','queued')`); await pool.query(`update hyperadar_queue_state set ai_pause_until = null`).catch(() => {}); await pool.query(`select hyperadar_jobs_recover(p_now => now())`).catch(() => {}); }   // συμπίεση χρόνου: αναμονές 429/backoff «περνούν» αμέσως
    }
    const drainSec = (Date.now() - tB) / 1000;
    // 3) ακεραιότητα
    const st = (await pool.query(`select j.status, count(*)::int n from hyperadar_jobs j where j.account_id = any($1::uuid[]) group by 1`, [users])).rows;
    const byStatus = Object.fromEntries(st.map((r) => [r.status, r.n]));
    const charged = (await pool.query(`select count(*)::int n from hyperadar_ledger g join hyperadar_holds h on h.id = g.hold_id where g.kind = 'capture' and h.account_id = any($1::uuid[])`, [users])).rows[0].n;
    const doubleCharged = (await pool.query(`select count(*)::int n from (select h.account_id from hyperadar_holds h where h.account_id = any($1::uuid[]) and h.status = 'captured' group by 1 having count(*) > 1) x`, [users])).rows[0].n;
    const negative = (await pool.query(`select count(*)::int n from (select lot_id, sum(delta) s from hyperadar_ledger group by lot_id having sum(delta) < 0) x`)).rows[0].n;
    const orphanHolds = (await pool.query(`select count(*)::int n from hyperadar_holds h where h.account_id = any($1::uuid[]) and h.status = 'held' and not exists (select 1 from hyperadar_jobs j where j.hold_id = h.id and j.status not in ('completed','failed','cancelled'))`, [users])).rows[0].n;
    const failedReleased = (await pool.query(`select count(*)::int n from hyperadar_jobs j join hyperadar_holds h on h.id = j.hold_id where j.account_id = any($1::uuid[]) and j.status = 'failed' and h.status <> 'released'`, [users])).rows[0].n;
    const balances = (await pool.query(`select min(s)::int mn, max(s)::int mx from (select l.account_id, sum(g.delta) s from hyperadar_lots l join hyperadar_ledger g on g.lot_id = l.id where l.account_id = any($1::uuid[]) and l.bucket='month' group by 1) x`, [users])).rows[0];
    const row = {
      N, submissions: N + Math.ceil(N / 10), ok: okN, errors: errN, error_kinds: errMsgs, duplicate_clicks_replayed: dupReplays,
      enqueue_p50_ms: pct(lat, 0.5), enqueue_p95_ms: pct(lat, 0.95), enqueue_p99_ms: pct(lat, 0.99), enqueue_per_sec: Math.round((N + N / 10) / enqueueSec),
      drain_sec: Math.round(drainSec * 10) / 10, studies_per_sec: Math.round(((byStatus.completed ?? 0) / Math.max(drainSec, 0.001)) * 10) / 10, ticks, lost_leases: lostLeases, idle_rounds: idle,
      completed: byStatus.completed ?? 0, failed: byStatus.failed ?? 0, other: Object.entries(byStatus).filter(([k]) => !['completed', 'failed'].includes(k)).map(([k, v]) => `${k}:${v}`).join(',') || '—',
      captures: charged, double_charged_accounts: doubleCharged, negative_lots: negative, orphan_holds: orphanHolds, failed_not_released: failedReleased, month_balance_min_max: `${balances.mn}/${balances.mx}`
    };
    results.push(row);
    console.log(JSON.stringify(row));
  }
  fs.writeFileSync(process.env.LOAD_OUT ?? '/tmp/load-results.json', JSON.stringify({ at: new Date().toISOString(), pool: POOL, workers: WORKERS, results }, null, 1));
  const bad = results.filter((r) => r.double_charged_accounts || r.negative_lots || r.orphan_holds || r.failed_not_released || r.captures > r.completed);
  console.log(bad.length ? `\n✗ ΠΡΟΒΛΗΜΑ ΑΚΕΡΑΙΟΤΗΤΑΣ σε ${bad.map((b) => b.N).join(',')}` : `\n✓ ακεραιότητα: 0 διπλές χρεώσεις · 0 αρνητικά · 0 ορφανές δεσμεύσεις σε όλα τα επίπεδα`);
  await pool.end();
  if (bad.length) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
