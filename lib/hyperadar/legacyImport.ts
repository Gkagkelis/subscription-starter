// HYPERADAR 2027 — Μεταφορά υφιστάμενων δικαιωμάτων (έκδοση 2026.1) στο Credit Engine (Φάση 2)
// Απόφαση D-007 / D-016: ΚΑΝΕΝΑΣ πελάτης δεν χάνει τίποτα. Ο κανόνας ελέγχεται με κώδικα (verifyLegacyImport):
// για κάθε χρήστη, ό,τι μπορούσε να χρησιμοποιήσει πριν = ό,τι μπορεί μετά (πιστώσεις του μήνα + extra), με ίδιο πακέτο.
//
// Πηγή: τα ΙΔΙΑ δεδομένα που διαβάζει σήμερα το credits.ts → hyperadar_credits (credits, plan, period_start)
// + app_metadata (hyperadar_prepaid {plan, until, orders}, hyperadar_extra {credits, orders}, hyperadar_tester).
// Η μεταφορά ΔΕΝ αλλάζει τίποτα στα παλιά δεδομένα (μένουν ως αντίγραφο). Είναι idempotent: τρέχει όσες φορές χρειαστεί.

import { CATALOG, LEGACY_VERSION, legacyPlanFor, type PlanId } from './plans2027';
import { lots, sumBucket, monthStart, type Db } from './ledger';

export type LegacyUser = { id: string; email?: string | null; hyperadar_meta?: any; created_at?: string | null };
export type LegacyCreditsRow = { user_id: string; credits: number; plan: string; period_start: string | null };
// hyperadar_leads: εγγραφές στο Hyperadar (η κοινή βάση χρηστών έχει ΚΑΙ χρήστες του Noraya — αυτοί ΔΕΝ παίρνουν δικαιώματα Hyperadar)
export type LegacySnapshot = { users: LegacyUser[]; hyperadar_credits: LegacyCreditsRow[]; hyperadar_leads?: { email: string; user_id?: string | null }[] };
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

// D-033 (P-15): όσοι γράφτηκαν στο Hyperadar ΠΡΙΝ το λανσάρισμα κρατούν τις 4 δωρεάν έρευνες, ακόμη κι αν δεν τις χρησιμοποίησαν ποτέ.
// Νέοι λογαριασμοί μετά το λανσάρισμα → δωρεάν διαδραστικό demo (D-006), όχι δωρεάν έρευνες.
export const LEGACY_FREE_TOTAL = 4;
export function planLegacyImport(s: LegacySnapshot, now: string, opts: { adminEmails?: string[]; launch_date?: string | null } = {}): ImportPlan {
  const ops: Op[] = [], accounts: PlannedAccount[] = [], skipped: ImportPlan['skipped'] = [];
  const admins = (opts.adminEmails ?? []).map((e) => e.toLowerCase());
  const rows = new Map(s.hyperadar_credits.map((r) => [r.user_id, r] as const));
  const leadIds = new Set((s.hyperadar_leads ?? []).map((l) => l.user_id).filter(Boolean) as string[]);
  const leadMails = new Set((s.hyperadar_leads ?? []).map((l) => String(l.email ?? '').toLowerCase()).filter(Boolean));
  const cutoff = opts.launch_date ?? now;
  for (const u of s.users) {
    const row = rows.get(u.id);
    const v = oldView(u, row, now);
    if (u.email && admins.includes(u.email.toLowerCase())) { skipped.push({ user_id: u.id, reason: 'admin (ειδικός λογαριασμός — μένει όπως είναι)' }); continue; }
    if (v.tester) { skipped.push({ user_id: u.id, reason: 'λογαριασμός δοκιμών (μένει όπως είναι)' }); continue; }
    if (!row && !v.prepaid_until && v.extra === 0) {
      const signedUp = leadIds.has(u.id) || (u.email ? leadMails.has(u.email.toLowerCase()) : false);
      const before = !u.created_at || new Date(u.created_at).getTime() < new Date(cutoff).getTime();
      if (!signedUp) { skipped.push({ user_id: u.id, reason: 'δεν έχει γραφτεί στο Hyperadar (π.χ. χρήστης Noraya) — κανένα δικαίωμα' }); continue; }
      if (!before) { skipped.push({ user_id: u.id, reason: 'νέος λογαριασμός μετά το λανσάρισμα → δωρεάν demo (D-006)' }); continue; }
      v.credits = LEGACY_FREE_TOTAL;   // γράφτηκε πριν το λανσάρισμα, δεν χρησιμοποίησε ποτέ → κρατά τις 4 (D-033)
    }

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

// D-033 στην πράξη: στη ζωντανή βάση 16 λογαριασμοί δεν έχουν ανοίξει ποτέ το Hyperadar και ΔΕΝ ξεχωρίζει με βεβαιότητα ποιοι
// γράφτηκαν για το Hyperadar και ποιοι για το Noraya (κοινή βάση χρηστών· 1 μόνο εγγραφή στο hyperadar_leads). Γι' αυτό το
// δικαίωμα δίνεται ΟΠΩΣ ΣΗΜΕΡΑ: στην ΠΡΩΤΗ επίσκεψη στο Hyperadar, για κάθε λογαριασμό που δημιουργήθηκε ΠΡΙΝ το λανσάρισμα.
// Idempotent (ίδια κλειδιά με τη μεταφορά): δεύτερη επίσκεψη / ταυτόχρονα αιτήματα = καμία νέα πίστωση.
export async function legacyFreeOnFirstVisit(db: Db, u: { id: string; created_at: string | null }, launch_date: string | null, hasEntitlement: boolean, now = new Date().toISOString()) {
  if (hasEntitlement) return { granted: false, reason: 'already_entitled' as const };
  if (!launch_date || !u.created_at || new Date(u.created_at).getTime() >= new Date(launch_date).getTime()) return { granted: false, reason: 'after_launch_demo' as const };
  const ent = await db.fn<string>('hyperadar_entitle', { p_account: u.id, p_plan: 'legacy_free', p_version: LEGACY_VERSION, p_family: 'legacy', p_source: 'legacy_import', p_source_ref: `legacy:${u.id}`, p_starts: now, p_ends: null, p_meta: { old_plan: 'free', free_total: LEGACY_FREE_TOTAL, granted: 'first_visit', imported_at: now }, p_kind: 'user' });
  await db.fn<string>('hyperadar_grant', { p_account: u.id, p_bucket: 'legacy', p_amount: LEGACY_FREE_TOTAL, p_expires: null, p_key: `legacy-free:${u.id}`, p_entitlement: ent, p_scope_study: null, p_note: 'Οι 4 δωρεάν έρευνες της εγγραφής (D-033)', p_kind: 'user', p_actor: null });
  return { granted: true, reason: 'pre_launch_account' as const };
}
