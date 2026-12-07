// HYPERADAR 2027 — Μεταφορά υφιστάμενων δικαιωμάτων (έκδοση 2026.1) στο Credit Engine (Φάση 2)
// Απόφαση D-007 / D-016: ΚΑΝΕΝΑΣ πελάτης δεν χάνει τίποτα. Ο κανόνας ελέγχεται με κώδικα (verifyLegacyImport):
// για κάθε χρήστη, ό,τι μπορούσε να χρησιμοποιήσει πριν = ό,τι μπορεί μετά (πιστώσεις του μήνα + extra), με ίδιο πακέτο.
//
// Πηγή: τα ΙΔΙΑ δεδομένα που διαβάζει σήμερα το credits.ts → hyperadar_credits (credits, plan, period_start)
// + app_metadata (hyperadar_prepaid {plan, until, orders}, hyperadar_extra {credits, orders}, hyperadar_tester).
// Η μεταφορά ΔΕΝ αλλάζει τίποτα στα παλιά δεδομένα (μένουν ως αντίγραφο). Είναι idempotent: τρέχει όσες φορές χρειαστεί.

import { CATALOG, LEGACY_VERSION, legacyPlanFor, type PlanId } from './plans2027';
import { lots, sumBucket, monthStart, type Db } from './ledger';

export type LegacyUser = { id: string; email?: string | null; hyperadar_meta?: any };
export type LegacyCreditsRow = { user_id: string; credits: number; plan: string; period_start: string | null };
export type LegacySnapshot = { users: LegacyUser[]; hyperadar_credits: LegacyCreditsRow[] };
type Op = { fn: 'hyperadar_entitle' | 'hyperadar_grant'; args: Record<string, unknown> };
export type PlannedAccount = { user_id: string; plan_id: PlanId; ends_at: string | null; expected: { credits: number; extra: number }; old: { plan: string; credits: number; extra: number; prepaid_until: string | null } };
export type ImportPlan = { ops: Op[]; accounts: PlannedAccount[]; skipped: { user_id: string; reason: string }[] };

const addMonths = (d: string, m: number) => { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() + m); return x.toISOString(); };
const PAID_OLD = ['starter', 'pro', 'custom'];
const OLD_MONTHLY: Record<string, number> = { free: 4, starter: 30, pro: 100, custom: 2000 }; // = credits.ts PLANS.*.credits_month

// Ό,τι θα έβλεπε ΣΗΜΕΡΑ το credits.ts για τον χρήστη (χωρίς να γράψει τίποτα)
export function oldView(u: LegacyUser, row: LegacyCreditsRow | undefined, now: string) {
  const meta = u.hyperadar_meta ?? {};
  const pre = meta.hyperadar_prepaid;
  const preActive = pre && pre.until && PAID_OLD.includes(pre.plan) && new Date(pre.until).getTime() > new Date(now).getTime();
  const plan: string = preActive ? pre.plan : row?.plan === 'custom' ? 'custom' : 'free';
  let credits = row ? Number(row.credits) || 0 : 0;
  // Νέος μήνας σε πληρωμένο πακέτο → το credits.ts ανανεώνει στο πρώτο αίτημα (δεν συσσωρεύει)
  if (row && plan !== 'free' && String(row.period_start ?? '') < monthStart(now).slice(0, 10)) credits = OLD_MONTHLY[plan];
  const extra = Math.max(0, Number(meta.hyperadar_extra?.credits) || 0);
  return { plan, credits, extra, prepaid_until: preActive ? String(pre.until) : null, tester: Boolean(meta.hyperadar_tester) };
}

export function planLegacyImport(s: LegacySnapshot, now: string, opts: { adminEmails?: string[] } = {}): ImportPlan {
  const ops: Op[] = [], accounts: PlannedAccount[] = [], skipped: ImportPlan['skipped'] = [];
  const admins = (opts.adminEmails ?? []).map((e) => e.toLowerCase());
  const rows = new Map(s.hyperadar_credits.map((r) => [r.user_id, r] as const));
  for (const u of s.users) {
    const row = rows.get(u.id);
    const v = oldView(u, row, now);
    if (u.email && admins.includes(u.email.toLowerCase())) { skipped.push({ user_id: u.id, reason: 'admin (ειδικός λογαριασμός — μένει όπως είναι)' }); continue; }
    if (v.tester) { skipped.push({ user_id: u.id, reason: 'λογαριασμός δοκιμών (μένει όπως είναι)' }); continue; }
    if (!row && !v.prepaid_until && v.extra === 0) { skipped.push({ user_id: u.id, reason: 'δεν έχει χρησιμοποιήσει το Hyperadar (κανένα δικαίωμα)' }); continue; }

    const planId = legacyPlanFor(v.plan as 'free' | 'starter' | 'pro' | 'custom');
    const plan = CATALOG[planId];
    const ends = v.prepaid_until;
    const meta = { old_plan: v.plan, prepaid_orders: u.hyperadar_meta?.hyperadar_prepaid?.orders ?? [], extra_orders: u.hyperadar_meta?.hyperadar_extra?.orders ?? [], period_start: row?.period_start ?? null, imported_at: now, free_total: v.plan === 'free' ? 4 : undefined };
    ops.push({ fn: 'hyperadar_entitle', args: { p_account: u.id, p_plan: planId, p_version: LEGACY_VERSION, p_family: 'legacy', p_source: 'legacy_import', p_source_ref: `legacy:${u.id}`, p_starts: row?.period_start ? new Date(row.period_start).toISOString() : now, p_ends: ends, p_meta: meta, p_kind: 'user' } });
    // Πιστώσεις του τρέχοντος μήνα (όπως τις βλέπει σήμερα ο χρήστης)
    if (v.credits > 0) {
      const m = monthStart(now), next = addMonths(m, 1);
      const refillsNext = PAID_OLD.includes(v.plan) && (!ends || new Date(ends).getTime() > new Date(next).getTime());
      ops.push({ fn: 'hyperadar_grant', args: { p_account: u.id, p_bucket: 'legacy', p_amount: v.credits, p_expires: refillsNext ? next : null, p_key: `legacy:{ENT}:${m.slice(0, 7)}`, p_entitlement: '{ENT}', p_scope_study: null, p_note: `Μεταφορά ${plan.name}: υπόλοιπο ${m.slice(0, 7)}`, p_kind: 'user', p_actor: null } });
    }
    // Extra έρευνες Early Access: ΔΕΝ λήγουν (D-016)
    if (v.extra > 0) ops.push({ fn: 'hyperadar_grant', args: { p_account: u.id, p_bucket: 'extra', p_amount: v.extra, p_expires: null, p_key: `legacy:${u.id}:extra`, p_entitlement: null, p_scope_study: null, p_note: 'Μεταφορά extra ερευνών (δεν λήγουν)', p_kind: 'user', p_actor: null } });
    accounts.push({ user_id: u.id, plan_id: planId, ends_at: ends, expected: { credits: v.credits, extra: v.extra }, old: { plan: v.plan, credits: v.credits, extra: v.extra, prepaid_until: ends } });
  }
  return { ops, accounts, skipped };
}

// Εκτέλεση (idempotent: τα κλειδιά source_ref/source_key εμποδίζουν κάθε διπλό)
export async function applyLegacyImport(db: Db, p: ImportPlan) {
  const ents = new Map<string, string>();
  for (const op of p.ops) {
    if (op.fn === 'hyperadar_entitle') { ents.set(String(op.args.p_account), await db.fn<string>('hyperadar_entitle', op.args)); continue; }
    const ent = ents.get(String(op.args.p_account)) ?? null;
    const args = { ...op.args, p_key: String(op.args.p_key).replace('{ENT}', String(ent)), p_entitlement: op.args.p_entitlement === '{ENT}' ? ent : op.args.p_entitlement };
    await db.fn<string>('hyperadar_grant', args);
  }
  return { entitlements: ents.size };
}

// Απόδειξη ότι κανείς δεν έχασε τίποτα: νέο υπόλοιπο = παλιό, ανά χρήστη και ανά είδος.
export async function verifyLegacyImport(db: Db, p: ImportPlan, now: string) {
  const problems: string[] = [];
  for (const a of p.accounts) {
    const ls = await lots(db, a.user_id, now);
    const credits = sumBucket(ls, 'legacy'), extra = sumBucket(ls, 'extra');
    if (credits !== a.expected.credits) problems.push(`${a.user_id}: πιστώσεις ${credits} ≠ ${a.expected.credits}`);
    if (extra !== a.expected.extra) problems.push(`${a.user_id}: extra ${extra} ≠ ${a.expected.extra}`);
    if (ls.some((l) => l.bucket === 'extra' && l.expires_at)) problems.push(`${a.user_id}: extra με λήξη (απαγορεύεται — D-016)`);
  }
  return { ok: problems.length === 0, problems, checked: p.accounts.length };
}
