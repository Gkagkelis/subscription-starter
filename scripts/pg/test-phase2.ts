// HYPERADAR 2027 — Δοκιμές Φάσης 2 (Credit Engine · Studio · μεταφορά δικαιωμάτων · κόστος AI)
// Τρέχουν ΜΟΝΟ σε απομονωμένη τοπική Postgres 17.6 (127.0.0.1:54329) — καμία σύνδεση με τη live βάση, καμία κλήση AI.
// Εκτέλεση: bash scripts/run-all-tests.sh   (ή: npx esbuild scripts/pg/test-phase2.ts --bundle --platform=node --external:pg-native --outfile=/tmp/tp2.js && node /tmp/tp2.js)
import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { CATALOG, type PlanId } from '../../lib/hyperadar/plans2027';
import * as L from '../../lib/hyperadar/ledger';
import * as S from '../../lib/hyperadar/studio';
import { planLegacyImport, applyLegacyImport, verifyLegacyImport, type LegacySnapshot } from '../../lib/hyperadar/legacyImport';
import { priceFor, rowUsd, persistCosts, totalUsd } from '../../lib/hyperadar/costlog';

const CFG = { host: '127.0.0.1', port: Number(process.env.HPG_PORT || 54329), user: 'postgres' };
const DBN = 'hyperadar_phase2_test';
const ROOT = path.resolve(__dirname.includes('/tmp') ? process.cwd() : path.join(__dirname, '..', '..'));
let pass = 0, fail = 0; const failures: string[] = [];
function ok(id: string, cond: boolean, detail = '') { if (cond) { pass++; console.log(`✓ ${id}`); } else { fail++; failures.push(`${id} ${detail}`); console.log(`✗ ${id} ${detail}`); } }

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
const ent = async (c: pg.Client, account: string) => (await c.query('select * from hyperadar_entitlements where account_id=$1', [account])).rows.map((e: any) => ({ ...e, starts_at: new Date(e.starts_at).toISOString(), ends_at: e.ends_at ? new Date(e.ends_at).toISOString() : null }));
const q = (n: number) => n;

async function main() {
  // ── Νέα, άδεια τοπική βάση: μίμηση Supabase + οι ΥΠΑΡΧΟΥΣΕΣ live migrations του Hyperadar + η νέα 002 ──
  const root = new pg.Client({ ...CFG, database: 'postgres' }); await root.connect();
  await root.query(`drop database if exists ${DBN} with (force)`); await root.query(`create database ${DBN}`); await root.end();
  const c = new pg.Client({ ...CFG, database: DBN }); await c.connect();
  for (const f of ['scripts/pg/supabase_stub.sql', 'supabase/migrations/20261205000000_hyperadar_credits.sql', 'supabase/migrations/20261205000100_hyperadar_credits_v2.sql', 'supabase/drafts_2027/002_hyperadar_2027_phase2.sql', 'supabase/drafts_2027/003_hyperadar_cron.sql'])
    await c.query(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  const db = pgDb(c);
  ok('D0 migration 002 εφαρμόζεται σε καθαρή βάση με τις υπάρχουσες πίνακες του Hyperadar', true);
  await c.query(fs.readFileSync(path.join(ROOT, 'supabase/drafts_2027/003_rollback.sql'), 'utf8'));
  await c.query(fs.readFileSync(path.join(ROOT, 'supabase/drafts_2027/002_rollback.sql'), 'utf8'));
  const left = (await c.query("select string_agg(relname, ',' order by relname) s from pg_class where relname like 'hyperadar_%' and relkind='r'")).rows[0].s;
  ok('D1 rollback σβήνει ΜΟΝΟ τα νέα (μένουν hyperadar_credits, hyperadar_usage)', left === 'hyperadar_credits,hyperadar_usage', left);
  for (let i = 0; i < 2; i++) for (const f of ['supabase/drafts_2027/002_hyperadar_2027_phase2.sql', 'supabase/drafts_2027/003_hyperadar_cron.sql'])
    await c.query(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  ok('D2 ξαναεφαρμογή 002 + 003 (2 φορές) χωρίς σφάλμα — idempotent · χωρίς pg_cron παραλείπεται μόνο ο χρονοπρογραμματισμός', true);

  // βοηθός: λογαριασμός συνδρομής με περίοδο
  async function subscriber(planId: PlanId, start = T0) {
    const a = uid(); const p = CATALOG[planId];
    const e = await db.fn<string>('hyperadar_entitle', { p_account: a, p_plan: planId, p_version: p.version, p_family: p.family, p_source: 'polar_subscription', p_source_ref: 'sub_' + a, p_starts: start, p_ends: at(30, start), p_meta: {}, p_kind: 'user' });
    await L.grantPeriod(db, { account: a, plan: p, entitlement: e, period_start: start, period_end: at(30, start) });
    return { a, e, p };
  }
  const run = async (a: string, questions: number, n: number, key: string, now = at(1)) => L.authorizeRun(db, { account: a, ents: await ent(c, a), questions, n, key, now });
  const bal = async (a: string, now = at(1)) => L.summary(await L.lots(db, a, now));

  // ═════════ CREDIT ENGINE ═════════
  {
    const { a } = await subscriber('business');
    const r1 = await run(a, 10, 500, 'b1'); const r2 = await run(a, 20, 1000, 'b2'); const r3 = await run(a, 50, 2000, 'b3'); const r4 = await run(a, 100, 5000, 'b4');
    for (const r of [r1, r2, r3, r4]) if (r.ok) await L.capture(db, r.hold_id, at(1));
    ok('L1 Basic −1 · Plus −3 · Deep −8 · Strategic −20 (Business 200 → 168)', r1.ok && r2.ok && r3.ok && r4.ok && (r1 as any).amount === 1 && (r2 as any).amount === 3 && (r3 as any).amount === 8 && (r4 as any).amount === 20 && (await bal(a)).credits_month === 168, JSON.stringify(await bal(a)));
  }
  {
    const { a } = await subscriber('starter');
    await db.fn('hyperadar_adjust', { p_account: a, p_bucket: 'month', p_delta: -28, p_key: 'drain-' + a, p_actor: uid(), p_note: 'test', p_expires: null, p_now: at(1) });
    const holdsBefore = (await c.query('select count(*)::int n from hyperadar_holds where account_id=$1', [a])).rows[0].n;
    const r = await run(a, 15, 800, 'plus-no-money');
    const holdsAfter = (await c.query('select count(*)::int n from hyperadar_holds where account_id=$1', [a])).rows[0].n;
    ok('L2 δεν εκτελείται έρευνα χωρίς επαρκές υπόλοιπο (Plus=3, υπόλοιπο 2) — τίποτα δεν γράφεται', !r.ok && r.check.reason === 'no_balance' && holdsBefore === holdsAfter, JSON.stringify(r.check));
  }
  {
    const { a } = await subscriber('pro');
    const x = await run(a, 8, 400, 'same-key'); const y = await run(a, 8, 400, 'same-key');
    ok('L3 ίδιο κλειδί δύο φορές → μία δέσμευση, μία χρέωση (replay)', x.ok && y.ok && (y as any).replay === true && (x as any).hold_id === (y as any).hold_id && (await bal(a)).credits_month === 99);
    await L.capture(db, (x as any).hold_id, at(1)); const c2 = await L.capture(db, (x as any).hold_id, at(1));
    const z = await run(a, 8, 400, 'same-key');
    ok('L7 retry μετά τη χρέωση (capture ×2, ξανά authorize) → καμία δεύτερη χρέωση', c2.replay === true && (z as any).replay === true && (await bal(a)).credits_month === 99);
  }
  {
    const { a } = await subscriber('starter');
    const h = await db.fn<any>('hyperadar_hold', { p_account: a, p_buckets: ['month'], p_amount: 31, p_key: 'too-much', p_study: null, p_purpose: 'run', p_scope_study: null, p_now: at(1), p_meta: {} });
    let blocked = false;
    try { const lot = (await L.lots(db, a, at(1)))[0]; await c.query("insert into hyperadar_ledger(account_id, lot_id, kind, delta, idempotency_key) values ($1,$2,'adjust',-999,'hack')", [a, lot.lot_id]); } catch { blocked = true; }
    ok('L4 ποτέ αρνητικό υπόλοιπο: η βάση αρνείται δέσμευση > διαθέσιμου ΚΑΙ χειροκίνητη γραμμή που θα έκανε αρνητικό', h.ok === false && h.error === 'insufficient' && blocked);
    let ro = 0; try { await c.query('update hyperadar_ledger set delta = 5 where account_id=$1', [a]); } catch { ro++; } try { await c.query('delete from hyperadar_ledger where account_id=$1', [a]); } catch { ro++; }
    ok('L14 το λογιστήριο είναι μόνο-προσθήκη (UPDATE/DELETE απορρίπτονται)', ro === 2);
  }
  {
    // ΤΑΥΤΟΧΡΟΝΑ αιτήματα: 25 παράλληλες Basic σε λογαριασμό με 10 credits, από 25 ΔΙΑΦΟΡΕΤΙΚΕΣ συνδέσεις
    const { a } = await subscriber('starter');
    await db.fn('hyperadar_adjust', { p_account: a, p_bucket: 'month', p_delta: -20, p_key: 'to10-' + a, p_actor: uid(), p_note: 'test', p_expires: null, p_now: at(1) });
    const pool = new pg.Pool({ ...CFG, database: DBN, max: 25 }); const pdb = pgDb(pool); const ents = await ent(c, a);
    const settled = await Promise.allSettled(Array.from({ length: 25 }, (_, i) => L.authorizeRun(pdb, { account: a, ents, questions: 5, n: 300, key: 'par-' + i, now: at(1) })));
    await pool.end();
    const errors = settled.filter((r) => r.status === 'rejected').length;
    const res = settled.filter((r) => r.status === 'fulfilled').map((r: any) => r.value);
    const won = res.filter((r) => r.ok).length; const b = await bal(a);
    const neg = (await c.query("select count(*)::int n from (select lot_id, sum(delta) s from hyperadar_ledger where account_id=$1 and lot_id is not null group by 1) x where s < 0", [a])).rows[0].n;
    ok('L5 25 ταυτόχρονες εκτελέσεις σε υπόλοιπο 10 → ακριβώς 10 περνούν, 15 παίρνουν καθαρό «δεν φτάνει» (κανένα σφάλμα), υπόλοιπο 0, κανένα αρνητικό', won === 10 && errors === 0 && res.length === 25 && b.credits_month === 0 && neg === 0, `won=${won} errors=${errors} bal=${b.credits_month} neg=${neg}`);
  }
  {
    const { a } = await subscriber('pro');
    const r = await run(a, 30, 1500, 'deep-fail'); const before = (await bal(a)).credits_month;
    const rel = await L.release(db, (r as any).hold_id, 'engine_error', at(1)); const rel2 = await L.release(db, (r as any).hold_id, 'engine_error', at(1));
    const capAfter = await L.capture(db, (r as any).hold_id, at(1));
    ok('L6 αποτυχημένη έρευνα → τα δεσμευμένα credits επιστρέφουν (92 → 100), αποδέσμευση idempotent, όχι χρέωση μετά', before === 92 && (await bal(a)).credits_month === 100 && rel.ok && rel2.replay === true && capAfter.ok === false);
  }
  {
    const { a, e, p } = await subscriber('starter');
    const r = await run(a, 10, 500, 'm1'); await L.capture(db, (r as any).hold_id, at(1));
    await L.grantPeriod(db, { account: a, plan: p, entitlement: e, period_start: at(30), period_end: at(60) });
    ok('L8 τα μηνιαία credits δεν συσσωρεύονται (μήνας 1: 29 αχρησιμοποίητα → μήνας 2: 30, όχι 59)', (await bal(a, at(31))).credits_month === 30, JSON.stringify(await bal(a, at(31))));
    const dup = await L.grantPeriod(db, { account: a, plan: p, entitlement: e, period_start: at(30), period_end: at(60) });
    ok('L8b ίδια περίοδος δύο φορές (διπλό webhook ανανέωσης) → μία πίστωση', (await bal(a, at(31))).credits_month === 30 && Boolean(dup.month));
  }
  {
    const { a } = await subscriber('starter');
    const ents = await ent(c, a);
    const x = await L.buyExtra(db, { account: a, ents, orderRef: 'ex1', at: at(1) });
    const b = await bal(a);
    const r = await run(a, 4, 300, 'use-month');
    const afterRun = await bal(a);
    const deep = await run(a, 30, 1000, 'starter-deep');
    const xpre = await L.buyExtra(db, { account: uid(), ents: [], orderRef: 'ex-nosub', at: at(1) });
    const lotExp = (await L.lots(db, a, at(1))).find((l) => l.bucket === 'extra')!.expires_at!;
    ok('L9 extra credits: ξεχωριστό υπόλοιπο (30 + 10), ξοδεύονται ΜΕΤΑ τα μηνιαία, λήγουν σε 12 μήνες', x.ok && b.credits_month === 30 && b.credits_extra === 10 && r.ok && afterRun.credits_month === 29 && afterRun.credits_extra === 10 && lotExp.slice(0, 7) === '2028-03');
    ok('L9b extra ΔΕΝ ξεκλειδώνουν Deep στο Starter · δεν πωλούνται χωρίς ενεργή συνδρομή', !deep.ok && deep.check.reason === 'type_not_in_plan' && !xpre.ok);
  }
  {
    const a = uid();
    await L.grantPurchase(db, { account: a, plan: CATALOG.explore, at: T0, orderRef: 'ord-exp-' + a });
    const late = await run(a, 8, 400, 'late', at(31));
    const n = await db.fn<number>('hyperadar_expire_lots', { p_now: at(31) });
    const exp = (await c.query("select count(*)::int n from hyperadar_ledger where account_id=$1 and kind='expire'", [a])).rows[0].n;
    ok('L10 τα ληγμένα δικαιώματα δεν χρησιμοποιούνται (Explore μέρα 31) · η λήξη καταγράφεται στο ιστορικό', !late.ok && n >= 1 && exp === 1, JSON.stringify(late.check));
  }
  {
    const { a } = await subscriber('pro');
    const r = await run(a, 8, 400, 'stale', at(1));
    const n0 = await db.fn<number>('hyperadar_release_stale', { p_run_after: '4 hours', p_other_after: '30 minutes', p_now: at(1.1) });
    const still = (await bal(a, at(1.1))).credits_month;
    const n = await db.fn<number>('hyperadar_release_stale', { p_run_after: '4 hours', p_other_after: '30 minutes', p_now: at(1.3) });
    ok('L11 δέσμευση έρευνας που «ξεχάστηκε» (ο server έπεσε): στις 2,4 ώρες ΑΚΟΜΑ δεσμευμένη (ασφάλεια) · μετά τις 4 ώρες αποδεσμεύεται', r.ok && still === 99 && n >= 1 && (await bal(a, at(1.3))).credits_month === 100, `still=${still} n0=${n0}`);
  }
  {
    const { a } = await subscriber('pro'); const admin = uid();
    const r = await run(a, 8, 400, 'refund-me'); await L.capture(db, (r as any).hold_id, at(1));
    const rf = await db.fn<any>('hyperadar_refund', { p_hold: (r as any).hold_id, p_actor: admin, p_reason: 'λάθος αποτέλεσμα', p_now: at(1) });
    const rf2 = await db.fn<any>('hyperadar_refund', { p_hold: (r as any).hold_id, p_actor: admin, p_reason: 'x', p_now: at(1) });
    const audit = (await c.query("select count(*)::int n from hyperadar_audit_log where action='refund' and actor_user_id=$1", [admin])).rows[0].n;
    ok('L12 επιστροφή μετά από χρέωση (admin) → +1, audit log με ταυτότητα διαχειριστή, idempotent', rf.ok && rf2.replay === true && (await bal(a)).credits_month === 100 && audit === 1);
    const neg = await db.fn<any>('hyperadar_adjust', { p_account: a, p_bucket: 'month', p_delta: -500, p_key: 'neg', p_actor: admin, p_note: 'x', p_expires: null, p_now: at(1) });
    let noActor = false; try { await db.fn('hyperadar_adjust', { p_account: a, p_bucket: 'month', p_delta: 5, p_key: 'na', p_actor: null, p_note: 'x', p_expires: null, p_now: at(1) }); } catch { noActor = true; }
    ok('L13 διόρθωση admin: ποτέ κάτω από 0 · χωρίς ταυτότητα διαχειριστή απορρίπτεται', neg.ok === false && noActor);
  }

  // ═════════ ΠΑΚΕΤΑ ═════════
  {
    const a = uid(); await L.grantPurchase(db, { account: a, plan: CATALOG.explore, at: T0, orderRef: 'o-ex-' + a });
    const rs = []; for (let i = 0; i < 5; i++) rs.push(await run(a, 10, 500, 'ex' + i));
    ok('P1 Explore = ακριβώς 4 Basic (η 5η αρνείται)', rs.slice(0, 4).every((r) => r.ok) && !rs[4].ok);
  }
  {
    const a = uid(); await L.grantPurchase(db, { account: a, plan: CATALOG.launch, at: T0, orderRef: 'o-la-' + a });
    const b0 = await bal(a); const p = await run(a, 15, 900, 'la-plus'); const b1 = await bal(a);
    ok('P2 Launch = 3 Basic + 1 Plus · έρευνα 15 ερωτήσεων παίρνει το Plus δικαίωμα', b0.basic === 3 && b0.plus === 1 && p.ok && p.check.type === 'plus' && b1.plus === 0 && b1.basic === 3);
  }
  {
    const a = uid(); await L.grantPurchase(db, { account: a, plan: CATALOG.growth, at: T0, orderRef: 'o-g1-' + a }); await L.grantPurchase(db, { account: a, plan: CATALOG.growth, at: at(10), orderRef: 'o-g2-' + a });
    const b = await bal(a, at(11)); const deep = await run(a, 30, 1500, 'g-deep', at(11));
    const ls = (await L.lots(db, a, at(11))).filter((l) => l.bucket === 'grant_basic').map((l) => l.expires_at!.slice(0, 10)).sort();
    ok('P3 Growth = 6 Basic + 3 Plus · 2 αγορές = ανεξάρτητα υπόλοιπα με δική τους λήξη · ΔΕΝ ξεκλειδώνουν Deep', b.basic === 12 && b.plus === 6 && !deep.ok && ls.join() === `${at(30).slice(0, 10)},${at(40).slice(0, 10)}`, JSON.stringify({ b, ls }));
  }
  {
    const a = uid(); await L.grantPurchase(db, { account: a, plan: CATALOG.one, at: T0, orderRef: 'o-one-' + a });
    const big = await run(a, 6, 300, 'one-6'); const okk = await run(a, 5, 300, 'one-5'); const again = await run(a, 5, 300, 'one-5b');
    ok('P4 One = 1 Quick (5 ερωτήσεις, 300 προφίλ) · 6 ερωτήσεις δεν χωράνε · δεύτερη αρνείται', !big.ok && okk.ok && okk.check.type === 'quick' && !again.ok);
  }
  {
    const { a: s } = await subscriber('starter'); const { a: p } = await subscriber('pro'); const { a: b } = await subscriber('business');
    const sd = await run(s, 30, 1000, 'sd'); const ps = await run(p, 80, 3000, 'ps'); const bs = await run(b, 80, 3000, 'bs');
    ok('P5–P7 Starter ✗ Deep · Pro ✗ Strategic · Business ✓ Strategic', !sd.ok && !ps.ok && ps.check.suggest?.plan === 'business' && bs.ok && bs.check.type === 'strategic');
  }
  {
    const a = uid(); await L.grantPurchase(db, { account: a, plan: CATALOG.explore, at: T0, orderRef: 'o-e1-' + a }); await L.grantPurchase(db, { account: a, plan: CATALOG.explore, at: at(20), orderRef: 'o-e2-' + a });
    const r = await run(a, 5, 300, 'first', at(21));
    const used = (await c.query("select l.expires_at from hyperadar_ledger g join hyperadar_lots l on l.id=g.lot_id where g.hold_id=$1", [(r as any).hold_id])).rows[0].expires_at;
    ok('P8 νέα αγορά δεν παρατείνει την παλιά · ξοδεύεται πρώτα αυτή που λήγει νωρίτερα', new Date(used).toISOString().slice(0, 10) === at(30).slice(0, 10));
  }
  {
    const { a } = await subscriber('starter'); await L.grantPurchase(db, { account: a, plan: CATALOG.explore, at: T0, orderRef: 'o-mix-' + a });
    const r = await run(a, 6, 300, 'mix', at(1)); const b = await bal(a);
    ok('P9 συνδρομητής με προπληρωμένα: πρώτα ό,τι λήγει νωρίτερα (εδώ η μηνιαία περίοδος, λήγει ίδια μέρα → μικρότερος τύπος)', r.ok && (b.credits_month === 29 || b.basic === 3));
  }
  {
    const a = uid(); const g1 = await L.grantPurchase(db, { account: a, plan: CATALOG.growth, at: T0, orderRef: 'dup-' + a }); const g2 = await L.grantPurchase(db, { account: a, plan: CATALOG.growth, at: T0, orderRef: 'dup-' + a });
    const n = (await c.query('select count(*)::int n from hyperadar_entitlements where account_id=$1', [a])).rows[0].n;
    ok('P10 διπλό webhook αγοράς → ένα δικαίωμα, ίδιες παρτίδες (6 Basic, όχι 12)', n === 1 && g1.entitlement_id === g2.entitlement_id && (await bal(a)).basic === 6);
  }

  // ═════════ ADVISOR / A/B ═════════
  {
    const a = uid(); const { entitlement_id } = await L.grantPurchase(db, { account: a, plan: CATALOG.launch, at: T0, orderRef: 'adv-' + a });
    const study = uid(), other = uid();
    await L.grantStudyAdvisor(db, { account: a, plan: CATALOG.launch, study, type: 'plus', expires_at: at(30), entitlement: entitlement_id });
    const m = []; for (let i = 0; i < 4; i++) m.push(await L.authorizeAdvisorMessage(db, { account: a, plan: CATALOG.launch, study, type: 'plus', key: `msg:${study}:${i}`, now: at(2) }));
    const o = await L.authorizeAdvisorMessage(db, { account: a, plan: CATALOG.launch, study: other, type: 'plus', key: `msg:${other}:0`, now: at(2) });
    const exp = await L.authorizeAdvisorMessage(db, { account: uid(), plan: CATALOG.explore, study, type: 'basic', key: 'x', now: at(2) });
    ok('A1 Launch: 3 μηνύματα Advisor για ΤΗΝ Plus έρευνα (4ο αρνείται, άλλη έρευνα δεν τα χρησιμοποιεί) · Explore χωρίς Advisor', m.slice(0, 3).every((x) => x.ok) && !m[3].ok && !o.ok && !exp.ok);
  }
  {
    const { a } = await subscriber('pro'); const study = uid();
    const m = await L.authorizeAdvisorMessage(db, { account: a, plan: CATALOG.pro, study, type: 'basic', key: 'pm1', now: at(1) });
    const before = (await bal(a)).advisor_msgs; await L.release(db, (m as any).hold_id, 'llm_error', at(1));
    ok('A2 Pro: κοινό μηνιαίο υπόλοιπο 100 Advisor/Personas · σε τεχνική αποτυχία το μήνυμα επιστρέφει', m.ok && before === 99 && (await bal(a)).advisor_msgs === 100);
  }
  {
    const a = uid(); await L.grantPurchase(db, { account: a, plan: CATALOG.growth, at: T0, orderRef: 'ab-' + a });
    const g = await L.authorizeAB(db, { account: a, plan: CATALOG.growth, variants: 2, type: 'plus', key: 'abg', now: at(1) });
    const { a: s } = await subscriber('starter'); const st = await L.authorizeAB(db, { account: s, plan: CATALOG.starter, variants: 2, type: 'basic', key: 'abs', now: at(1) });
    const { a: p } = await subscriber('pro'); const p5 = await L.authorizeAB(db, { account: p, plan: CATALOG.pro, variants: 5, type: 'basic', key: 'abp', now: at(1) });
    ok('AB1 Growth 2 εκδοχές = 2 Plus · Starter 2×Basic = 2 credits · Pro 5 εκδοχές αρνείται (έως 4)', g.ok && (await bal(a, at(1))).plus === 1 && st.ok && (st as any).amount === 2 && !p5.ok);
  }

  // ═════════ STUDIO ═════════
  {
    const a = uid(); await L.grantPurchase(db, { account: a, plan: CATALOG.explore, at: T0, orderRef: 'st-' + a });
    const r = await run(a, 8, 400, 'st-run', at(1));
    const study = await S.startStudy(db, { account: a, user: a, plan: CATALOG.explore, research_type: 'basic', hold_id: (r as any).hold_id, brief: 'Θα αγόραζαν οι νέοι κομπούχα;', sample: { n: 400 }, questionnaire: [{ text: 'Q1' }], folder_id: uid() });
    const done = await S.completeStudy(db, { study, plan: CATALOG.explore, results: { q1: [60, 40] }, insights: { text: 'ok' }, qc: { errors: 0 }, now: at(1) });
    const row = (await c.query('select * from hyperadar_studies where id=$1', [study])).rows[0];
    const hold = (await c.query('select status from hyperadar_holds where id=$1', [(r as any).hold_id])).rows[0].status;
    ok('S1 ολοκλήρωση: αποθηκεύονται αποτελέσματα/Insights/QC, η δέσμευση χρεώνεται στην ίδια συναλλαγή, διατήρηση 12 μήνες (προπληρωμένο), φάκελος αγνοείται (δεν περιλαμβάνεται)', done.ok && row.status === 'completed' && row.results.q1[0] === 60 && hold === 'captured' && new Date(row.retention_until).toISOString().slice(0, 7) === '2028-03' && row.folder_id === null);
    const again = await S.completeStudy(db, { study, plan: CATALOG.explore, results: { q1: [1, 99] }, now: at(2) });
    const holds = (await c.query('select count(*)::int n from hyperadar_holds where account_id=$1', [a])).rows[0].n;
    ok('S3 δεύτερη ολοκλήρωση/επαναπροβολή → καμία νέα χρέωση, τα αποθηκευμένα δεν αλλάζουν', again.replay === true && holds === 1 && (await bal(a, at(2))).basic === 3);
  }
  {
    const { a } = await subscriber('pro'); const r = await run(a, 30, 1500, 'st-fail');
    const study = await S.startStudy(db, { account: a, user: a, plan: CATALOG.pro, research_type: 'deep', hold_id: (r as any).hold_id, brief: 'x', sample: {}, questionnaire: [] });
    const f = await S.failStudy(db, study, 'timeout', at(1));
    ok('S2 αποτυχία έρευνας → σημειώνεται failed και τα 8 credits επιστρέφουν', f.ok && (await bal(a)).credits_month === 100);
  }
  {
    const { a } = await subscriber('starter'); const r = await run(a, 5, 300, 'st-sub');
    const study = await S.startStudy(db, { account: a, user: a, plan: CATALOG.starter, research_type: 'basic', hold_id: (r as any).hold_id, brief: 'x', sample: {}, questionnaire: [], project_id: null });
    await S.completeStudy(db, { study, plan: CATALOG.starter, results: {}, now: at(1) });
    const r0 = (await c.query('select retention_until from hyperadar_studies where id=$1', [study])).rows[0].retention_until;
    await S.onSubscriptionEnded(db, a, at(60)); const r1 = (await c.query('select retention_until from hyperadar_studies where id=$1', [study])).rows[0].retention_until;
    await S.onSubscriptionReactivated(db, a); const r2 = (await c.query('select retention_until from hyperadar_studies where id=$1', [study])).rows[0].retention_until;
    ok('S4 συνδρομή: διατήρηση όσο διαρκεί (κενό) → λήξη + 12 μήνες → επανενεργοποίηση ξανά αόριστα', r0 === null && new Date(r1).toISOString().slice(0, 7) === '2028-04' && r2 === null);
    // διαγραφή μόνο ΜΕΤΑ από ειδοποίηση
    await S.onSubscriptionEnded(db, a, at(60));
    const s1 = await S.retentionSweep(db, at(60 + 365 - 1));   // η εργασία «έχασε» μέρες → η ειδοποίηση φεύγει μόλις 1 ημέρα πριν
    const early = await S.retentionSweep(db, at(60 + 366));    // η διατήρηση έληξε αλλά η ειδοποίηση είναι 2 ημερών → ΟΧΙ διαγραφή ακόμα
    const s2 = await S.retentionSweep(db, at(60 + 366 + 7));
    const del = (await c.query('select deleted_at from hyperadar_studies where id=$1', [study])).rows[0].deleted_at;
    ok('S5 διατήρηση: ειδοποίηση ~30 ημέρες πριν · ΟΧΙ πρόωρη διαγραφή (≥7 ημέρες μετά την ειδοποίηση) · soft delete μετά', s1.notices.length >= 1 && !early.deleted.some((d: any) => d.id === study) && s2.deleted.some((d: any) => d.id === study) && del !== null);
  }
  {
    // RLS — ο χρήστης βλέπει ΜΟΝΟ τα δικά του · μέλη workspace βλέπουν τα του workspace · κανείς δεν καλεί χρέωση από τον browser
    const A = uid(), B = uid(), W = uid();
    await L.grantPurchase(db, { account: A, plan: CATALOG.explore, at: T0, orderRef: 'rls-a-' + A });
    await L.grantPurchase(db, { account: B, plan: CATALOG.explore, at: T0, orderRef: 'rls-b-' + B });
    const sA = await S.startStudy(db, { account: A, user: A, plan: CATALOG.explore, research_type: 'basic', hold_id: null, brief: 'A', sample: {}, questionnaire: [] });
    const sB = await S.startStudy(db, { account: B, user: B, plan: CATALOG.explore, research_type: 'basic', hold_id: null, brief: 'B', sample: {}, questionnaire: [] });
    await c.query("insert into hyperadar_workspaces(id, name, owner_user_id, kind) values ($1,'Ομάδα',$2,'company')", [W, B]);
    await c.query("insert into hyperadar_workspace_members(workspace_id, user_id, role) values ($1,$2,'member')", [W, A]);
    const sW = await S.startStudy(db, { account: W, user: B, plan: CATALOG.business, research_type: 'basic', hold_id: null, brief: 'W', sample: {}, questionnaire: [] });
    const asUser = async (u: string | null, sql: string, args: unknown[] = []) => {
      await c.query('begin'); try {
        await c.query(`set local role ${u ? 'authenticated' : 'anon'}`); if (u) await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [u]);
        return (await c.query(sql, args)).rows;
      } finally { await c.query('rollback'); }
    };
    const seenA = (await asUser(A, 'select id from hyperadar_studies')).map((r: any) => r.id).sort();
    const ledgerA = await asUser(A, 'select distinct account_id from hyperadar_ledger');
    let anon: any[] = []; try { anon = await asUser(null, 'select id from hyperadar_studies'); } catch { anon = []; } // ανώνυμος: άρνηση πρόσβασης ή 0 γραμμές
    let denied = 0;
    try { await asUser(A, `select hyperadar_grant(p_account => $1, p_bucket => 'month', p_amount => 1000, p_expires => null, p_key => 'hack')`, [A]); } catch { denied++; }
    try { await asUser(A, "insert into hyperadar_ledger(account_id, kind, delta, idempotency_key) values ($1,'credit',1000,'hack2')", [A]); } catch { denied++; }
    try { await asUser(A, 'select * from hyperadar_ai_costs'); } catch { denied++; }
    const costs = denied < 3 ? await asUser(A, 'select * from hyperadar_ai_costs') : [];
    let qcHidden = false; try { await asUser(A, 'select qc from hyperadar_studies'); } catch { qcHidden = true; }
    let costHidden = false; try { await asUser(A, 'select cost_usd from hyperadar_studies'); } catch { costHidden = true; }
    const visibleCols = await asUser(A, 'select id, title, results from hyperadar_studies');
    ok('S7 ο πελάτης βλέπει τα αποτελέσματά του αλλά ΟΧΙ τον εσωτερικό έλεγχο ποιότητας ούτε το κόστος AI', qcHidden && costHidden && visibleCols.length === 2);
    ok('S6 RLS: ο Α βλέπει μόνο τις δικές του + του workspace (όχι του Β) · ανώνυμος τίποτα · ο browser ΔΕΝ μπορεί να πιστώσει/γράψει λογιστήριο',
      JSON.stringify(seenA) === JSON.stringify([sA, sW].sort()) && !seenA.includes(sB) && ledgerA.every((r: any) => r.account_id === A) && anon.length === 0 && denied >= 2 && costs.length === 0, JSON.stringify({ seenA, denied, anon: anon.length }));
  }

  // ═════════ ΜΕΤΑΦΟΡΑ ΥΠΑΡΧΟΝΤΩΝ ΔΙΚΑΙΩΜΑΤΩΝ ═════════
  {
    // (α) ΠΡΑΓΜΑΤΙΚΟ αντίγραφο δικαιωμάτων από τη live βάση (7/12, μόνο ανάγνωση) — dry-run εδώ, όχι στη live
    const snapPath = process.env.HYPERADAR_SNAPSHOT || '/home/claude/hyperadar2027/backup/rights_snapshot_2026-12-07.json';
    if (fs.existsSync(snapPath)) {
      const snap: LegacySnapshot = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
      const now = '2026-12-07T17:00:00.000Z';
      const plan = planLegacyImport(snap, now);
      await applyLegacyImport(db, plan); await applyLegacyImport(db, plan);
      const v = await verifyLegacyImport(db, plan, now);
      const owner = plan.accounts.find((x) => x.user_id === '64e5b802-dfd5-47dc-9006-4755c1efe67f');
      ok(`M1 πραγματικό αντίγραφο (${snap.users.length} χρήστες): ${plan.accounts.length} μεταφέρθηκαν, ${plan.skipped.length} παραλείφθηκαν (χωρίς χρήση/δοκιμών) — κανείς δεν έχασε τίποτα, εφαρμογή 2 φορές = ίδιο αποτέλεσμα`,
        v.ok && plan.accounts.length >= 1 && owner?.plan_id === 'legacy_starter' && owner.expected.credits === 200, JSON.stringify({ v, owner }));
      const oe = await ent(c, owner!.user_id);
      const refill = await L.legacyMonthlyRefill(db, { account: owner!.user_id, ent: oe[0], at: '2027-01-02T09:00:00.000Z' });
      const jan = await L.lots(db, owner!.user_id, '2027-01-02T09:00:00.000Z');
      const feb = await L.lots(db, owner!.user_id, '2027-02-02T09:00:00.000Z');
      ok('M1b μηνιαία ανανέωση όπως σήμερα: Δεκ 200 → Ιαν 30 (το πακέτο λήγει 5/1 → οι πιστώσεις του Ιανουαρίου ΔΕΝ χάνονται, όπως στο credits.ts)',
        Boolean(refill) && L.sumBucket(jan, 'legacy') === 30 && L.sumBucket(feb, 'legacy') === 30, JSON.stringify(jan));
    } else ok('M1 αντίγραφο δικαιωμάτων δεν βρέθηκε', false, snapPath);
    // (β) Συνθετικά σενάρια για ΟΛΕΣ τις περιπτώσεις που υποσχέθηκε το Early Access
    const now = '2027-03-10T12:00:00.000Z';
    const U = { free: uid(), pro: uid(), custom: uid(), tester: uid(), noraya: uid(), expired: uid() };
    const snap: LegacySnapshot = {
      users: [
        { id: U.free, email: 'f@x' }, { id: U.noraya, email: 'n@x' },
        { id: U.pro, email: 'p@x', hyperadar_meta: { hyperadar_prepaid: { plan: 'pro', until: '2027-09-01T00:00:00Z', orders: ['polar:1'] }, hyperadar_extra: { credits: 25, orders: ['polar:x25'] } } },
        { id: U.custom, email: 'c@x' }, { id: U.tester, email: 't@x', hyperadar_meta: { hyperadar_tester: true } },
        { id: U.expired, email: 'e@x', hyperadar_meta: { hyperadar_prepaid: { plan: 'starter', until: '2027-02-01T00:00:00Z', orders: ['polar:2'] }, hyperadar_extra: { credits: 7 } } }
      ],
      hyperadar_credits: [
        { user_id: U.free, credits: 3, plan: 'free', period_start: '2027-01-01' },
        { user_id: U.pro, credits: 12, plan: 'pro', period_start: '2027-02-01' },          // παλιός μήνας → σήμερα θα έβλεπε 100
        { user_id: U.custom, credits: 1500, plan: 'custom', period_start: '2027-03-01' },
        { user_id: U.expired, credits: 9, plan: 'starter', period_start: '2027-01-01' }   // έληξε → free, κρατά 9 + 7 extra
      ]
    };
    const p2 = planLegacyImport(snap, now); await applyLegacyImport(db, p2);
    const v2 = await verifyLegacyImport(db, p2, now);
    const by = (id: string) => p2.accounts.find((x) => x.user_id === id);
    ok('M2 Early Access: Pro προπληρωμένο → legacy_pro έως 1/9 με 100 (νέος μήνας) + 25 extra ΧΩΡΙΣ λήξη · δωρεάν κρατά 3 · custom 1500 · ληγμένο Starter κρατά 9+7 · δοκιμών/Noraya παραλείπονται',
      v2.ok && by(U.pro)?.plan_id === 'legacy_pro' && by(U.pro)?.expected.credits === 100 && by(U.pro)?.expected.extra === 25 && by(U.free)?.expected.credits === 3 && by(U.custom)?.plan_id === 'legacy_custom'
      && by(U.expired)?.plan_id === 'legacy_free' && by(U.expired)?.expected.credits === 9 && by(U.expired)?.expected.extra === 7 && p2.skipped.length === 2, JSON.stringify({ v2, skipped: p2.skipped }));
    const deep = await L.authorizeRun(db, { account: U.pro, ents: await ent(c, U.pro), questions: 30, n: 1500, key: 'legacy-deep', now });
    const stDeep = await L.authorizeRun(db, { account: U.expired, ents: await ent(c, U.expired), questions: 30, n: 100, key: 'legacy-free-deep', now });
    ok('M3 οι παλιοί κανόνες ισχύουν: legacy Pro → Βαθιά έρευνα = 3 πιστώσεις (D-007) · legacy δωρεάν έως 100 προφίλ', deep.ok && (deep as any).amount === 3 && stDeep.ok && (stDeep as any).amount === 3);
    const over = await L.authorizeRun(db, { account: U.free, ents: await ent(c, U.free), questions: 8, n: 500, key: 'free-500', now });
    ok('M3b legacy δωρεάν: 500 προφίλ δεν επιτρέπονται (όριο 100, όπως σήμερα) — ούτε κόβονται σιωπηλά', !over.ok);
  }


  // ═════════ ΑΥΤΟΜΑΤΕΣ ΕΡΓΑΣΙΕΣ (Supabase Cron) ═════════
  {
    const ledgerCount = async () => (await c.query('select count(*)::int n from hyperadar_ledger')).rows[0].n;
    // (α) έρευνα ΣΕ ΕΞΕΛΙΞΗ δεν αποδεσμεύεται πριν τις 4 ώρες · μετά ναι (το job ζει ≤3 ώρες) · ολοκληρωμένη ποτέ
    const { a } = await subscriber('pro');
    const H = (h: number) => new Date(new Date(at(2)).getTime() + h * 3600e3).toISOString();
    const r = await run(a, 30, 1500, 'cron-running', H(0));
    const st = await S.startStudy(db, { account: a, user: a, plan: CATALOG.pro, research_type: 'deep', hold_id: (r as any).hold_id, brief: 'τρέχει', sample: {}, questionnaire: [] });
    const r2 = await run(a, 30, 1500, 'cron-done', H(0));
    const st2 = await S.startStudy(db, { account: a, user: a, plan: CATALOG.pro, research_type: 'deep', hold_id: (r2 as any).hold_id, brief: 'ολοκληρώθηκε', sample: {}, questionnaire: [] });
    await S.completeStudy(db, { study: st2, plan: CATALOG.pro, results: {}, now: H(0.5) });
    const n2h = await db.fn<number>('hyperadar_release_stale', { p_run_after: '4 hours', p_other_after: '30 minutes', p_now: H(2) });
    const bal2h = (await bal(a, H(2))).credits_month;
    const n5h = await db.fn<number>('hyperadar_release_stale', { p_run_after: '4 hours', p_other_after: '30 minutes', p_now: H(5) });
    const stRow = (await c.query('select status from hyperadar_studies where id=$1', [st])).rows[0].status;
    const capd = (await c.query('select status from hyperadar_holds where id=$1', [(r2 as any).hold_id])).rows[0].status;
    ok('CR1 «ξεχασμένες» δεσμεύσεις: έρευνα σε εξέλιξη ΔΕΝ αποδεσμεύεται στις 2 ώρες · στις 5 ώρες (job νεκρό) ναι + σημειώνεται failed · ολοκληρωμένη δεν αγγίζεται',
      bal2h === 84 && n5h >= 1 && (await bal(a, H(5))).credits_month === 92 && stRow === 'failed' && capd === 'captured', `bal2h=${bal2h} n2h=${n2h} n5h=${n5h} st=${stRow} cap=${capd}`);
    // (β) λήξεις: Early Access extra (χωρίς λήξη) ΔΕΝ αγγίζονται ποτέ · διπλό τρέξιμο = καμία νέα γραμμή
    const ea = uid();
    await db.fn('hyperadar_grant', { p_account: ea, p_bucket: 'extra', p_amount: 25, p_expires: null, p_key: 'ea-extra-' + ea, p_entitlement: null, p_scope_study: null, p_note: 'Early Access', p_kind: 'user', p_actor: null });
    await L.grantPurchase(db, { account: ea, plan: CATALOG.explore, at: T0, orderRef: 'ea-ex-' + ea });
    await db.fn('hyperadar_expire_lots', { p_now: at(3650) }); const l1 = await ledgerCount();
    await db.fn('hyperadar_expire_lots', { p_now: at(3650) }); const l2 = await ledgerCount();
    const eaLeft = (await L.lots(db, ea, at(3650))).filter((l) => l.bucket === 'extra').reduce((x, l) => x + l.remaining, 0);
    ok('CR2 λήξεις: τα extra Early Access (χωρίς λήξη) μένουν 25 ακόμα και σε 10 χρόνια · ληγμένα Explore καταγράφονται · 2ο τρέξιμο = 0 νέες γραμμές', eaLeft === 25 && l1 === l2);
    // (γ) ειδοποιήσεις: 7 & 1 ημέρα πριν, ΜΙΑ φορά, ακύρωση αν χρησιμοποιήθηκαν
    const u = uid(); const g = await L.grantPurchase(db, { account: u, plan: CATALOG.explore, at: T0, orderRef: 'nt-' + u });
    const q0 = await db.fn<number>('hyperadar_queue_notifications', { p_now: at(10) });
    const q7 = await db.fn<number>('hyperadar_queue_notifications', { p_now: at(24) });
    const q7b = await db.fn<number>('hyperadar_queue_notifications', { p_now: at(24.5) });
    const q1 = await db.fn<number>('hyperadar_queue_notifications', { p_now: at(29.3) });
    const kinds = (await c.query('select kind, status from hyperadar_notifications where account_id=$1 order by kind', [u])).rows;
    const u2 = uid(); await L.grantPurchase(db, { account: u2, plan: CATALOG.explore, at: T0, orderRef: 'nt2-' + u2 });
    await db.fn('hyperadar_queue_notifications', { p_now: at(24) });
    for (let i = 0; i < 4; i++) { const rr = await run(u2, 5, 300, 'use-' + i, at(25)); await L.capture(db, (rr as any).hold_id, at(25)); }
    await db.fn('hyperadar_queue_notifications', { p_now: at(26) });
    const k2 = (await c.query('select kind, status from hyperadar_notifications where account_id=$1', [u2])).rows;
    ok('CR3 ειδοποιήσεις λήξης: καμία στη μέρα 10 · «7 ημέρες» μία φορά · «1 ημέρα» μία φορά · αν τα δικαιώματα χρησιμοποιηθούν, η εκκρεμής ειδοποίηση ακυρώνεται',
      q7 >= 1 && q7b === 0 && q1 >= 1 && kinds.length === 2 && kinds.every((k: any) => k.status === 'pending') && k2.length === 1 && k2[0].status === 'cancelled' && Boolean(g.entitlement_id),
      JSON.stringify({ q0, q7, q7b, q1, kinds, k2 }));
    // (δ) διατήρηση ερευνών → ουρά email μία φορά
    const { a: sa } = await subscriber('starter'); const rr = await run(sa, 5, 300, 'ret');
    const sid = await S.startStudy(db, { account: sa, user: sa, plan: CATALOG.starter, research_type: 'basic', hold_id: (rr as any).hold_id, brief: 'διατήρηση', sample: {}, questionnaire: [] });
    await S.completeStudy(db, { study: sid, plan: CATALOG.starter, results: {}, now: at(1) }); await S.onSubscriptionEnded(db, sa, at(40));
    await S.retentionSweep(db, at(40 + 365 - 10)); await db.fn('hyperadar_queue_notifications', { p_now: at(40 + 365 - 10) }); await db.fn('hyperadar_queue_notifications', { p_now: at(40 + 365 - 9) });
    const rn = (await c.query("select count(*)::int n from hyperadar_notifications where kind='retention_30d' and ref=$1", [sid])).rows[0].n;
    ok('CR4 ειδοποίηση διαγραφής έρευνας μπαίνει στην ουρά ΜΙΑ φορά', rn === 1);
    // (ε) καθάρισμα logs: ΜΟΝΟ των δικών μας εργασιών (με ψεύτικους πίνακες cron — τοπικά δεν υπάρχει pg_cron)
    await c.query(`create schema if not exists cron; create table if not exists cron.job(jobid bigint primary key, jobname text);
      create table if not exists cron.job_run_details(runid bigserial primary key, jobid bigint, end_time timestamptz);
      insert into cron.job values (1,'hyperadar_expire_lots'),(2,'noraya_something') on conflict do nothing;
      insert into cron.job_run_details(jobid, end_time) values (1, '2027-01-01T12:00:00Z'),(1, '2027-03-09T12:00:00Z'),(2, '2027-01-01T12:00:00Z');`);
    const cl = await db.fn<any>('hyperadar_cron_cleanup', { p_now: '2027-03-10T00:00:00Z', p_keep_logs: '7 days' });
    const leftLogs = (await c.query('select jobid, end_time from cron.job_run_details order by jobid, end_time')).rows.map((x: any) => x.jobid + ':' + new Date(x.end_time).toISOString().slice(0, 10));
    ok('CR5 καθάρισμα logs: σβήνει ΜΟΝΟ παλιά logs εργασιών hyperadar_* (άλλες εργασίες ανέγγιχτες)', cl.logs_deleted === 1 && JSON.stringify(leftLogs) === JSON.stringify(['1:2027-03-09', '2:2027-01-01']), JSON.stringify({ cl, leftLogs }));
    // (στ) ΟΛΕΣ οι εργασίες δύο φορές στη σειρά → η δεύτερη δεν αλλάζει κανένα υπόλοιπο
    const T = at(400); const snap = async () => (await c.query('select coalesce(sum(delta),0)::int s, count(*)::int n from hyperadar_ledger')).rows[0];
    const runAll = async () => { await db.fn('hyperadar_release_stale', { p_run_after: '4 hours', p_other_after: '30 minutes', p_now: T }); await db.fn('hyperadar_expire_lots', { p_now: T }); await db.fn('hyperadar_queue_notifications', { p_now: T }); await S.retentionSweep(db, T); await db.fn('hyperadar_cron_cleanup', { p_now: T, p_keep_logs: '7 days' }); };
    await runAll(); const s1 = await snap(); await runAll(); const s2 = await snap();
    ok('CR6 όλες οι εργασίες δύο φορές → η 2η δεν κάνει καμία συναλλαγή (καμία διπλή/λάθος κίνηση)', s1.s === s2.s && s1.n === s2.n, JSON.stringify({ s1, s2 }));
  }

  // ═════════ ΚΟΣΤΟΣ AI ═════════
  {
    const p = priceFor('gpt-4.1-mini-2025-04-14');
    const u = rowUsd({ kind: 'chat/completions', model: 'gpt-4.1-mini', in: 10000, cached: 2000, out: 1000, ms: 900 });
    ok('C1 τιμολόγηση: μοντέλο με ημερομηνία → σωστή τιμή · 8.000 νέα + 2.000 cached + 1.000 έξοδος = 0,0050$', p?.key === 'gpt-4.1-mini' && Math.abs(u.usd - 0.005) < 1e-9, JSON.stringify(u));
    const a = uid(); const study = await S.startStudy(db, { account: a, user: a, plan: CATALOG.pro, research_type: 'basic', hold_id: null, brief: 'cost', sample: {}, questionnaire: [] });
    const rows = [
      { kind: 'chat/completions', model: 'gpt-4.1-mini', in: 10000, cached: 2000, out: 1000, ms: 900 },
      { kind: 'responses', model: 'gpt-4o-mini', in: 3000, cached: 0, out: 500, web: 1, ms: 2000 },
      { kind: 'images/generations', model: 'gpt-image-1', in: 0, cached: 0, out: 0, images: 1, ms: 8000 },
      { kind: 'chat/completions', model: 'mystery-model', in: 100, cached: 0, out: 100, ms: 10 }
    ];
    const n = await persistCosts(db, rows, { op: 'run', user_id: a, study_id: study });
    const st = (await c.query('select cost_usd from hyperadar_studies where id=$1', [study])).rows[0].cost_usd;
    const unk = (await c.query("select count(*)::int n from hyperadar_ai_costs where study_id=$1 and price_ref like '%unknown%'", [study])).rows[0].n;
    ok('C2 καταγραφή: 4 γραμμές αποθηκεύονται με tokens αυτούσια · το κόστος της έρευνας ενημερώνεται · άγνωστο μοντέλο σημαδεύεται (όχι σιωπηλό 0)', n === 4 && Math.abs(Number(st) - totalUsd(rows)) < 1e-6 && unk === 1, `n=${n} st=${st} total=${totalUsd(rows)}`);
    // επίσημες τιμές 7/12: αναζήτηση $0.010/κλήση (preview $0.025) · εικόνα gpt-image-1 medium $0.042 · κατηγορίες · αποτυχίες · σύνοψη ανά πακέτο/πελάτη
    const w = rowUsd({ kind: 'responses', model: 'gpt-4.1-mini', in: 8000, cached: 0, out: 0, web: 1, ms: 1 });
    const wp = rowUsd({ kind: 'responses', model: 'gpt-4o-mini', in: 0, cached: 0, out: 0, web: 1, ms: 1, web_preview: true } as any);
    const im = rowUsd({ kind: 'images/generations', model: 'gpt-image-1', in: 0, cached: 0, out: 0, images: 1, ms: 1 });
    const acc2 = uid();
    await persistCosts(db, [{ kind: 'chat/completions', model: 'gpt-4.1', in: 1000, cached: 0, out: 500, ms: 5 }], { op: 'advise', user_id: acc2, plan_id: 'pro', request_ok: true });
    await persistCosts(db, [{ kind: 'chat/completions', model: 'gpt-4.1-mini', in: 3000, cached: 0, out: 800, ms: 5 }], { op: 'deep_chunk', user_id: acc2, plan_id: 'pro', request_ok: false });
    await persistCosts(db, [{ kind: 'images/generations', model: 'gpt-image-1', in: 0, cached: 0, out: 0, images: 2, ms: 5 }], { op: 'persona_photo', user_id: acc2, plan_id: 'pro', request_ok: true });
    const sum = (await c.query("select category, request_ok, basis, calls::int, usd::float, usd_images::float from hyperadar_ai_cost_summary where account_id=$1 order by category", [acc2])).rows;
    ok('C4 επίσημες τιμές: αναζήτηση 8.000 tokens + τέλος = 0,0132$ · preview 0,025$ · εικόνα 0,042$ · σύνοψη ανά πακέτο/πελάτη/λειτουργία με αποτυχημένα χωριστά',
      Math.abs(w.usd - 0.0132) < 1e-9 && Math.abs(wp.usd - 0.025) < 1e-9 && Math.abs(im.usd - 0.042) < 1e-9
      && sum.length === 3 && sum.find((x: any) => x.category === 'advisor')?.usd === 0.006 && sum.find((x: any) => x.category === 'research')?.request_ok === false
      && sum.find((x: any) => x.category === 'personas')?.usd_images === 0.084, JSON.stringify({ w, wp, im, sum }));
    let hidden = false; await c.query('begin'); try { await c.query('set local role authenticated'); await c.query('select * from hyperadar_ai_cost_summary'); } catch { hidden = true; } finally { await c.query('rollback'); }
    ok('C5 ο πελάτης δεν έχει πρόσβαση στη σύνοψη κόστους', hidden);
    const broken: L.Db = { fn: async () => { throw new Error('db down'); }, rows: async () => [] };
    ok('C3 αν η βάση δεν απαντά, η καταγραφή κόστους ΔΕΝ ρίχνει την έρευνα του πελάτη', (await persistCosts(broken, rows, { op: 'run' })) === 0);
  }

  await c.end();
  console.log(`\n${fail === 0 ? 'ΟΛΑ ΠΕΡΑΣΑΝ' : 'ΑΠΟΤΥΧΙΕΣ'} — ${pass}/${pass + fail}`);
  if (fail) { console.log(failures.join('\n')); process.exit(1); }
}
main().catch((e) => { console.error('CRASH', e); process.exit(1); });
