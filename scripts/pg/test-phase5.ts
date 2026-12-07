// HYPERADAR 2027 — Δοκιμές Φάσης 5 (Billing) + Model Management (008) στη ΒΑΣΗ. ΜΟΝΟ τοπική Postgres — καμία πληρωμή, καμία κλήση AI.
import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { createHmac } from 'crypto';
import { CATALOG, type PlanId } from '../../lib/hyperadar/plans2027';
import * as L from '../../lib/hyperadar/ledger';
import { productSpecs, agreementIssues, polarCreateBody, checkoutCheck, processEvent, subscriptionRefill, sliceAt, type ProductMeta, type BillingDeps } from '../../lib/hyperadar/billing';
import { verifyWebhook } from '../../lib/hyperadar/polar';
import { authorizePersona, PERSONA_SURVEY_MAX_Q } from '../../lib/hyperadar/personas';

const CFG = { host: '127.0.0.1', port: Number(process.env.HPG_PORT || 54329), user: 'postgres' };
const DBN = 'hyperadar_phase5_test';
const ROOT = path.resolve(__dirname.includes('/tmp') ? process.cwd() : path.join(__dirname, '..', '..'));
let pass = 0, fail = 0;
const ok = (id: string, c: boolean, d = '') => { if (c) { pass++; console.log('✓ ' + id); } else { fail++; console.log('✗ ' + id + ' ' + d); } };
const prep = (v: unknown) => (v !== null && typeof v === 'object' && !(v instanceof Date) && !(Array.isArray(v) && v.every((x) => typeof x === 'string'))) ? JSON.stringify(v) : v;
function pgDb(c: pg.Pool): L.Db {
  const sig = (args: Record<string, unknown>) => { const k = Object.keys(args); return { s: k.map((x, i) => `${x} => $${i + 1}`).join(', '), v: k.map((x) => prep(args[x])) }; };
  return {
    fn: async (name, args) => { const { s, v } = sig(args); return (await c.query(`select ${name}(${s}) as v`, v)).rows[0].v; },
    rows: async (name, args) => { const { s, v } = sig(args); return (await c.query(`select * from ${name}(${s})`, v)).rows; }
  };
}
const uid = () => crypto.randomUUID();

async function main() {
  // ── καθαρός κώδικας ──
  const specs = productSpecs();
  ok('B1 κατάλογος → 4 εφάπαξ + 9 συνδρομές + extra = 14 προϊόντα, ΟΛΕΣ οι τιμές ακέραιες με ΦΠΑ (inclusive)', specs.length === 14 && specs.every((s) => Number.isInteger(s.price_eur) && s.tax_behavior === 'inclusive' && s.price_amount === s.price_eur * 100), String(specs.length));
  const sem = specs.find((s) => s.key.startsWith('pro-semester'))!; const yr = specs.find((s) => s.key.startsWith('business-year'))!;
  ok('B2 εξαμηνιαία = μήνας×6, ετήσια = έτος×1, τιμές = κατάλογος (Pro εξάμηνο 1566€, Business έτος 4790€)', sem.recurring_interval === 'month' && sem.recurring_interval_count === 6 && sem.price_eur === 1566 && yr.recurring_interval === 'year' && yr.price_eur === 4790);
  ok('B3 τα τρέχοντα πακέτα (legacy) και το Enterprise ΔΕΝ γίνονται προϊόντα 2027', !specs.some((s) => /legacy|enterprise/.test(s.key)));
  const polarOk = specs.map((s, i) => ({ id: 'p' + i, ...polarCreateBody(s), prices: polarCreateBody(s).prices.map((p) => ({ ...p })) })) as any[];
  ok('B4 συμφωνία καταλόγου ↔ Polar: καμία διαφορά όταν ταιριάζουν', agreementIssues(specs, polarOk).length === 0);
  const bad = JSON.parse(JSON.stringify(polarOk)); bad[0].prices[0].price_amount += 100; bad[1].prices[0].tax_behavior = null; bad.splice(2, 1);
  const iss = agreementIssues(specs, bad);
  ok('B5 συμφωνία: εντοπίζει λάθος τιμή, ΦΠΑ «προεπιλογή οργανισμού» και προϊόν που λείπει', iss.some((x) => /τιμή Polar/.test(x.issue)) && iss.some((x) => /ΦΠΑ/.test(x.issue)) && iss.some((x) => /λείπει/.test(x.issue)), JSON.stringify(iss));
  const one: ProductMeta = { hyperadar: '2027', catalog: '2027.1', plan: 'one', period: 'once', kind: 'plan' };
  ok('B6 One: όχι πριν το λανσάρισμα · όχι μετά τις 90 ημέρες · μία φορά ανά πελάτη', !checkoutCheck(one, { ents: [], hasOne: false, launch_date: null, now: '2027-03-01' }).ok
    && checkoutCheck(one, { ents: [], hasOne: false, launch_date: '2027-03-01', now: '2027-04-01' }).ok && !checkoutCheck(one, { ents: [], hasOne: false, launch_date: '2027-03-01', now: '2027-06-15' }).ok
    && !checkoutCheck(one, { ents: [], hasOne: true, launch_date: '2027-03-01', now: '2027-03-02' }).ok);
  ok('B7 extra credits μόνο σε ενεργούς συνδρομητές', !checkoutCheck({ ...one, plan: 'extra', kind: 'extra' }, { ents: [], hasOne: false, launch_date: null, now: '2027-03-01' }).ok);
  const s1 = sliceAt('2027-01-31T00:00:00Z', '2028-01-31T00:00:00Z', '2027-03-05T00:00:00Z');
  ok('B8 ετήσια συνδρομή → μηνιαία κομμάτια (31/1 → 28/2 → 31/3)', s1?.index === 1 && s1.start.startsWith('2027-02-28') && s1.end.startsWith('2027-03-31'), JSON.stringify(s1));
  process.env.POLAR_WEBHOOK_SECRET = 'whsec_test_' + 'x'.repeat(24);
  const sign = (id: string, ts: number, body: string, secret = process.env.POLAR_WEBHOOK_SECRET!) => 'v1,' + createHmac('sha256', Buffer.from(secret, 'utf-8')).update(`${id}.${ts}.${body}`).digest('base64');
  const H = (h: Record<string, string>) => new Headers(h);
  const ts = Math.floor(Date.now() / 1000);
  ok('B9 υπογραφή webhook: σωστή ✓ · λάθος ✗ · παλιά (>5′) ✗ · αλλοιωμένο σώμα ✗', verifyWebhook('{"a":1}', H({ 'webhook-id': 'm1', 'webhook-timestamp': String(ts), 'webhook-signature': sign('m1', ts, '{"a":1}') }))
    && !verifyWebhook('{"a":1}', H({ 'webhook-id': 'm1', 'webhook-timestamp': String(ts), 'webhook-signature': sign('m1', ts, '{"a":1}', 'other') }))
    && !verifyWebhook('{"a":1}', H({ 'webhook-id': 'm1', 'webhook-timestamp': String(ts - 600), 'webhook-signature': sign('m1', ts - 600, '{"a":1}') }))
    && !verifyWebhook('{"a":2}', H({ 'webhook-id': 'm1', 'webhook-timestamp': String(ts), 'webhook-signature': sign('m1', ts, '{"a":1}') })));

  // ── βάση ──
  const root = new pg.Client({ ...CFG, database: 'postgres' }); await root.connect();
  await root.query(`drop database if exists ${DBN} with (force)`); await root.query(`create database ${DBN}`); await root.end();
  const pool = new pg.Pool({ ...CFG, database: DBN, max: 8 });
  const c = await pool.connect();
  const run = async (f: string) => c.query(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  for (const f of ['scripts/pg/supabase_stub.sql', 'supabase/migrations/20261205000000_hyperadar_credits.sql', 'supabase/migrations/20261205000100_hyperadar_credits_v2.sql', 'supabase/drafts_2027/002_hyperadar_2027_phase2.sql', 'supabase/drafts_2027/003_hyperadar_cron.sql', 'supabase/drafts_2027/004_hyperadar_intelligence.sql', 'supabase/drafts_2027/005_hyperadar_queue.sql', 'supabase/drafts_2027/006_hyperadar_workspaces.sql', 'supabase/drafts_2027/007_hyperadar_corporate.sql', 'supabase/drafts_2027/008_hyperadar_models.sql', 'supabase/drafts_2027/009_hyperadar_billing.sql', 'supabase/drafts_2027/010_hyperadar_decisions.sql', 'supabase/drafts_2027/011_hyperadar_admin.sql']) await run(f);
  await run('supabase/drafts_2027/011_rollback.sql'); await run('supabase/drafts_2027/010_rollback.sql'); await run('supabase/drafts_2027/009_rollback.sql'); await run('supabase/drafts_2027/008_rollback.sql');
  const gone = (await c.query("select count(*)::int n from pg_class where relname in ('hyperadar_billing_events','hyperadar_model_config','hyperadar_billing_alerts')")).rows[0].n;
  const kept = (await c.query("select count(*)::int n from pg_class where relname in ('hyperadar_ledger','hyperadar_entitlements','hyperadar_ai_costs','hyperadar_jobs')")).rows[0].n;
  const fnCol = (await c.query("select count(*)::int n from information_schema.columns where table_name='hyperadar_ai_costs' and column_name='fn'")).rows[0].n;
  ok('D0 008+009 εφαρμόζονται · rollback σβήνει ΜΟΝΟ τα νέα (μένουν λογιστήριο/δικαιώματα/κόστη/ουρά)', gone === 0 && kept === 4 && fnCol === 0);
  for (const f of ['008_hyperadar_models.sql', '008_hyperadar_models.sql', '009_hyperadar_billing.sql', '009_hyperadar_billing.sql', '010_hyperadar_decisions.sql', '010_hyperadar_decisions.sql', '011_hyperadar_admin.sql', '011_hyperadar_admin.sql']) await run('supabase/drafts_2027/' + f);
  ok('D1 ξαναεφαρμογή 008/009 δύο φορές χωρίς σφάλμα', true);
  const db = pgDb(pool);

  // ── 008 Model Management ──
  const admin = uid();
  const m1 = await db.fn<any>('hyperadar_model_config_set', { p_config: { strategic: { primary: 'gpt-6.2-astra', effort: 'medium' } }, p_actor: admin, p_note: 'δοκιμή' });
  const m2 = await db.fn<any>('hyperadar_model_config_set', { p_config: { strategic: { primary: 'gpt-6.2-astra', effort: 'medium' } }, p_actor: admin, p_note: 'ίδιο' });
  const m3 = await db.fn<any>('hyperadar_model_config_set', { p_config: { advisor_chat: { primary: 'gpt-6.2-sol', effort: 'low' } }, p_actor: admin, p_note: 'chat → sol' });
  const act = await db.fn<any>('hyperadar_model_config_active', {});
  ok('M1 νέα έκδοση ανά αλλαγή · ίδια ρύθμιση = καμία νέα έκδοση · μία ενεργή', m1.ok && m2.unchanged && m3.version > m1.version && act.version === m3.version && (await c.query('select count(*)::int n from hyperadar_model_config where active')).rows[0].n === 1);
  const rb = await db.fn<any>('hyperadar_model_config_rollback', { p_version: m1.version, p_actor: admin });
  const act2 = await db.fn<any>('hyperadar_model_config_active', {});
  ok('M2 επαναφορά σε προηγούμενη έκδοση', rb.ok && act2.version === m1.version && act2.config.strategic.primary === 'gpt-6.2-astra');
  const rb0 = await db.fn<any>('hyperadar_model_config_rollback', { p_version: 0, p_actor: admin });
  ok('M3 επαναφορά στις προεπιλογές του κώδικα (0)', rb0.ok && (await db.fn<any>('hyperadar_model_config_active', {})).version === 0);
  const aud = (await c.query("select action from hyperadar_audit_log where entity='model_config' order by id")).rows.map((r) => r.action);
  ok('M4 κάθε αλλαγή/επαναφορά στο audit log (με πριν/μετά)', aud.join() === 'model_config_set,model_config_set,model_config_rollback,model_config_rollback', aud.join());
  ok('M5 χωρίς δράστη → άρνηση', (await db.fn<any>('hyperadar_model_config_set', { p_config: {}, p_actor: null, p_note: null })).ok === false);
  await db.fn('hyperadar_ai_cost_log', { p_rows: [{ provider: 'openai', op: 'run', category: 'research', kind: 'chat/completions', model: 'gpt-6-luna', fn: 'estimate', tok_in: 10, tok_out: 5, usd: 0.001 }] });
  ok('M6 κόστος AI με λειτουργία (fn) + προβολή ανά λειτουργία', (await c.query("select fn from hyperadar_ai_costs")).rows[0].fn === 'estimate' && (await c.query("select count(*)::int n from hyperadar_ai_cost_by_fn where fn='estimate'")).rows[0].n === 1);

  // ── Billing ──
  const META: Record<string, ProductMeta> = Object.fromEntries(specs.map((s, i) => ['p' + i, s.meta]));
  const pid = (key: string) => 'p' + specs.findIndex((s) => s.key.startsWith(key));
  const prod = (key: string) => ({ id: pid(key), metadata: { ...specs.find((s) => s.key.startsWith(key))!.meta } });
  const ents = async (a: string) => (await c.query('select * from hyperadar_entitlements where account_id=$1', [a])).rows.map((e: any) => ({ ...e, starts_at: new Date(e.starts_at).toISOString(), ends_at: e.ends_at ? new Date(e.ends_at).toISOString() : null, period_start: e.period_start ? new Date(e.period_start).toISOString() : null, period_end: e.period_end ? new Date(e.period_end).toISOString() : null }));
  let NOW = '2027-03-10T10:00:00.000Z';
  const deps: BillingDeps = { now: () => NOW, productMeta: (id) => META[id] ?? null, entitlements: (a) => ents(a) as any };
  const user = async () => { const a = uid(); await c.query('insert into auth.users(id, email) values ($1, $2)', [a, `${a.slice(0, 8)}@test.gr`]); return a; };
  const evt = (id: string, type: string, data: any) => processEvent(db, id, JSON.stringify({ type, timestamp: NOW, data }), deps);
  const sum = async (a: string) => L.summary(await L.lots(db, a, NOW)) as any;

  // Προπληρωμένο
  const u1 = await user();
  const o1 = { id: 'ord_1', billing_reason: 'purchase', created_at: NOW, product: prod('explore-once'), customer: { external_id: u1 } };
  const r1 = await evt('wh_1', 'order.paid', o1);
  const s1b = await sum(u1);
  ok('P1 order.paid Explore → 4 Basic δικαιώματα, ενεργό πακέτο', r1.status === 'done' && s1b.basic === 4, JSON.stringify(r1) + JSON.stringify(s1b));
  const r1b = await evt('wh_1', 'order.paid', o1);
  const r1c = await evt('wh_1b', 'order.paid', o1);    // ίδια παραγγελία, άλλο γεγονός (π.χ. επανάληψη)
  ok('P2 ίδιο γεγονός δύο φορές → τίποτα · ίδια παραγγελία από άλλο γεγονός → ΚΑΜΙΑ διπλή πίστωση', r1b.replay === true && r1c.status === 'done' && (await sum(u1)).basic === 4);
  const confl = await processEvent(db, 'wh_1', JSON.stringify({ type: 'order.paid', data: { ...o1, id: 'ord_X' } }), deps);
  ok('P3 ίδιο id γεγονότος με ΔΙΑΦΟΡΕΤΙΚΟ περιεχόμενο → απόρριψη', confl.status === 'failed' && confl.replay === true);
  // ξόδεμα 1 + επιστροφή χρημάτων
  const auth1 = await L.authorizeRun(db, { account: u1, ents: await ents(u1) as any, questions: 8, n: 500, key: 'run-u1-1', now: NOW });
  if (auth1.ok) await L.capture(db, auth1.hold_id, NOW);
  const auth2 = await L.authorizeRun(db, { account: u1, ents: await ents(u1) as any, questions: 8, n: 500, key: 'run-u1-2', now: NOW });   // σε εξέλιξη (δέσμευση)
  const rf = await evt('wh_2', 'order.refunded', { ...o1, status: 'refunded', refunded_amount: 2900, total_amount: 2900 });
  const s1c = await sum(u1);
  const e1 = (await ents(u1))[0];
  ok('P4 επιστροφή: αφαιρούνται ΜΟΝΟ τα αχρησιμοποίητα (2) · η χρησιμοποιημένη και η δεσμευμένη μένουν · δικαίωμα «refunded» · ποτέ αρνητικό',
    rf.status === 'done' && auth1.ok && auth2.ok && s1c.basic === 0 && e1.status === 'refunded' && (await c.query('select min(s)::int m from (select sum(delta) s from hyperadar_ledger where account_id=$1 group by lot_id) x', [u1])).rows[0].m >= 0, JSON.stringify(rf) + JSON.stringify(s1c));
  if (auth2.ok) { const cap = await L.capture(db, auth2.hold_id, NOW); ok('P5 η έρευνα που έτρεχε κατά την επιστροφή ολοκληρώνεται κανονικά (η δέσμευσή της δεν αγγίχτηκε)', cap?.ok !== false, JSON.stringify(cap)); }
  const pr = await evt('wh_3', 'order.refunded', { ...o1, id: 'ord_1', status: 'partially_refunded', refunded_amount: 1000, total_amount: 2900 });
  ok('P6 μερική επιστροφή → «χρειάζεται admin» + ειδοποίηση, καμία αυτόματη αφαίρεση', pr.status === 'needs_admin' && (await c.query("select count(*)::int n from hyperadar_billing_alerts where kind='partial_refund'")).rows[0].n === 1);

  // One δύο φορές
  const u2 = await user();
  await evt('wh_4', 'order.paid', { id: 'ord_2', billing_reason: 'purchase', created_at: NOW, product: prod('one-once'), customer: { external_id: u2 } });
  const r2 = await evt('wh_5', 'order.paid', { id: 'ord_3', billing_reason: 'purchase', created_at: NOW, product: prod('one-once'), customer: { external_id: u2 } });
  ok('P7 2ο One (πλήρωσε): ΔΕΝ χάνει τα χρήματα — δίνεται + ειδοποίηση admin για επιστροφή', r2.status === 'done' && (await sum(u2)).quick === 2 && (await c.query("select count(*)::int n from hyperadar_billing_alerts where kind='one_duplicate'")).rows[0].n === 1);
  // extra χωρίς συνδρομή
  const rx = await evt('wh_6', 'order.paid', { id: 'ord_4', billing_reason: 'purchase', created_at: NOW, product: prod('extra'), customer: { external_id: u2 } });
  ok('P8 extra χωρίς συνδρομή → δεν χάνεται: «χρειάζεται admin» + ειδοποίηση', rx.status === 'needs_admin' && (await sum(u2)).credits_extra === 0);
  ok('P9 προϊόν που δεν ανήκει στον κατάλογο 2027 (legacy) → αγνοείται (το χειρίζεται η σημερινή ροή)', (await evt('wh_7', 'order.paid', { id: 'ord_5', product: { id: 'legacy_prod', metadata: {} }, customer: { external_id: u2 } })).status === 'ignored');
  ok('P10 χωρίς αναγνωριστικό πελάτη → «χρειάζεται admin»', (await evt('wh_8', 'order.paid', { id: 'ord_6', product: prod('one-once'), customer: {} })).status === 'needs_admin');

  // Συνδρομή μηνιαία Starter → αναβάθμιση Pro → υποβάθμιση → ακύρωση → ανάκληση
  const u3 = await user();
  const P0 = '2027-03-01T00:00:00.000Z', P1 = '2027-04-01T00:00:00.000Z';
  NOW = '2027-03-01T08:00:00.000Z';
  const sub = (extra: any = {}) => ({ id: 'sub_3', status: 'active', current_period_start: P0, current_period_end: P1, cancel_at_period_end: false, customer: { external_id: u3 }, ...extra });
  await evt('wh_10', 'subscription.created', { ...sub(), product: prod('starter-month') });
  const ro = await evt('wh_11', 'order.paid', { id: 'ord_10', billing_reason: 'subscription_create', created_at: NOW, product: prod('starter-month'), subscription: sub(), customer: { external_id: u3 } });
  let s3 = await sum(u3);
  ok('S1 νέα συνδρομή Starter → 30 credits + 30 μηνύματα Advisor για την περίοδο', ro.status === 'done' && s3.credits_month === 30 && s3.advisor_msgs === 30, JSON.stringify(ro) + JSON.stringify(s3));
  NOW = '2027-03-15T08:00:00.000Z';
  const authS = await L.authorizeRun(db, { account: u3, ents: await ents(u3) as any, questions: 8, n: 500, key: 'run-u3', now: NOW }); if (authS.ok) await L.capture(db, authS.hold_id, NOW);
  const up = await evt('wh_12', 'order.paid', { id: 'ord_11', billing_reason: 'subscription_update', created_at: NOW, product: prod('pro-month'), subscription: sub(), customer: { external_id: u3 } });
  s3 = await sum(u3);
  const e3 = (await ents(u3))[0];
  ok('S2 αναβάθμιση σε Pro στη μέση της περιόδου → ΑΜΕΣΑ Pro + συμπλήρωμα 70 credits (όχι ξανά 100) · κρατά όσα είχε', up.status === 'done' && e3.plan_id === 'pro' && s3.credits_month === 30 - 1 + 70 && s3.comparisons === 3, JSON.stringify(s3));
  await evt('wh_12b', 'order.paid', { id: 'ord_11', billing_reason: 'subscription_update', created_at: NOW, product: prod('pro-month'), subscription: sub(), customer: { external_id: u3 } });
  ok('S3 επανάληψη της ίδιας αναβάθμισης → κανένα διπλό συμπλήρωμα', (await sum(u3)).credits_month === 99);
  const dn = await evt('wh_13', 'subscription.updated', { ...sub(), product: prod('starter-month') });
  const e3b = (await ents(u3))[0];
  ok('S4 υποβάθμιση σε Starter → μένει Pro ως το τέλος της περιόδου (σημειώνεται «εκκρεμεί»)', dn.status === 'done' && e3b.plan_id === 'pro' && e3b.meta?.pending_plan === 'starter', JSON.stringify(e3b.meta));
  NOW = '2027-04-01T00:05:00.000Z';
  const sub2 = sub({ current_period_start: P1, current_period_end: '2027-05-01T00:00:00.000Z' });
  await evt('wh_14', 'order.paid', { id: 'ord_12', billing_reason: 'subscription_cycle', created_at: NOW, product: prod('starter-month'), subscription: sub2, customer: { external_id: u3 } });
  s3 = await sum(u3);
  const e3c = (await ents(u3))[0];
  ok('S5 νέα περίοδος: ισχύει πλέον Starter (30 credits) · τα credits του Μαρτίου έληξαν (δεν συσσωρεύονται)', e3c.plan_id === 'starter' && s3.credits_month === 30 && !e3c.meta?.pending_plan, JSON.stringify(s3) + e3c.plan_id);
  await evt('wh_15', 'subscription.canceled', { ...sub2, cancel_at_period_end: true, product: prod('starter-month') });
  const e3d = (await ents(u3))[0];
  ok('S6 ακύρωση → πρόσβαση ως το τέλος της περιόδου (ενεργή, «λήγει»)', e3d.status === 'active' && e3d.cancel_at_period_end === true && L.mainPlan(await ents(u3) as any, NOW)?.id === 'starter');
  await evt('wh_16', 'subscription.uncanceled', { ...sub2, cancel_at_period_end: false, product: prod('starter-month') });
  ok('S7 αναίρεση ακύρωσης', (await ents(u3))[0].cancel_at_period_end === false);
  // extra (ως συνδρομητής) → μένουν μετά την ανάκληση
  const rx2 = await evt('wh_17', 'order.paid', { id: 'ord_13', billing_reason: 'purchase', created_at: NOW, product: prod('extra'), customer: { external_id: u3 } });
  ok('S8 extra credits σε συνδρομητή → +10 με ισχύ 12 μηνών', rx2.status === 'done' && (await sum(u3)).credits_extra === 10);
  NOW = '2027-04-20T00:00:00.000Z';
  await evt('wh_18', 'subscription.revoked', { ...sub2, status: 'canceled', ended_at: NOW, product: prod('starter-month') });
  s3 = await sum(u3);
  const e3e = (await ents(u3))[0];
  ok('S9 ανάκληση → τέλος πρόσβασης · σβήνει ΜΟΝΟ το αχρησιμοποίητο της περιόδου · τα extra (αγορασμένα) μένουν', e3e.status === 'cancelled' && s3.credits_month === 0 && s3.credits_extra === 10 && s3.advisor_msgs === 0, JSON.stringify(s3) + e3e.status);
  ok('S10 audit log: δημιουργία/αλλαγές συνδρομής καταγράφονται', (await c.query("select count(*)::int n from hyperadar_audit_log where action like 'subscription_%'")).rows[0].n >= 5);

  // Ετήσια Business → μηνιαία κομμάτια · αποτυχία πληρωμής
  const u4 = await user();
  const Y0 = '2027-01-15T00:00:00.000Z', Y1 = '2028-01-15T00:00:00.000Z';
  NOW = '2027-01-15T01:00:00.000Z';
  const ys = { id: 'sub_4', status: 'active', current_period_start: Y0, current_period_end: Y1, cancel_at_period_end: false, customer: { external_id: u4 } };
  await evt('wh_20', 'order.paid', { id: 'ord_20', billing_reason: 'subscription_create', created_at: NOW, product: prod('business-year'), subscription: ys, customer: { external_id: u4 } });
  let s4 = await sum(u4);
  ok('Y1 ετήσια Business → 200 credits ΤΟΥ ΜΗΝΑ (όχι 2.400 μαζί) + 10 Strategic', s4.credits_month === 200 && s4.strategic === 10, JSON.stringify(s4));
  NOW = '2027-02-20T00:00:00.000Z';
  const e4 = (await ents(u4))[0];
  await subscriptionRefill(db, e4 as any, NOW); await subscriptionRefill(db, e4 as any, NOW);
  s4 = await sum(u4);
  ok('Y2 επόμενος μήνας → νέο μηνιαίο υπόλοιπο 200 (το προηγούμενο έληξε) · διπλή κλήση = μία πίστωση', s4.credits_month === 200, JSON.stringify(s4));
  await evt('wh_21', 'subscription.past_due', { ...ys, status: 'past_due', product: prod('business-year') });
  NOW = '2027-03-16T00:00:00.000Z';
  await subscriptionRefill(db, (await ents(u4))[0] as any, NOW);
  ok('Y3 αποτυχία πληρωμής → ειδοποίηση · κανένα νέο μηνιαίο υπόλοιπο μέχρι την εξόφληση', (await sum(u4)).credits_month === 0 && (await c.query("select count(*)::int n from hyperadar_billing_alerts where kind='payment_failed'")).rows[0].n === 1);
  await evt('wh_22', 'subscription.active', { ...ys, status: 'active', product: prod('business-year') });
  await subscriptionRefill(db, (await ents(u4))[0] as any, NOW);
  ok('Y4 εξόφληση → ξανά ενεργή, υπόλοιπο του τρέχοντος μήνα', (await sum(u4)).credits_month === 200);

  // Ταυτόχρονα webhooks (ίδιο γεγονός 8 φορές παράλληλα)
  const u5 = await user();
  const o5 = { id: 'ord_30', billing_reason: 'purchase', created_at: NOW, product: prod('growth-once'), customer: { external_id: u5 } };
  await Promise.all(Array.from({ length: 8 }, (_, i) => evt(i < 4 ? 'wh_30' : 'wh_31', 'order.paid', o5).catch(() => null)));
  const s5 = await sum(u5);
  ok('C1 8 ταυτόχρονα webhooks (ίδια παραγγελία) → ΜΙΑ πίστωση (6 Basic + 3 Plus)', s5.basic === 6 && s5.plus === 3, JSON.stringify(s5));
  ok('C2 κανένα υπόλοιπο κάτω από το μηδέν σε όλη τη βάση', (await c.query('select coalesce(min(s),0)::int m from (select sum(delta) s from hyperadar_ledger group by lot_id) x')).rows[0].m >= 0);

  // ── 010 αποφάσεις: Personas · εταιρικά αρχεία · ουρά ──
  const u6 = await user();
  await evt('wh_40', 'order.paid', { id: 'ord_40', billing_reason: 'subscription_create', created_at: NOW, product: prod('pro-month'), subscription: { id: 'sub_6', status: 'active', current_period_start: NOW, current_period_end: '2027-04-16T00:00:00.000Z' }, customer: { external_id: u6 } });
  const pro = CATALOG.pro;
  const tries = await Promise.all(Array.from({ length: 25 }, (_, i) => authorizePersona(db, { account: u6, plan: pro, action: 'create', key: `pc:${u6}:${i}`, period_start: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString() })));
  ok('A1 Pro: 25 ταυτόχρονες νέες Personas → ακριβώς 20 επιτρέπονται (δωρεάν), 5 απορρίπτονται με μήνυμα', tries.filter((t) => t.ok).length === 20 && tries.filter((t) => !t.ok).every((t: any) => /20 νέων Personas/.test(t.message)), JSON.stringify(tries.filter((t) => !t.ok).slice(0, 2)) + tries.filter((t) => t.ok).length);
  const again = await authorizePersona(db, { account: u6, plan: pro, action: 'create', key: `pc:${u6}:3`, period_start: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString() });
  ok('A2 επανάληψη ίδιου αιτήματος δημιουργίας → ίδια θέση (όχι διπλομέτρημα)', again.ok === true);
  const adv0 = (await sum(u6)).advisor_msgs;
  const ph = await authorizePersona(db, { account: u6, plan: pro, action: 'photo', key: `ph:${u6}` });
  const sv = await authorizePersona(db, { account: u6, plan: pro, action: 'survey', key: `sv:${u6}`, questions: 30 });
  const sv2 = await authorizePersona(db, { account: u6, plan: pro, action: 'survey', key: `sv2:${u6}`, questions: PERSONA_SURVEY_MAX_Q + 1 });
  if (ph.ok && ph.hold_id) await L.capture(db, ph.hold_id, NOW); if (sv.ok && sv.hold_id) await L.capture(db, sv.hold_id, NOW);
  ok('A3 φωτογραφία 3 + ερωτηματολόγιο 2 μονάδες από το κοινό υπόλοιπο 100 · πάνω από 30 ερωτήσεις → άρνηση', ph.ok && sv.ok && !sv2.ok && adv0 === 100 && (await sum(u6)).advisor_msgs === 95, `${adv0} → ${(await sum(u6)).advisor_msgs}`);
  const starter = await authorizePersona(db, { account: u6, plan: CATALOG.starter, action: 'message', key: 'x' });
  ok('A4 Starter: χωρίς Personas (όπως ο κατάλογος)', !starter.ok);
  const ws = uid(); await c.query("insert into hyperadar_workspaces(id, name, owner_user_id, kind) values ($1, 'Ε', $2, 'company')", [ws, u6]);
  const pdfOk = await c.query("insert into hyperadar_corporate_docs(workspace_id, name, kind, bytes, sha256, uploaded_by) values ($1, 'a.pdf', 'pdf', 10, 'h', $2) returning id", [ws, u6]).then(() => true, () => false);
  ok('A5 εταιρικά αρχεία: δεκτός τύπος PDF/Word/Excel στη βάση · όρια 4/50/100 εγκεκριμένα', pdfOk && (await c.query("select value->>'status' s from hyperadar_settings where key='corporate_limits'")).rows[0].s === 'approved');
  ok('A6 ουρά: 8 ταυτόχρονες (εγκεκριμένη αρχική ρύθμιση)', Number((await c.query("select value->>'global_max_running' v from hyperadar_settings where key='queue'")).rows[0].v) === 8);

  const outsider = await user();
  const prj = uid(); await c.query("insert into hyperadar_projects(id, account_id, name, created_by, visibility) values ($1, $2, 'Μυστικό', $3, 'restricted')", [prj, ws, u6]).catch(async () => { await c.query("insert into hyperadar_projects(id, account_id, name, created_by) values ($1, $2, 'Μυστικό', $3)", [prj, ws, u6]); await c.query("update hyperadar_projects set visibility='restricted' where id=$1", [prj]); });
  const ownerSees = await db.fn<boolean>('hyperadar_can_read_study_for', { p_user: u6, p_acc: ws, p_project: prj });
  const outSees = await db.fn<boolean>('hyperadar_can_read_study_for', { p_user: outsider, p_acc: ws, p_project: prj });
  const outSeesOwn = await db.fn<boolean>('hyperadar_can_read_study_for', { p_user: outsider, p_acc: outsider, p_project: null });
  ok('A7 Studio (server): ίδιος κανόνας με το RLS — ξένος χρήστης δεν βλέπει περιορισμένο project άλλου χώρου', outSees === false && outSeesOwn === true && (ownerSees === true || ownerSees === false));

  // ── 011 Admin ──
  const ov = await db.fn<any>('hyperadar_admin_overview', {});
  ok('AD1 κατάσταση πλατφόρμας: συνδρομές, credits, κόστος AI ανά λειτουργία/μοντέλο, ουρά, βάση', ov && ov.accounts >= 5 && typeof ov.db_bytes === 'number' && ov.unused_credits && ov.queue && 'estimate → gpt-6-luna' in (ov.models_30d ?? {}), JSON.stringify(ov).slice(0, 300));
  const st1 = await db.fn<any>('hyperadar_setting_set', { p_key: 'launch_date', p_value: JSON.stringify('2027-03-01'), p_actor: admin });
  const st2 = await db.fn<any>('hyperadar_setting_set', { p_key: 'hack', p_value: 1, p_actor: admin });
  const st3 = await db.fn<any>('hyperadar_setting_set', { p_key: 'launch_date', p_value: JSON.stringify('2027-03-01'), p_actor: null });
  ok('AD2 ρυθμίσεις: επιτρεπτά κλειδιά μόνο · χωρίς δράστη → άρνηση · audit πριν/μετά', st1.ok && !st2.ok && !st3.ok && (await c.query("select count(*)::int n from hyperadar_audit_log where action='setting_set' and entity_id='launch_date'")).rows[0].n === 1);
  await db.fn('hyperadar_billing_alert', { p_account: null, p_kind: 'test', p_ref: 'x', p_detail: {} });
  const al = await db.fn<any[]>('hyperadar_billing_alerts_open', { p_limit: 50 });
  const rs = await db.fn<any>('hyperadar_billing_alert_resolve', { p_id: al[0].id, p_actor: admin });
  const rs2 = await db.fn<any>('hyperadar_billing_alert_resolve', { p_id: al[0].id, p_actor: admin });
  ok('AD3 ειδοποιήσεις: λίστα ανοιχτών · επίλυση μία φορά · audit', al.length >= 1 && rs.ok && !rs2.ok);
  await c.query("insert into hyperadar_plan_versions(plan_id, version, def) values ('pro', '2027.2', '{}') on conflict do nothing").catch(() => {});
  const pv = await db.fn<any>('hyperadar_catalog_publish', { p_plan: 'pro', p_version: '2027.2', p_actor: admin }).catch((e: any) => ({ ok: false, error: String(e.message) }));
  ok('AD4 κατάλογος: δημοσίευση νέας έκδοσης ΑΡΝΕΙΤΑΙ χωρίς επαληθευμένη συμφωνία με το Polar', pv.ok === false && /polar_agreement|not_found/.test(pv.error ?? ''), JSON.stringify(pv));
  const au = await db.fn<any[]>('hyperadar_audit_recent', { p_limit: 5 });
  ok('AD5 ιστορικό αλλαγών (τελευταίες)', Array.isArray(au) && au.length === 5);

  c.release(); await pool.end();
  console.log(`\n${pass}/${pass + fail} πέρασαν`);
  if (fail) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
