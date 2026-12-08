// HYPERADAR 2027 — ΠΡΟΒΑ ΒΑΣΗΣ ΓΙΑ ΤΟ ΛΑΝΣΑΡΙΣΜΑ (Final Release Preparation, 8/12/2026)
// ΜΟΝΟ σε απομονωμένη τοπική Postgres 17.6 (127.0.0.1:54329) — καμία σύνδεση με τη live βάση, καμία κλήση AI.
// Ελέγχει ολόκληρη τη σειρά του runbook: βάση «όπως η live σήμερα» με δεδομένα → migrations 002→012 με τη σειρά → δεύτερη εφαρμογή (ασφαλής επανάληψη)
// → μεταφορά δικαιωμάτων (dry-run → εφαρμογή → επαλήθευση) → ΠΛΗΡΗΣ αναίρεση 012→002 → σχήμα ΙΔΙΟ με πριν, δεδομένα ΙΔΙΑ → ξανά 002→012.
import pg from 'pg';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { planLegacyImport, applyLegacyImport, verifyLegacyImport, type LegacySnapshot } from '../../lib/hyperadar/legacyImport';
import type * as L from '../../lib/hyperadar/ledger';

const CFG = { host: '127.0.0.1', port: Number(process.env.HPG_PORT || 54329), user: 'postgres' };
const DBN = 'hyperadar_release_rehearsal';
const ROOT = path.resolve(__dirname.includes('/tmp') ? process.cwd() : path.join(__dirname, '..', '..'));
export const MIGRATIONS = ['002_hyperadar_2027_phase2', '003_hyperadar_cron', '004_hyperadar_intelligence', '005_hyperadar_queue', '006_hyperadar_workspaces', '007_hyperadar_corporate', '008_hyperadar_models', '009_hyperadar_billing', '010_hyperadar_decisions', '011_hyperadar_admin', '012_hyperadar_queue_perf'];
let pass = 0, fail = 0;
const ok = (id: string, cond: boolean, detail = '') => { if (cond) { pass++; console.log(`✓ ${id}`); } else { fail++; console.log(`✗ ${id} ${detail}`); } };
const prep = (v: unknown) => (v !== null && typeof v === 'object' && !(v instanceof Date) && !(Array.isArray(v) && v.every((x) => typeof x === 'string'))) ? JSON.stringify(v) : v;
const dbOf = (c: pg.Client): L.Db => {
  const sig = (args: Record<string, unknown>) => { const k = Object.keys(args); return { s: k.map((x, i) => `${x} => $${i + 1}`).join(', '), v: k.map((x) => prep(args[x])) }; };
  return { fn: async (n, a) => { const { s, v } = sig(a); return (await c.query(`select ${n}(${s}) as v`, v)).rows[0].v; }, rows: async (n, a) => { const { s, v } = sig(a); return (await c.query(`select * from ${n}(${s})`, v)).rows; } };
};
// «Υπογραφή» σχήματος: πίνακες+στήλες, συναρτήσεις (με σώμα), ευρετήρια, πολιτικές RLS, triggers, δικαιώματα πινάκων, επεκτάσεις, τύποι
const SIG_SQL = `
select 'col', table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||coalesce(column_default,'')||':'||is_nullable from information_schema.columns where table_schema in ('public','auth')
union all select 'fn', n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')#'||md5(pg_get_functiondef(p.oid)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','auth') and p.prokind in ('f','p')
union all select 'idx', schemaname||'.'||indexname||':'||md5(indexdef) from pg_indexes where schemaname in ('public','auth')
union all select 'pol', schemaname||'.'||tablename||'.'||policyname||':'||cmd||':'||coalesce(md5(qual),'')||':'||coalesce(md5(with_check),'') from pg_policies
union all select 'trg', event_object_table||'.'||trigger_name||':'||event_manipulation from information_schema.triggers where trigger_schema='public'
union all select 'rls', relname||':'||relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'
union all select 'grant', table_name||':'||grantee||':'||privilege_type from information_schema.role_table_grants where table_schema='public'
union all select 'type', t.typname from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typtype in ('e','c') and not exists (select 1 from pg_class c where c.reltype=t.oid and c.relkind in ('r','v'))
union all select 'ext', extname from pg_extension
order by 1, 2`;
const sig = async (c: pg.Client) => (await c.query(SIG_SQL)).rows.map((r: any) => Object.values(r).join(' '));
const dataHash = async (c: pg.Client) => {
  const parts: string[] = [];
  for (const t of ['auth.users', 'public.hyperadar_credits', 'public.hyperadar_usage']) parts.push(t + ':' + (await c.query(`select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) h, count(*) n from ${t} x`)).rows.map((r: any) => `${r.n}/${r.h}`).join());
  return parts.join(' ');
};

async function main() {
  const root = new pg.Client({ ...CFG, database: 'postgres' }); await root.connect();
  await root.query(`drop database if exists ${DBN} with (force)`); await root.query(`create database ${DBN}`); await root.end();
  const c = new pg.Client({ ...CFG, database: DBN }); await c.connect();
  const run = async (f: string) => c.query(fs.readFileSync(path.join(ROOT, f), 'utf8'));

  // 1) Η live βάση ΣΗΜΕΡΑ: μίμηση Supabase + οι 2 migrations του Hyperadar που ήδη τρέχουν + δεδομένα (πραγματικό αντίγραφο δικαιωμάτων αν υπάρχει, αλλιώς συνθετικά)
  for (const f of ['scripts/pg/supabase_stub.sql', 'supabase/migrations/20261205000000_hyperadar_credits.sql', 'supabase/migrations/20261205000100_hyperadar_credits_v2.sql']) await run(f);
  const snapPath = process.env.HYPERADAR_SNAPSHOT || '/home/claude/hyperadar2027/backup/rights_snapshot_2026-12-07.json';
  const real = fs.existsSync(snapPath);
  const snap: LegacySnapshot = real ? JSON.parse(fs.readFileSync(snapPath, 'utf8')) : {
    users: [{ id: crypto.randomUUID(), email: 'a@x', hyperadar_meta: { hyperadar_prepaid: { plan: 'starter', until: '2027-01-05T00:00:00Z', orders: ['polar:1'] } } }, { id: crypto.randomUUID(), email: 'b@x' }],
    hyperadar_credits: []
  };
  if (!real) snap.hyperadar_credits.push({ user_id: snap.users[0].id, credits: 200, plan: 'starter', period_start: '2026-12-01' });
  for (const u of snap.users) await c.query('insert into auth.users (id, email, raw_app_meta_data) values ($1, $2, $3)', [u.id, u.email ?? null, JSON.stringify(u.hyperadar_meta ?? {})]);
  for (const r of snap.hyperadar_credits) await c.query('insert into hyperadar_credits (user_id, credits, plan, period_start) values ($1, $2, $3, $4)', [r.user_id, r.credits, r.plan, r.period_start]);
  await c.query(`insert into hyperadar_usage (user_id, question, result_type, model) values ($1, 'δοκιμή', 'run', 'tester:pro'), ($1, '{"a":1}', 'example', 'example')`, [snap.users[0].id]);
  const sig0 = await sig(c), data0 = await dataHash(c);
  ok(`D1 βάση «όπως η live σήμερα»: ${snap.users.length} χρήστες (${real ? 'πραγματικό αντίγραφο δικαιωμάτων 7/12, μόνο τοπικά' : 'συνθετικά'}) · ${sig0.length} στοιχεία σχήματος`, sig0.length > 10);

  // 2) Migrations με ΤΗ ΣΕΙΡΑ του runbook, η καθεμία σε δική της συναλλαγή (αποτυχία → τίποτα μισό)
  const order: string[] = [];
  for (const m of MIGRATIONS) {
    try { await c.query('begin'); await run(`supabase/drafts_2027/${m}.sql`); await c.query('commit'); order.push(m.slice(0, 3)); }
    catch (e: any) { await c.query('rollback'); ok(`D2 εφαρμογή ${m}`, false, e.message); }
  }
  ok(`D2 migrations ${order.join('→')} εφαρμόστηκαν με τη σειρά, η καθεμία σε δική της συναλλαγή`, order.length === MIGRATIONS.length);
  const sig1 = await sig(c);
  ok('D3 τα υπάρχοντα δεδομένα (χρήστες, πιστώσεις, ιστορικό) ΔΕΝ άλλαξαν από τις migrations', (await dataHash(c)) === data0);
  // 3) Ασφαλής επανάληψη: αν κάποιο βήμα ξανατρέξει (π.χ. διακοπή σύνδεσης), δεν χαλάει τίποτα
  let rerun = true; for (const m of MIGRATIONS) { try { await c.query('begin'); await run(`supabase/drafts_2027/${m}.sql`); await c.query('commit'); } catch (e: any) { await c.query('rollback'); rerun = false; console.log('  rerun', m, e.message); } }
  ok('D4 δεύτερη εφαρμογή όλων των migrations: χωρίς σφάλμα και ίδιο σχήμα', rerun && JSON.stringify(await sig(c)) === JSON.stringify(sig1));
  const tables = (await c.query(`select count(*)::int n from information_schema.tables where table_schema='public' and table_name like 'hyperadar%'`)).rows[0].n;
  ok(`D5 μετά τις migrations: ${tables} πίνακες Hyperadar · RLS ενεργό σε όλους`, (await c.query(`select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname like 'hyperadar%' and not c.relrowsecurity`)).rows[0].n === 0);

  // 4) Μεταφορά δικαιωμάτων: dry-run (σχέδιο) → εφαρμογή ×2 → επαλήθευση
  const db = dbOf(c); const now = '2026-12-20T10:00:00.000Z';
  const plan = planLegacyImport(snap, now);
  const dry = plan.accounts.map((a) => `${a.user_id.slice(0, 8)} ${a.old.plan}/${a.old.credits}+${a.old.extra} → ${a.plan_id}/${a.expected.credits}+${a.expected.extra}`);
  console.log('  dry-run:', dry.join(' · ') || '—', `· παραλείπονται ${plan.skipped.length}`);
  await applyLegacyImport(db, plan); await applyLegacyImport(db, plan);
  const v = await verifyLegacyImport(db, plan, now);
  ok(`D6 μεταφορά δικαιωμάτων: ${plan.accounts.length} λογαριασμοί, κανείς δεν χάνει υπόλοιπο, 2η εφαρμογή = ίδιο αποτέλεσμα · ${plan.skipped.length} παραλείπονται (χωρίς δικαιώματα)`, v.ok, JSON.stringify(v).slice(0, 300));
  ok('D7 τα παλιά δεδομένα μένουν ανέγγιχτα μετά τη μεταφορά (η παλιά εφαρμογή συνεχίζει να δουλεύει αν χρειαστεί επαναφορά)', (await dataHash(c)) === data0);

  // 5) ΠΛΗΡΗΣ αναίρεση 012→002: σχήμα ΙΔΙΟ με πριν και ίδια παλιά δεδομένα
  let rb = true; for (const m of [...MIGRATIONS].reverse()) { const f = `supabase/drafts_2027/${m.slice(0, 3)}_rollback.sql`; try { await c.query('begin'); await run(f); await c.query('commit'); } catch (e: any) { await c.query('rollback'); rb = false; console.log('  rollback', f, e.message); } }
  const sig2 = await sig(c);
  const extra = sig2.filter((x) => !sig0.includes(x)), missing = sig0.filter((x) => !sig2.includes(x));
  ok('D8 αναίρεση 012→…→002 χωρίς σφάλμα', rb);
  ok(`D9 μετά την αναίρεση το σχήμα είναι ΑΚΡΙΒΩΣ το αρχικό (περισσεύουν ${extra.length}, λείπουν ${missing.length})`, extra.length === 0 && missing.length === 0, JSON.stringify({ extra: extra.slice(0, 8), missing: missing.slice(0, 8) }));
  ok('D10 μετά την αναίρεση τα παλιά δεδομένα είναι ΙΔΙΑ (χρήστες, πιστώσεις, ιστορικό)', (await dataHash(c)) === data0);
  // 6) Ξανά προς τα εμπρός (π.χ. δεύτερη απόπειρα λανσαρίσματος)
  let fw = true; for (const m of MIGRATIONS) { try { await c.query('begin'); await run(`supabase/drafts_2027/${m}.sql`); await c.query('commit'); } catch (e: any) { await c.query('rollback'); fw = false; console.log('  forward', m, e.message); } }
  ok('D11 νέα εφαρμογή 002→012 μετά την αναίρεση: ίδιο σχήμα με την πρώτη φορά', fw && JSON.stringify(await sig(c)) === JSON.stringify(sig1));
  await c.end();
  const r2 = new pg.Client({ ...CFG, database: 'postgres' }); await r2.connect(); await r2.query(`drop database if exists ${DBN} with (force)`); await r2.end();
  console.log(`\n${pass}/${pass + fail} πέρασαν`);
  if (fail) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
