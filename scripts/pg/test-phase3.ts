// HYPERADAR 2027 — Δοκιμές Φάσης 3 στη ΒΑΣΗ (Intelligence + Credit Engine): αποθήκευση, κλείδωμα παραγωγής, όρια μηνυμάτων,
// χρεώσεις/αποδεσμεύσεις, αναλύσεις Strategic/συγκρίσεις, RLS. ΜΟΝΟ τοπική Postgres 17.6 — καμία κλήση AI (ψεύτικο μοντέλο), καμία live βάση.
import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { CATALOG, type PlanId } from '../../lib/hyperadar/plans2027';
import * as L from '../../lib/hyperadar/ledger';
import * as S from '../../lib/hyperadar/studio';
import { ensureInsights, ensureAdvisorReport, advisorMessage, runAnalysis, type Llm, type IntelCtx } from '../../lib/hyperadar/intelligence';
import { coffeeStudy } from '../fixtures/study';

const CFG = { host: '127.0.0.1', port: Number(process.env.HPG_PORT || 54329), user: 'postgres' };
const DBN = 'hyperadar_phase3_test';
const ROOT = path.resolve(__dirname.includes('/tmp') ? process.cwd() : path.join(__dirname, '..', '..'));
let pass = 0, fail = 0;
const ok = (id: string, c: boolean, d = '') => { if (c) { pass++; console.log('✓ ' + id); } else { fail++; console.log('✗ ' + id + ' ' + d); } };
const prep = (v: unknown) => (v !== null && typeof v === 'object' && !(v instanceof Date) && !(Array.isArray(v) && v.every((x) => typeof x === 'string'))) ? JSON.stringify(v) : v;
function pgDb(c: pg.Client | pg.Pool): L.Db {
  const sig = (args: Record<string, unknown>) => { const k = Object.keys(args); return { s: k.map((x, i) => `${x} => $${i + 1}`).join(', '), v: k.map((x) => prep(args[x])) }; };
  return {
    fn: async (name, args) => { const { s, v } = sig(args); return (await c.query(`select ${name}(${s}) as v`, v)).rows[0].v; },
    rows: async (name, args) => { const { s, v } = sig(args); return (await c.query(`select * from ${name}(${s})`, v)).rows; }
  };
}
const uid = () => crypto.randomUUID();
const T0 = '2027-03-01T10:00:00.000Z';
const at = (days: number, from = T0) => new Date(new Date(from).getTime() + days * 864e5).toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── ψεύτικο μοντέλο: διαβάζει τα πραγματικά τεκμήρια και γράφει έγκυρες προτάσεις ──
let llmCalls = 0;
const pickQ3 = (u: string) => { const fs: any[] = JSON.parse(u).facts; const f = fs.find((x) => /Q3 .*θετικές απαντήσεις/.test(x.t)); return { id: f.id, n: [...f.t.matchAll(/(\d+(?:,\d+)?)%/g)].pop()![1] }; };
const good: Llm = async (s, u, o) => {
  llmCalls++;
  if (o.op === 'strategic' || o.op === 'comparison') {
    const fs: any[] = JSON.parse(u).facts; const a = fs.find((x) => x.id.startsWith('S1.') && /Q3 .*θετικές/.test(x.t));
    const n = [...a.t.matchAll(/(\d+(?:,\d+)?)%/g)].pop()![1];
    return { executive: [{ t: `Στη S1.Q3 το ${n}% δείχνει ενδιαφέρον.`, r: [a.id] }], recommendations: [{ t: 'Πιλοτική δοκιμή (S1.Q3).', r: [a.id] }] };
  }
  const q = pickQ3(u);
  if (o.op === 'insights') return { answer: { t: `Ναι — στην Q3 το ${q.n}% δείχνει ενδιαφέρον.`, r: [q.id] }, findings: [{ t: `Στην Q3 το ${q.n}%.`, r: [q.id] }] };
  if (o.op === 'advisor_report') return { sections: { findings: [{ t: `Στην Q3 το ${q.n}%.`, r: [q.id] }], recommendations: [{ t: 'Πιλοτική δοκιμή (Q3).', r: [q.id] }] } };
  return { answer: [{ t: `Η Q3 δείχνει ${q.n}% ενδιαφέρον.`, r: [q.id] }], covered: true };
};
const slow: Llm = async (s, u, o) => { await sleep(150); return good(s, u, o); };
const dead: Llm = async () => { llmCalls++; return null; };
const liar: Llm = async () => { llmCalls++; return { answer: [{ t: 'Το 87% θα αγοράσει σίγουρα.', r: ['F1'] }], covered: true }; };

async function main() {
  const root = new pg.Client({ ...CFG, database: 'postgres' }); await root.connect();
  await root.query(`drop database if exists ${DBN} with (force)`); await root.query(`create database ${DBN}`); await root.end();
  const pool = new pg.Pool({ ...CFG, database: DBN, max: 8 });
  const c = await pool.connect();
  const run = async (f: string) => c.query(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  for (const f of ['scripts/pg/supabase_stub.sql', 'supabase/migrations/20261205000000_hyperadar_credits.sql', 'supabase/migrations/20261205000100_hyperadar_credits_v2.sql', 'supabase/drafts_2027/002_hyperadar_2027_phase2.sql', 'supabase/drafts_2027/003_hyperadar_cron.sql', 'supabase/drafts_2027/004_hyperadar_intelligence.sql']) await run(f);
  await run('supabase/drafts_2027/004_rollback.sql');
  const left = (await c.query("select count(*)::int n from pg_class where relname in ('hyperadar_analyses','hyperadar_intel_jobs')")).rows[0].n;
  const kept = (await c.query("select count(*)::int n from pg_class where relname in ('hyperadar_studies','hyperadar_ledger','hyperadar_holds','hyperadar_threads','hyperadar_messages')")).rows[0].n;
  ok('D0 004 εφαρμόζεται πάνω σε 002+003 · rollback σβήνει ΜΟΝΟ τα νέα της 004 (μένουν έρευνες/λογιστήριο/νήματα)', left === 0 && kept === 5);
  await run('supabase/drafts_2027/004_hyperadar_intelligence.sql'); await run('supabase/drafts_2027/004_hyperadar_intelligence.sql');
  ok('D1 ξαναεφαρμογή 004 δύο φορές χωρίς σφάλμα (idempotent)', true);
  const db = pgDb(pool);

  const ent = async (a: string) => (await c.query('select * from hyperadar_entitlements where account_id=$1', [a])).rows.map((e: any) => ({ ...e, starts_at: new Date(e.starts_at).toISOString(), ends_at: e.ends_at ? new Date(e.ends_at).toISOString() : null }));
  async function subscriber(planId: PlanId) {
    const a = uid(); const p = CATALOG[planId];
    const e = await db.fn<string>('hyperadar_entitle', { p_account: a, p_plan: planId, p_version: p.version, p_family: p.family, p_source: 'polar_subscription', p_source_ref: 'sub_' + a, p_starts: T0, p_ends: at(30), p_meta: {}, p_kind: 'user' });
    await L.grantPeriod(db, { account: a, plan: p, entitlement: e, period_start: T0, period_end: at(30) });
    return a;
  }
  async function prepaid(planId: PlanId) { const a = uid(); await L.grantPurchase(db, { account: a, plan: CATALOG[planId], at: T0, orderRef: `o-${planId}-${a}` }); return a; }
  async function study(a: string, planId: PlanId, questions: number, n: number, fixture = coffeeStudy()) {
    const r: any = await L.authorizeRun(db, { account: a, ents: await ent(a), questions, n, key: 'run-' + uid(), now: at(1) });
    if (!r.ok) throw new Error('run refused ' + JSON.stringify(r.check));
    const id = await S.startStudy(db, { account: a, user: a, plan: r.plan, research_type: r.check.type, hold_id: r.hold_id, brief: fixture.brief, goal: fixture.goal, sample: fixture.results.sample, questionnaire: [], engine_version: fixture.engine_version });
    await S.completeStudy(db, { study: id, plan: r.plan, results: fixture.results, qc: fixture.qc, now: at(1) });
    return { id, type: r.check.type as any };
  }
  const ctx = (a: string, planId: PlanId, llm: Llm = good): IntelCtx => ({ db, llm, account: a, user: a, plan: CATALOG[planId], now: at(2) });
  const bal = async (a: string) => L.summary(await L.lots(db, a, at(2)));
  const msgBal = async (a: string, s: string) => L.sumBucket(await L.lots(db, a, at(2)), 'advisor_study', s);

  // ═════════ Insights: αποθήκευση & κλείδωμα ═════════
  {
    const a = await subscriber('pro'); const s = await study(a, 'pro', 10, 500);
    llmCalls = 0;
    const r1 = await ensureInsights(ctx(a, 'pro'), s.id); const r2 = await ensureInsights(ctx(a, 'pro'), s.id);
    ok('N1 Insights: 1η προβολή = 1 κλήση AI και αποθήκευση · 2η προβολή = ΚΑΜΙΑ κλήση (από αποθήκευση)', r1.ok && !(r1 as any).cached && r2.ok && (r2 as any).cached && llmCalls === 1);
    const row = (await c.query('select insights from hyperadar_studies where id=$1', [s.id])).rows[0];
    const job = (await c.query("select status, qc from hyperadar_intel_jobs where study_id=$1 and slot='insights'", [s.id])).rows[0];
    ok('N2 αποθηκεύεται στο studies.insights (ορατό στον πελάτη) · ο εσωτερικός έλεγχος ΧΩΡΙΣΤΑ (intel_jobs.qc)', row.insights?.sections?.findings?.length === 1 && !JSON.stringify(row.insights).includes('dropped') && job.status === 'ready' && job.qc && 'dropped' in job.qc);
    const s2 = await study(a, 'pro', 10, 500); llmCalls = 0;
    const many = await Promise.all(Array.from({ length: 6 }, () => ensureInsights(ctx(a, 'pro', slow), s2.id)));
    ok('N3 6 ταυτόχρονα αιτήματα για την ίδια έρευνα → ΜΙΑ κλήση AI (οι άλλες «σε εξέλιξη»)', llmCalls === 1 && many.filter((x) => x.ok).length === 1 && many.filter((x: any) => x.error === 'in_progress').length === 5, `${llmCalls} ${JSON.stringify(many.map((x: any) => x.error ?? 'ok'))}`);
    const s3 = await study(a, 'pro', 10, 500); llmCalls = 0;
    for (let i = 0; i < 3; i++) await c.query("update hyperadar_intel_jobs set claimed_at = claimed_at - interval '1 hour' where study_id=$1", [s3.id]).then(() => ensureInsights(ctx(a, 'pro', dead), s3.id));
    const r4 = await ensureInsights(ctx(a, 'pro', dead), s3.id);
    ok('N4 3 αποτυχίες AI → σταματά η αυτόματη επανάληψη (καμία 4η κλήση — κανένας βρόχος κόστους)', llmCalls === 3 && !r4.ok, `${llmCalls} ${JSON.stringify(r4)}`);
    await db.fn('hyperadar_intel_reset', { p_slot: 'insights', p_study: s3.id }); llmCalls = 0;
    const r5 = await ensureInsights(ctx(a, 'pro'), s3.id);
    ok('N5 επαναφορά από admin → νέα προσπάθεια πετυχαίνει', r5.ok && llmCalls === 1);
    const b = await subscriber('pro');
    const r6 = await ensureInsights(ctx(b, 'pro'), s.id);
    ok('N6 έρευνα ΑΛΛΟΥ λογαριασμού → «δεν βρέθηκε» (καμία διαρροή)', !r6.ok && (r6 as any).error === 'not_found');
    const o1 = await prepaid('one'); const os1 = await study(o1, 'one', 5, 300);
    const oi = await ensureInsights(ctx(o1, 'one'), os1.id);
    ok('N8 One (Quick): Insights ΕΙΣΑΓΩΓΙΚΑ — βάσει του πακέτου της έρευνας', oi.ok && (oi as any).content.level === 'intro' && !(oi as any).content.sections.actions);
    const sid = await S.startStudy(db, { account: a, user: a, plan: CATALOG.pro, research_type: 'basic', hold_id: null, brief: 'x', sample: {}, questionnaire: [] }); llmCalls = 0;
    const r7 = await ensureInsights(ctx(a, 'pro'), sid);
    ok('N7 έρευνα που δεν ολοκληρώθηκε → καμία κλήση AI', !r7.ok && (r7 as any).error === 'not_completed' && llmCalls === 0);
  }

  // ═════════ Advisor: έκθεση + μηνύματα ανά πακέτο ═════════
  {
    const a = await prepaid('launch');
    const plus = await study(a, 'launch', 20, 1000);
    await L.grantStudyAdvisor(db, { account: a, plan: CATALOG.launch, study: plus.id, type: 'plus', expires_at: at(30) });
    const basic = await study(a, 'launch', 10, 500);
    llmCalls = 0;
    const rep = await ensureAdvisorReport(ctx(a, 'launch'), plus.id);
    const repB = await ensureAdvisorReport(ctx(a, 'launch'), basic.id);
    ok('M1 Launch: αρχική έκθεση ΜΟΝΟ στην Plus · στη Basic «δεν περιλαμβάνεται» χωρίς κλήση AI', rep.ok && !repB.ok && (repB as any).error === 'not_included' && llmCalls === 1);
    ok('M2 η αρχική έκθεση ΔΕΝ αφαιρεί μηνύματα (Launch: 3 ανά Plus)', (await msgBal(a, plus.id)) === 3);
    const authz = (study: string) => (key: string, type: any) => L.authorizeAdvisorMessage(db, { account: a, plan: CATALOG.launch, study, type, key, now: at(2) }) as any;
    const m: any[] = [];
    for (let i = 1; i <= 4; i++) m.push(await advisorMessage(ctx(a, 'launch'), { study: plus.id, message: `Ερώτηση ${i}`, client_id: `c${i}`, authorize: authz(plus.id) }));
    ok('M3 3 μηνύματα περνούν και χρεώνονται · το 4ο απορρίπτεται (όριο πακέτου)', m.slice(0, 3).every((x) => x.ok && x.charged) && !m[3].ok && m[3].error === 'no_messages' && (await msgBal(a, plus.id)) === 0, JSON.stringify(m.map((x) => x.error ?? x.charged)));
    const again = await advisorMessage(ctx(a, 'launch'), { study: plus.id, message: 'Ερώτηση 2', client_id: 'c2', authorize: authz(plus.id) });
    ok('M4 ίδιο μήνυμα ξανά (διπλό κλικ/retry) → ίδια απάντηση, ΚΑΜΙΑ νέα χρέωση', again.ok && (again as any).replay === true);
    const bm = await advisorMessage(ctx(a, 'launch'), { study: basic.id, message: 'x?', client_id: 'b1', authorize: authz(basic.id) });
    ok('M5 Basic της Launch → καμία συνομιλία (0 μηνύματα)', !bm.ok);
    const p = await subscriber('pro'); const ps = await study(p, 'pro', 10, 500);
    const pa = (key: string, type: any) => L.authorizeAdvisorMessage(db, { account: p, plan: CATALOG.pro, study: ps.id, type, key, now: at(2) }) as any;
    const before = (await bal(p)).advisor_msgs;
    await advisorMessage(ctx(p, 'pro'), { study: ps.id, message: 'Τι να κάνω;', client_id: 'p1', authorize: pa });
    const f1 = await advisorMessage(ctx(p, 'pro', dead), { study: ps.id, message: 'Και μετά;', client_id: 'p2', authorize: pa });
    const f2 = await advisorMessage(ctx(p, 'pro', liar), { study: ps.id, message: 'Θα αγοράσουν;', client_id: 'p3', authorize: pa });
    const after = (await bal(p)).advisor_msgs;
    ok('M6 Pro (100/μήνα κοινό με Personas): 1 επιτυχές = −1 · αποτυχία AI = 0 · ατεκμηρίωτη απάντηση = 0', before === 100 && after === 99 && !f1.ok && f2.ok && (f2 as any).charged === false, `${before}→${after}`);
    const heldLeft = (await c.query("select count(*)::int n from hyperadar_holds where account_id=$1 and status='held'", [p])).rows[0].n;
    ok('M7 καμία δέσμευση δεν μένει «κρεμασμένη» μετά από αποτυχίες', heldLeft === 0);
    const th = (await c.query("select t.id, (select count(*)::int from hyperadar_messages m where m.thread_id=t.id and role='user') u, (select count(*)::int from hyperadar_messages m where m.thread_id=t.id and role='assistant') a from hyperadar_threads t where study_id=$1", [ps.id])).rows;
    ok('M8 ένα νήμα ανά έρευνα · αποθηκεύονται ερώτηση+απάντηση (και η ατεκμηρίωτη ως ειλικρινές «δεν μπορώ»)', th.length === 1 && th[0].u === 2 && th[0].a === 2, JSON.stringify(th));
    const e = await prepaid('explore'); const es = await study(e, 'explore', 10, 500);
    const em = await advisorMessage(ctx(e, 'explore'), { study: es.id, message: 'x?', client_id: 'e1', authorize: async () => ({ ok: false, message: 'no' }) });
    const er = await ensureAdvisorReport(ctx(e, 'explore'), es.id);
    ok('M9 Explore/One: καμία έκθεση, καμία συνομιλία', !em.ok && (em as any).error === 'not_included' && !er.ok);
    // ταυτόχρονα 3 μηνύματα με 1 διαθέσιμο → μόνο 1 περνά (κλείδωμα λογαριασμού)
    const g = await prepaid('launch'); const gs = await study(g, 'launch', 20, 1000);
    await db.fn('hyperadar_grant', { p_account: g, p_bucket: 'advisor_study', p_amount: 1, p_expires: at(30), p_key: 'one-msg-' + gs.id, p_entitlement: null, p_scope_study: gs.id, p_note: 't', p_kind: 'user', p_actor: null });
    const ga = (key: string, type: any) => L.authorizeAdvisorMessage(db, { account: g, plan: CATALOG.launch, study: gs.id, type, key, now: at(2) }) as any;
    const par = await Promise.all([1, 2, 3].map((i) => advisorMessage(ctx(g, 'launch', slow), { study: gs.id, message: 'q' + i, client_id: 'x' + i, authorize: ga })));
    ok('M10 3 ταυτόχρονα μηνύματα με 1 διαθέσιμο → ακριβώς 1 περνά, ποτέ αρνητικό υπόλοιπο', par.filter((x) => x.ok).length === 1 && (await msgBal(g, gs.id)) === 0, JSON.stringify(par.map((x: any) => x.error ?? 'ok')));
  }

  // ═════════ Strategic Intelligence / συγκρίσεις ═════════
  {
    const b = await subscriber('business');
    const ss = [] as string[]; for (let i = 0; i < 3; i++) ss.push((await study(b, 'business', 10, 500)).id);
    const s0 = (await bal(b)).strategic;
    const r1 = await runAnalysis(ctx(b, 'business'), { mode: 'strategic', studies: ss, client_id: 'an1', title: 'Σύνθεση' });
    const r2 = await runAnalysis(ctx(b, 'business'), { mode: 'strategic', studies: ss, client_id: 'an1' });
    ok('G1 Business: στρατηγική ανάλυση −1 από τις 10 του μήνα · ίδιο αίτημα ξανά = καμία νέα χρέωση', s0 === 10 && r1.ok && r2.ok && (r2 as any).replay && (await bal(b)).strategic === 9, `${s0} → ${(await bal(b)).strategic}`);
    const f = await runAnalysis(ctx(b, 'business', dead), { mode: 'strategic', studies: ss, client_id: 'an2' });
    const st = (await c.query("select status from hyperadar_analyses where idem_key like '%an2'")).rows[0]?.status;
    ok('G2 αποτυχία AI → ανάλυση «αποτυχία», μονάδα ΕΠΙΣΤΡΕΦΕΙ', !f.ok && st === 'failed' && (await bal(b)).strategic === 9);
    const eleven = Array.from({ length: 11 }, () => uid());
    const r3 = await runAnalysis(ctx(b, 'business'), { mode: 'strategic', studies: eleven, client_id: 'an3' });
    ok('G3 >10 έρευνες ανά ανάλυση → απορρίπτεται πριν από οτιδήποτε', !r3.ok && (r3 as any).error === 'too_many_studies');
    const other = await subscriber('business'); const os = (await study(other, 'business', 10, 500)).id; llmCalls = 0;
    const r4 = await runAnalysis(ctx(b, 'business'), { mode: 'strategic', studies: [ss[0], os], client_id: 'an4' });
    ok('G4 έρευνα άλλου λογαριασμού → απορρίπτεται, καμία κλήση AI, καμία χρέωση', !r4.ok && llmCalls === 0 && (await bal(b)).strategic === 9);
    await db.fn('hyperadar_adjust', { p_account: b, p_bucket: 'strategic', p_delta: -9, p_key: 'drain-st-' + b, p_actor: uid(), p_note: 'test', p_expires: null, p_now: at(2) });
    const r5 = await runAnalysis(ctx(b, 'business'), { mode: 'strategic', studies: ss, client_id: 'an5' });
    ok('G5 εξαντλημένο μηνιαίο όριο → «τελείωσαν», καμία παραγωγή (όχι απεριόριστες εκθέσεις)', !r5.ok && /τελείωσαν/.test((r5 as any).message));
    const p = await subscriber('pro'); const ps = [(await study(p, 'pro', 10, 500)).id, (await study(p, 'pro', 10, 500)).id];
    const r6 = await runAnalysis(ctx(p, 'pro'), { mode: 'strategic', studies: ps, client_id: 'p-st' });
    const r7 = await runAnalysis(ctx(p, 'pro'), { mode: 'comparison', studies: ps, client_id: 'p-cmp' });
    const r8 = await runAnalysis(ctx(p, 'pro'), { mode: 'comparison', studies: ps, corporate: [{ name: 'x', text: 'y' }], client_id: 'p-cmp2' });
    ok('G6 Pro: Strategic «μόνο Business/Enterprise» · σύγκριση ναι (−1 από 3) · εταιρικά δεδομένα όχι', !r6.ok && r7.ok && (await bal(p)).comparisons === 2 && !r8.ok && (r8 as any).error === 'corporate_not_included');
    // κολλημένη ανάλυση (διακοπή server): μετά από 30' → αποτυχία + επιστροφή · αν ολοκληρωθεί αργότερα → καμία χρέωση
    const st2 = await db.fn<any>('hyperadar_analysis_start', { p_account: p, p_user: p, p_kind: 'comparison', p_studies: ps, p_title: null, p_key: 'stuck-1', p_input: {}, p_now: at(2) });
    const n = await db.fn<number>('hyperadar_analyses_fail_stale', { p_after: '30 minutes', p_now: new Date(new Date(at(2)).getTime() + 31 * 60000).toISOString() });
    const late = await db.fn<any>('hyperadar_analysis_complete', { p_id: st2.id, p_output: { x: 1 }, p_qc: null, p_now: at(3) });
    ok('G7 κολλημένη ανάλυση → αποτυχία + επιστροφή μονάδας· καθυστερημένη ολοκλήρωση ΔΕΝ χρεώνει', n === 1 && late.ok && late.charged === false && (await bal(p)).comparisons === 2);
  }

  // ═════════ Ασφάλεια (RLS / δικαιώματα στήλης) ═════════
  {
    const a = await subscriber('business'); const s = await study(a, 'business', 10, 500);
    const s2 = await study(a, 'business', 10, 500);
    await ensureAdvisorReport(ctx(a, 'business'), s.id);
    await advisorMessage(ctx(a, 'business'), { study: s.id, message: 'Γιατί;', client_id: 'r1', authorize: (key, type) => L.authorizeAdvisorMessage(db, { account: a, plan: CATALOG.business, study: s.id, type, key, now: at(2) }) as any });
    await runAnalysis(ctx(a, 'business'), { mode: 'strategic', studies: [s.id, s2.id], client_id: 'sec' });
    const asUser = async (u: string | null, sql: string) => {
      const k = await pool.connect();
      try { await k.query('begin'); await k.query(`set local role ${u ? 'authenticated' : 'anon'}`); if (u) await k.query(`select set_config('request.jwt.claim.sub', $1, true)`, [u]); const r = await k.query(sql); return { ok: true, rows: r.rows }; }
      catch (e: any) { return { ok: false, err: String(e.message) }; } finally { await k.query('rollback').catch(() => null); k.release(); }
    };
    const own = await asUser(a, 'select role, payload from hyperadar_messages');
    const ownQc = await asUser(a, 'select qc from hyperadar_messages');
    const anOut = await asUser(a, 'select output from hyperadar_analyses');
    const anQc = await asUser(a, 'select qc, hold_id from hyperadar_analyses');
    const jobs = await asUser(a, 'select * from hyperadar_intel_jobs');
    const stranger = await asUser(uid(), 'select count(*)::int n from hyperadar_analyses');
    const anon = await asUser(null, 'select count(*) from hyperadar_messages');
    const fnCall = await asUser(a, `select hyperadar_intel_store('insights', '${s.id}', '{}'::jsonb, null, now())`);
    ok('X1 ο πελάτης βλέπει τις απαντήσεις/αναλύσεις ΤΟΥ · ΟΧΙ εσωτερικό έλεγχο (qc), δέσμευση, εργασίες παραγωγής',
      own.ok && own.rows!.length >= 3 && !ownQc.ok && anOut.ok && anOut.rows!.length === 1 && !anQc.ok && !jobs.ok, JSON.stringify({ own: own.rows?.length, ownQc: ownQc.ok, anQc: anQc.ok, jobs: jobs.ok }));
    ok('X2 άλλος χρήστης: 0 αναλύσεις · ανώνυμος: τίποτα · ο browser ΔΕΝ μπορεί να καλέσει συναρτήσεις αποθήκευσης/χρέωσης', stranger.ok && stranger.rows![0].n === 0 && !anon.ok && !fnCall.ok);
    const neg = (await c.query('select count(*)::int n from (select lot_id, sum(delta) s from hyperadar_ledger where lot_id is not null group by lot_id having sum(delta) < 0) x')).rows[0].n;
    const hung = (await c.query("select count(*)::int n from hyperadar_holds where status='held' and purpose in ('advisor_msg','strategic','comparison')")).rows[0].n;
    ok('X3 σε όλο το τεστ: καμία παρτίδα αρνητική · καμία δέσμευση Advisor/ανάλυσης ξεχασμένη', neg === 0 && hung === 0, `neg=${neg} hung=${hung}`);
  }

  c.release(); await pool.end();
  console.log(`\n${pass}/${pass + fail} πέρασαν`);
  if (fail) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
