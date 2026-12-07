// HYPERADAR 2027 — Credit Engine (Φάση 2)
// Η λογική χρημάτων/δικαιωμάτων ζει ΣΤΗ ΒΑΣΗ (supabase/drafts_2027/002_*.sql: κλείδωμα λογαριασμού, idempotency,
// ποτέ αρνητικό υπόλοιπο). Εδώ: ποια παρτίδα πληρώνει τι, σύμφωνα με τον κατάλογο (plans2027.ts).
// Δουλεύει με οποιαδήποτε βάση μέσω του μικρού interface Db — στα τεστ με τοπική Postgres, στον server με Supabase.
//
// Κύκλος μιας χρεώσιμης ενέργειας:  authorize (έλεγχος + ΔΕΣΜΕΥΣΗ) → εκτέλεση → capture (επιτυχία) ή release (αποτυχία).
// Ίδιο κλειδί (π.χ. run:<study>) → ίδια δέσμευση: retry, διπλό κλικ ή διπλό webhook δεν χρεώνουν ξανά.

import {
  CATALOG, LEGACY_VERSION, TYPE_ORDER, RESEARCH_TYPES, checkRun, abCost, advisorAllowance, grantsForPurchase, can,
  type PlanDef, type PlanId, type Balances, type RunCheck, type ResearchType
} from './plans2027';

export interface Db {
  fn<T = any>(name: string, args: Record<string, unknown>): Promise<T>;       // συνάρτηση που επιστρέφει μία τιμή (jsonb/uuid/int)
  rows<T = any>(name: string, args: Record<string, unknown>): Promise<T[]>;   // συνάρτηση που επιστρέφει πίνακα
}

export type Bucket = 'month' | 'extra' | 'legacy' | 'grant_quick' | 'grant_basic' | 'grant_plus'
  | 'advisor' | 'advisor_study' | 'comparison' | 'strategic';
export const CREDIT_BUCKETS: Bucket[] = ['month', 'legacy', 'extra']; // η βάση παίρνει πρώτα ό,τι λήγει νωρίτερα
export type Lot = { lot_id: string; bucket: Bucket; remaining: number; expires_at: string | null; scope_study: string | null; entitlement_id: string | null };
export type Entitlement = { id: string; plan_id: PlanId; plan_version: string; family: PlanDef['family']; status: string; starts_at: string; ends_at: string | null; meta?: any };

const FAR = '9999-12-31T00:00:00.000Z';
const iso = (d: string | Date) => new Date(d).toISOString();
const addDays = (d: string, n: number) => new Date(new Date(d).getTime() + n * 864e5).toISOString();
const addMonths = (d: string, m: number) => { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() + m); return x.toISOString(); };

// ---------- Υπόλοιπα ----------
export async function lots(db: Db, account: string, now?: string): Promise<Lot[]> {
  const r = await db.rows<Lot>('hyperadar_balances', { p_account: account, p_now: now ? iso(now) : iso(new Date()) });
  return r.map((x) => ({ ...x, remaining: Number(x.remaining), expires_at: x.expires_at ? iso(x.expires_at) : null }));
}
export function sumBucket(ls: Lot[], b: Bucket, scope?: string | null): number {
  return ls.filter((l) => l.bucket === b && (b !== 'advisor_study' || l.scope_study === (scope ?? null))).reduce((a, l) => a + l.remaining, 0);
}
// Μετατροπή σε Balances του plans2027 (για τον ίδιο έλεγχο που βλέπει και το UI)
export function toBalances(ls: Lot[], now?: string): Balances {
  return {
    now: now ? iso(now) : undefined,
    credits_month: sumBucket(ls, 'month') + sumBucket(ls, 'legacy'),
    extra: ls.filter((l) => l.bucket === 'extra').map((l) => ({ amount: l.remaining, expires_at: l.expires_at ?? FAR })),
    grants: ls.filter((l) => l.bucket.startsWith('grant_')).map((l) => ({ type: l.bucket.slice(6) as 'quick' | 'basic' | 'plus', left: l.remaining, expires_at: l.expires_at ?? FAR, id: l.lot_id }))
  };
}
// Τι βλέπει ο πελάτης στο dashboard (SPEC §25)
export function summary(ls: Lot[]) {
  const soonest = (b: Bucket) => ls.filter((l) => l.bucket === b).map((l) => l.expires_at).filter(Boolean).sort()[0] ?? null;
  return {
    credits_month: sumBucket(ls, 'month'), credits_month_expires: soonest('month'),
    credits_extra: sumBucket(ls, 'extra'), credits_extra_next_expiry: soonest('extra'),
    credits_legacy: sumBucket(ls, 'legacy'),
    quick: sumBucket(ls, 'grant_quick'), basic: sumBucket(ls, 'grant_basic'), plus: sumBucket(ls, 'grant_plus'),
    rights_expire: [soonest('grant_quick'), soonest('grant_basic'), soonest('grant_plus')].filter(Boolean).sort()[0] ?? null,
    advisor_msgs: sumBucket(ls, 'advisor'), comparisons: sumBucket(ls, 'comparison'), strategic: sumBucket(ls, 'strategic')
  };
}

// ---------- Ποιο πακέτο ισχύει (από τα δικαιώματα, ΟΧΙ από το frontend) ----------
export function planOf(e: Pick<Entitlement, 'plan_id'>): PlanDef { return CATALOG[e.plan_id]; }
export function activeEntitlements(ents: Entitlement[], now?: string): Entitlement[] {
  const t = new Date(now ?? Date.now()).getTime();
  return ents.filter((e) => ['active', 'past_due'].includes(e.status) && new Date(e.starts_at).getTime() <= t && (!e.ends_at || new Date(e.ends_at).getTime() > t));
}
// Συνδρομή > enterprise > legacy με μηνιαίες πιστώσεις > προπληρωμένα > legacy δωρεάν. Τα προπληρωμένα ΔΕΝ «αθροίζονται» σε
// μεγαλύτερο πακέτο: πολλά Growth δεν ξεκλειδώνουν λειτουργίες Pro (SPEC §31).
export function mainPlan(ents: Entitlement[], now?: string): PlanDef | null {
  const act = activeEntitlements(ents, now);
  const rank = (p: PlanDef) => p.family === 'subscription' ? 50 + (p.credits_month ?? 0) / 1000 : p.family === 'enterprise' ? 60
    : p.family === 'legacy' ? (p.credits_month ? 40 : 5) : 10 + TYPE_ORDER.indexOf(p.types[p.types.length - 1]);
  const ps = act.map(planOf).sort((a, b) => rank(b) - rank(a));
  return ps[0] ?? null;
}
// Όλα τα προπληρωμένα που ισχύουν (κάθε αγορά έχει τα δικά της δικαιώματα — ο τύπος επιτρέπεται αν υπάρχει δικαίωμα γι' αυτόν)
function prepaidUnion(ents: Entitlement[], now?: string): PlanDef | null {
  const pre = activeEntitlements(ents, now).map(planOf).filter((p) => p.family === 'prepaid');
  if (!pre.length) return null;
  const types = Array.from(new Set(pre.flatMap((p) => p.types))).sort((a, b) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b));
  return { ...pre[0], family: 'prepaid', types, type_limits: undefined, credit_cost: undefined };
}

// ---------- ΕΚΤΕΛΕΣΗ ΕΡΕΥΝΑΣ ----------
export type Authorization = { ok: true; hold_id: string; replay: boolean; check: RunCheck; plan: PlanDef; buckets: Bucket[]; amount: number }
  | { ok: false; check: RunCheck; plan: PlanDef | null };

export async function authorizeRun(db: Db, o: { account: string; ents: Entitlement[]; questions: number; n: number; key: string; study?: string | null; now?: string }): Promise<Authorization> {
  const now = o.now ?? iso(new Date());
  const main = mainPlan(o.ents, now);
  const none: RunCheck = { ok: false, type: null, questions: o.questions, n: o.n, reason: 'subscription_required', message: 'Δεν υπάρχει ενεργό πακέτο.', suggest: { plan: 'explore' } };
  if (!main) return { ok: false, check: none, plan: null };
  const ls = await lots(db, o.account, now);
  const bal = toBalances(ls, now);
  // Υποψήφιοι τρόποι πληρωμής: (α) πιστώσεις του κύριου πακέτου, (β) δικαιώματα προπληρωμένων. Ποτέ μετατροπή μεταξύ τους.
  const cands: { check: RunCheck; plan: PlanDef; buckets: Bucket[]; amount: number; exp: string }[] = [];
  const mainCheck = checkRun(main, bal, { questions: o.questions, n: o.n });
  const addCand = (check: RunCheck, plan: PlanDef) => {
    if (!check.ok || !check.pay) return;
    if (check.pay.kind === 'credits') {
      const exp = ls.filter((l) => CREDIT_BUCKETS.includes(l.bucket)).map((l) => l.expires_at ?? FAR).sort()[0] ?? FAR;
      cands.push({ check, plan, buckets: CREDIT_BUCKETS, amount: check.pay.amount, exp });
    } else {
      const g = ls.find((l) => l.lot_id === (check.pay as any).grant_id);
      cands.push({ check, plan, buckets: [('grant_' + check.pay.type) as Bucket], amount: 1, exp: g?.expires_at ?? FAR });
    }
  };
  addCand(mainCheck, main);
  const pre = main.family === 'prepaid' ? null : prepaidUnion(o.ents, now);
  if (pre) addCand(checkRun(pre, bal, { questions: o.questions, n: o.n }), pre);
  if (!cands.length) return { ok: false, check: mainCheck, plan: main };
  // «Πρώτα ό,τι λήγει νωρίτερα, όταν επιτρέπει την ίδια εκτέλεση» (SPEC §15) — σε ισοπαλία ο μικρότερος τύπος
  cands.sort((a, b) => a.exp.localeCompare(b.exp) || TYPE_ORDER.indexOf(a.check.type!) - TYPE_ORDER.indexOf(b.check.type!));
  const c = cands[0];
  const h = await db.fn<any>('hyperadar_hold', { p_account: o.account, p_buckets: c.buckets, p_amount: c.amount, p_key: o.key, p_study: o.study ?? null, p_purpose: 'run', p_scope_study: null, p_now: now, p_meta: { type: c.check.type, questions: o.questions, n: o.n, plan: c.plan.id } });
  if (!h?.ok) return { ok: false, plan: main, check: { ...c.check, ok: false, reason: 'no_balance', message: `Το υπόλοιπο άλλαξε στο μεταξύ — διαθέσιμα ${h?.available ?? 0}.` } };
  return { ok: true, hold_id: h.hold_id, replay: Boolean(h.replay), check: c.check, plan: c.plan, buckets: c.buckets, amount: c.amount };
}

export async function capture(db: Db, hold: string, now?: string) { return db.fn<any>('hyperadar_capture', { p_hold: hold, p_now: now ? iso(now) : iso(new Date()) }); }
export async function release(db: Db, hold: string, reason: string, now?: string) { return db.fn<any>('hyperadar_release', { p_hold: hold, p_reason: reason, p_now: now ? iso(now) : iso(new Date()) }); }

// ---------- A/B: κάθε εκδοχή = χωριστή εκτέλεση (ποτέ «μία απλή έρευνα») ----------
export async function authorizeAB(db: Db, o: { account: string; plan: PlanDef; variants: number; type: ResearchType; key: string; study?: string | null; now?: string }) {
  const c = abCost(o.plan, o.variants, o.type);
  if (!c.ok) return { ok: false as const, message: c.message };
  const buckets: Bucket[] = c.rights ? ['grant_plus'] : CREDIT_BUCKETS;
  const amount = c.rights ? c.rights.plus : (c.credits as number);
  const h = await db.fn<any>('hyperadar_hold', { p_account: o.account, p_buckets: buckets, p_amount: amount, p_key: o.key, p_study: o.study ?? null, p_purpose: 'ab', p_scope_study: null, p_now: o.now ?? iso(new Date()), p_meta: { variants: o.variants, type: o.type } });
  if (!h?.ok) return { ok: false as const, message: `Το A/B με ${o.variants} εκδοχές χρειάζεται ${amount} ${c.rights ? 'Plus Research' : 'credits'} — διαθέσιμα ${h?.available ?? 0}.` };
  return { ok: true as const, hold_id: h.hold_id as string, amount, unit: c.rights ? 'plus' : 'credits' };
}

// ---------- Advisor / Personas: 1 μήνυμα = 1 μονάδα (η αρχική έκθεση ΔΕΝ αφαιρεί) ----------
export async function authorizeAdvisorMessage(db: Db, o: { account: string; plan: PlanDef; study: string; type: ResearchType; key: string; now?: string }) {
  const a = advisorAllowance(o.plan, o.type);
  if (a.scope === 'none' || a.msgs === 0) return { ok: false as const, message: `Η συνομιλία με τον Advisor δεν περιλαμβάνεται για αυτή την έρευνα στο ${o.plan.name}.` };
  const per = a.scope === 'per_study';
  const h = await db.fn<any>('hyperadar_hold', { p_account: o.account, p_buckets: [per ? 'advisor_study' : 'advisor'], p_amount: 1, p_key: o.key, p_study: o.study, p_purpose: 'advisor_msg', p_scope_study: per ? o.study : null, p_now: o.now ?? iso(new Date()), p_meta: {} });
  if (!h?.ok) return { ok: false as const, message: per ? 'Τα μηνύματα Advisor αυτής της έρευνας τελείωσαν.' : 'Τα μηνύματα Advisor/Personas του μήνα τελείωσαν.' };
  return { ok: true as const, hold_id: h.hold_id as string };
}

// ---------- ΠΙΣΤΩΣΕΙΣ (καλούνται από webhook πληρωμής / admin / μετάβαση) ----------
// Προπληρωμένη αγορά → ανεξάρτητες παρτίδες με ΔΙΚΗ τους λήξη (ποτέ παράταση παλιότερων)
export async function grantPurchase(db: Db, o: { account: string; plan: PlanDef; at: string; orderRef: string }) {
  const ent = await db.fn<string>('hyperadar_entitle', { p_account: o.account, p_plan: o.plan.id, p_version: o.plan.version, p_family: o.plan.family, p_source: 'polar_order', p_source_ref: o.orderRef, p_starts: iso(o.at), p_ends: addDays(o.at, o.plan.validity_days ?? 30), p_meta: {}, p_kind: 'user' });
  const out: string[] = [];
  for (const g of grantsForPurchase(o.plan, o.at, o.orderRef))
    out.push(await db.fn<string>('hyperadar_grant', { p_account: o.account, p_bucket: 'grant_' + g.type, p_amount: g.left, p_expires: g.expires_at, p_key: `order:${o.orderRef}:${g.type}`, p_entitlement: ent, p_scope_study: null, p_note: `${o.plan.name} (${o.plan.version})`, p_kind: 'user', p_actor: null }));
  return { entitlement_id: ent, lots: out };
}
// Advisor ανά Plus έρευνα (Launch 3 / Growth 5) — λήγει μαζί με τα δικαιώματα του πακέτου
export async function grantStudyAdvisor(db: Db, o: { account: string; plan: PlanDef; study: string; type: ResearchType; expires_at: string | null; entitlement?: string | null }) {
  const a = advisorAllowance(o.plan, o.type);
  if (a.scope !== 'per_study' || !a.msgs || a.msgs === 'custom') return null;
  return db.fn<string>('hyperadar_grant', { p_account: o.account, p_bucket: 'advisor_study', p_amount: a.msgs, p_expires: o.expires_at, p_key: `advisor_study:${o.study}`, p_entitlement: o.entitlement ?? null, p_scope_study: o.study, p_note: 'Advisor ανά Plus έρευνα', p_kind: 'user', p_actor: null });
}
// Μηνιαία περίοδος συνδρομής → credits/μηνύματα/αναλύσεις που λήγουν στο τέλος της (δεν συσσωρεύονται)
export async function grantPeriod(db: Db, o: { account: string; plan: PlanDef; entitlement: string; period_start: string; period_end: string }) {
  const p = o.plan, key = (b: string) => `period:${o.entitlement}:${iso(o.period_start).slice(0, 10)}:${b}`;
  const g = (bucket: Bucket, amount: number) => amount > 0 ? db.fn<string>('hyperadar_grant', { p_account: o.account, p_bucket: bucket, p_amount: amount, p_expires: iso(o.period_end), p_key: key(bucket), p_entitlement: o.entitlement, p_scope_study: null, p_note: `${p.name} — περίοδος`, p_kind: 'user', p_actor: null }) : null;
  return {
    month: await g('month', p.credits_month ?? 0),
    advisor: await g('advisor', typeof p.advisor.msgs_month === 'number' ? p.advisor.msgs_month : 0),
    comparison: await g('comparison', p.comparisons?.per_month ?? 0),
    strategic: await g('strategic', typeof p.strategic?.per_month === 'number' ? p.strategic.per_month : 0)
  };
}
// Extra credits: μόνο ενεργοί συνδρομητές· ισχύς 12 μηνών· ΔΕΝ ξεκλειδώνουν λειτουργίες
export async function buyExtra(db: Db, o: { account: string; ents: Entitlement[]; orderRef: string; at: string; packs?: number }) {
  const plan = mainPlan(o.ents, o.at);
  if (!plan || plan.family !== 'subscription' || !can(plan, 'extra_credits') || !plan.extra_credits)
    return { ok: false as const, message: 'Τα extra credits διατίθενται μόνο σε ενεργούς συνδρομητές.' };
  const amount = plan.extra_credits.pack * Math.max(1, Math.floor(o.packs ?? 1));
  const lot = await db.fn<string>('hyperadar_grant', { p_account: o.account, p_bucket: 'extra', p_amount: amount, p_expires: addMonths(o.at, plan.extra_credits.validity_months), p_key: `extra:${o.orderRef}`, p_entitlement: null, p_scope_study: null, p_note: `${amount} extra credits`, p_kind: 'user', p_actor: null });
  return { ok: true as const, lot, amount };
}

// ---------- Legacy 2026.1: μηνιαία ανανέωση όπως σήμερα (ημερολογιακός μήνας, ΟΧΙ συσσώρευση) ----------
// Η παρτίδα του μήνα λήγει στην αρχή του επόμενου ΜΟΝΟ αν τότε θα γίνει νέα ανανέωση (το πακέτο ισχύει ακόμα)·
// αλλιώς μένει όπως σήμερα (στο credits.ts οι πιστώσεις δεν χάνονται όταν τελειώσει το πακέτο).
export function monthStart(d: string | Date) { const x = new Date(d); return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 1)).toISOString(); }
export async function legacyMonthlyRefill(db: Db, o: { account: string; ent: Entitlement; at: string }) {
  const plan = planOf(o.ent);
  if (plan.family !== 'legacy' || !plan.credits_month) return null;
  if (activeEntitlements([o.ent], o.at).length === 0) return null;
  const m = monthStart(o.at), next = addMonths(m, 1);
  const stillActiveNext = !o.ent.ends_at || new Date(o.ent.ends_at).getTime() > new Date(next).getTime();
  return db.fn<string>('hyperadar_grant', { p_account: o.account, p_bucket: 'legacy', p_amount: plan.credits_month, p_expires: stillActiveNext ? next : null, p_key: `legacy:${o.ent.id}:${m.slice(0, 7)}`, p_entitlement: o.ent.id, p_scope_study: null, p_note: `${plan.name} — μήνας ${m.slice(0, 7)}`, p_kind: 'user', p_actor: null });
}

export const LEDGER_VERSION = '2027.2-phase2';
export { LEGACY_VERSION, RESEARCH_TYPES };
