// HYPERADAR 2027 — Φάση 5 · Billing & Payments (Polar) — ΜΟΝΟ sandbox μέχρι ρητό «ναι» του ιδιοκτήτη
// • Κατάλογος → προϊόντα Polar (ίδιες ΑΚΕΡΑΙΕΣ τελικές τιμές με ΦΠΑ: tax_behavior 'inclusive') + έλεγχος συμφωνίας πριν τη δημοσίευση
// • Webhooks → δικαιώματα/credits μέσω του Credit Engine (002) — idempotent (009), ενεργοποίηση ΜΟΝΟ από τον server
// • Κανόνες (SPEC + DECISION_LOG): αναβάθμιση αμέσως (συμπλήρωμα της τρέχουσας περιόδου) · υποβάθμιση στο τέλος της περιόδου
//   (ποτέ απώλεια όσων πληρώθηκαν) · ακύρωση = πρόσβαση έως το τέλος της περιόδου · αποτυχία πληρωμής = κανένα νέο μηνιαίο υπόλοιπο
//   μέχρι την εξόφληση · ανάκληση = σβήνει ΜΟΝΟ το αχρησιμοποίητο υπόλοιπο της περιόδου · επιστροφή χρημάτων = αφαιρείται ΜΟΝΟ ό,τι
//   δεν χρησιμοποιήθηκε · τα extra credits μένουν έως τη λήξη τους (12 μήνες) · ό,τι δεν εφαρμόζεται αυτόματα → ειδοποίηση admin.
// • Τα σημερινά (legacy 2026.1) προϊόντα/πελάτες ΔΕΝ περνούν από εδώ (polar.ts — αμετάβλητο).
import { createHash } from 'crypto';
import { CATALOG, CATALOG_VERSION, type PlanDef, type PlanId } from './plans2027';
import { grantPurchase, grantPeriod, buyExtra, mainPlan, type Db, type Entitlement } from './ledger';

export type BillPeriod = 'once' | 'month' | 'semester' | 'year';
export type ProductMeta = { hyperadar: '2027'; catalog: string; plan: PlanId | 'extra'; period: BillPeriod; kind: 'plan' | 'extra' };
export type ProductSpec = {
  key: string; name: string; description: string; meta: ProductMeta;
  recurring_interval: 'month' | 'year' | null; recurring_interval_count: number | null;
  price_eur: number; price_amount: number; price_currency: 'eur'; tax_behavior: 'inclusive';
};
const PERIOD_INTERVAL: Record<Exclude<BillPeriod, 'once'>, { i: 'month' | 'year'; c: number; months: number }> = { month: { i: 'month', c: 1, months: 1 }, semester: { i: 'month', c: 6, months: 6 }, year: { i: 'year', c: 1, months: 12 } };
export const periodMonths = (p: BillPeriod) => (p === 'once' ? 0 : PERIOD_INTERVAL[p].months);

// ───────────────────────── Κατάλογος → Polar ─────────────────────────
export function productSpecs(cat: Record<string, PlanDef> = CATALOG): ProductSpec[] {
  const out: ProductSpec[] = [];
  const mk = (plan: PlanDef | null, period: BillPeriod, eur: number, kind: 'plan' | 'extra'): ProductSpec => {
    if (!Number.isInteger(eur) || eur <= 0) throw new Error(`μη ακέραιη/μηδενική τιμή: ${plan?.id ?? 'extra'} ${period} ${eur}`);
    const iv = period === 'once' ? null : PERIOD_INTERVAL[period];
    const label = kind === 'extra' ? 'Extra credits' : plan!.name;
    const per = { once: '', month: ' — μηνιαία', semester: ' — εξαμηνιαία', year: ' — ετήσια' }[period];
    return {
      key: kind === 'extra' ? `extra-${CATALOG_VERSION}` : `${plan!.id}-${period}-${CATALOG_VERSION}`,
      name: `Hyperadar ${label}${per}`.slice(0, 64),
      description: kind === 'extra' ? `${cat.starter?.extra_credits?.pack ?? 10} credits · ισχύς ${cat.starter?.extra_credits?.validity_months ?? 12} μηνών · μόνο για ενεργούς συνδρομητές` : plan!.message,
      meta: { hyperadar: '2027', catalog: CATALOG_VERSION, plan: kind === 'extra' ? 'extra' : plan!.id, period, kind },
      recurring_interval: iv?.i ?? null, recurring_interval_count: iv?.c ?? null,
      price_eur: eur, price_amount: eur * 100, price_currency: 'eur', tax_behavior: 'inclusive'
    };
  };
  for (const p of Object.values(cat)) {
    if (!p.public || p.family === 'legacy' || p.family === 'enterprise') continue;
    if (p.family === 'prepaid' && p.prices.once) out.push(mk(p, 'once', p.prices.once, 'plan'));
    if (p.family === 'subscription') for (const per of ['month', 'semester', 'year'] as const) { const v = p.prices[per]; if (v) out.push(mk(p, per, v, 'plan')); }
  }
  const ex = cat.starter?.extra_credits;
  if (ex) out.push(mk(null, 'once', ex.price, 'extra'));
  return out;
}
// Polar προϊόν (όπως το επιστρέφει το API) → σύγκριση με τον κατάλογο ΠΡΙΝ τη δημοσίευση
export type PolarProductLike = { id: string; name?: string; is_archived?: boolean; recurring_interval?: string | null; recurring_interval_count?: number | null; metadata?: Record<string, any>; prices?: { amount_type?: string; price_amount?: number; price_currency?: string; tax_behavior?: string | null; is_archived?: boolean }[] };
export function agreementIssues(specs: ProductSpec[], products: PolarProductLike[]): { key: string; issue: string }[] {
  const issues: { key: string; issue: string }[] = [];
  const byKey = new Map<string, PolarProductLike[]>();
  for (const p of products) { const k = p.metadata?.hyperadar_key; if (k && !p.is_archived) byKey.set(k, [...(byKey.get(k) ?? []), p]); }
  for (const s of specs) {
    const ps = byKey.get(s.key) ?? [];
    if (!ps.length) { issues.push({ key: s.key, issue: 'λείπει από το Polar' }); continue; }
    if (ps.length > 1) issues.push({ key: s.key, issue: `${ps.length} ενεργά προϊόντα με το ίδιο κλειδί` });
    const p = ps[0]; const pr = (p.prices ?? []).filter((x) => !x.is_archived);
    if (pr.length !== 1) issues.push({ key: s.key, issue: `${pr.length} ενεργές τιμές (αναμένεται 1)` });
    const x = pr[0];
    if (x && (x.amount_type !== 'fixed' || x.price_amount !== s.price_amount)) issues.push({ key: s.key, issue: `τιμή Polar ${x.price_amount != null ? x.price_amount / 100 : '?'}€ ≠ κατάλογος ${s.price_eur}€` });
    if (x && x.price_currency !== 'eur') issues.push({ key: s.key, issue: `νόμισμα ${x.price_currency}` });
    if (x && x.tax_behavior !== 'inclusive') issues.push({ key: s.key, issue: `ΦΠΑ: ${x.tax_behavior ?? 'προεπιλογή οργανισμού'} (αναμένεται inclusive — τελική τιμή με ΦΠΑ)` });
    if ((p.recurring_interval ?? null) !== s.recurring_interval || (s.recurring_interval && (p.recurring_interval_count ?? 1) !== s.recurring_interval_count)) issues.push({ key: s.key, issue: `περίοδος ${p.recurring_interval ?? 'εφάπαξ'}×${p.recurring_interval_count ?? 1} ≠ ${s.recurring_interval ?? 'εφάπαξ'}×${s.recurring_interval_count ?? 1}` });
    if (p.metadata?.plan !== s.meta.plan || p.metadata?.period !== s.meta.period) issues.push({ key: s.key, issue: 'metadata πακέτου/περιόδου διαφέρουν' });
  }
  return issues;
}
export function polarCreateBody(s: ProductSpec, organizationId?: string) {
  return {
    name: s.name, description: s.description, organization_id: organizationId,
    recurring_interval: s.recurring_interval, recurring_interval_count: s.recurring_interval_count,
    prices: [{ amount_type: 'fixed', price_amount: s.price_amount, price_currency: s.price_currency, tax_behavior: s.tax_behavior }],
    metadata: { hyperadar_key: s.key, hyperadar: '2027', catalog: s.meta.catalog, plan: s.meta.plan, period: s.meta.period, kind: s.meta.kind }
  };
}

// ───────────────────────── Πριν το checkout (backend) ─────────────────────────
export function checkoutCheck(meta: ProductMeta, o: { ents: Entitlement[]; hasOne: boolean; launch_date: string | null; now: string }): { ok: true } | { ok: false; message: string } {
  if (meta.kind === 'extra') {
    const m = mainPlan(o.ents, o.now);
    return m && m.family === 'subscription' && m.extra_credits ? { ok: true } : { ok: false, message: 'Τα extra credits διατίθενται μόνο σε ενεργούς συνδρομητές.' };
  }
  const plan = CATALOG[meta.plan as PlanId];
  if (!plan || !plan.public) return { ok: false, message: 'Το πακέτο δεν διατίθεται.' };
  if (plan.promo) {
    if (!o.launch_date) return { ok: false, message: 'Το One διατίθεται μετά την επίσημη έναρξη.' };
    const end = new Date(o.launch_date).getTime() + plan.promo.window_days * 864e5;
    if (new Date(o.now).getTime() > end) return { ok: false, message: 'Η προσφορά One έληξε.' };
    if (plan.promo.one_per_customer && o.hasOne) return { ok: false, message: 'Το One αγοράζεται μία φορά ανά πελάτη.' };
  }
  return { ok: true };
}

// ───────────────────────── Μηνιαία «κομμάτια» συνδρομής ─────────────────────────
// Ετήσια/εξαμηνιαία πληρωμή → τα credits δίνονται ΑΝΑ ΜΗΝΑ (ίδια παροχή με τη μηνιαία, χωρίς συσσώρευση)
const addMonthsIso = (d: string, m: number) => { const x = new Date(d); const day = x.getUTCDate(); x.setUTCMonth(x.getUTCMonth() + m); if (x.getUTCDate() < day) x.setUTCDate(0); return x.toISOString(); };
export function sliceAt(period_start: string, period_end: string, at: string): { start: string; end: string; index: number } | null {
  const t = new Date(at).getTime();
  if (t < new Date(period_start).getTime() || t >= new Date(period_end).getTime()) return null;
  for (let k = 0; k < 24; k++) {
    const s = addMonthsIso(period_start, k); const e0 = addMonthsIso(period_start, k + 1);
    const e = new Date(e0).getTime() > new Date(period_end).getTime() ? period_end : e0;
    if (t >= new Date(s).getTime() && t < new Date(e).getTime()) return { start: new Date(s).toISOString(), end: new Date(e).toISOString(), index: k };
  }
  return null;
}
// Καλείται από webhook (πληρωμή), καθημερινή εργασία και πριν από κάθε χρέωση — idempotent (κλειδί ανά κομμάτι)
export async function subscriptionRefill(db: Db, ent: Entitlement & { period_start?: string | null; period_end?: string | null }, at: string) {
  if (ent.family !== 'subscription' || ent.status !== 'active' || !ent.period_start || !ent.period_end) return null;
  const sl = sliceAt(ent.period_start, ent.period_end, at);
  if (!sl) return null;
  const plan = CATALOG[ent.plan_id];
  return grantPeriod(db, { account: (ent as any).account_id, plan, entitlement: ent.id, period_start: sl.start, period_end: sl.end });
}

// ───────────────────────── Webhooks ─────────────────────────
export type BillingDeps = {
  now: () => string;
  productMeta: (productId: string) => ProductMeta | null;     // από τη λίστα προϊόντων (επαλήθευση: μόνο προϊόντα του καταλόγου)
  entitlements: (account: string) => Promise<Entitlement[]>;
  launchDate?: () => Promise<string | null>;
};
export type EventResult = { status: 'done' | 'ignored' | 'needs_admin' | 'failed'; actions: string[]; message?: string };
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const RANK = (p: PlanDef) => (p.credits_month ?? 0) + (p.users === 'custom' ? 1e6 : 0);

function accountOf(data: any): string | null {
  const v = data?.customer?.external_id ?? data?.metadata?.user_id ?? data?.customer?.metadata?.user_id ?? data?.subscription?.metadata?.user_id ?? null;
  return typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null;
}
function metaOf(data: any, deps: BillingDeps): ProductMeta | null {
  const m = data?.product?.metadata;
  if (m?.hyperadar === '2027' && m.plan && m.period) return { hyperadar: '2027', catalog: String(m.catalog ?? CATALOG_VERSION), plan: m.plan, period: m.period, kind: m.kind === 'extra' ? 'extra' : 'plan' };
  const id = data?.product_id ?? data?.product?.id;
  return id ? deps.productMeta(String(id)) : null;
}

// Ένα γεγονός → ενέργειες (με καταγραφή μία φορά). raw = ακριβές σώμα (για hash). Το σώμα ΕΧΕΙ ήδη επαληθευτεί (υπογραφή).
export async function processEvent(db: Db, webhookId: string, raw: string, deps: BillingDeps): Promise<EventResult & { replay?: boolean }> {
  let ev: any; try { ev = JSON.parse(raw); } catch { return { status: 'failed', actions: [], message: 'invalid_json' }; }
  const type = String(ev?.type ?? '');
  const b = await db.fn<any>('hyperadar_billing_event_begin', { p_id: webhookId, p_type: type, p_sha: sha(raw) });
  if (!b?.fresh) return { status: b?.status === 'conflict' ? 'failed' : (b?.status ?? 'done'), actions: [], replay: true, message: b?.status === 'conflict' ? 'ίδιο id, διαφορετικό περιεχόμενο' : 'ήδη επεξεργάστηκε' };
  let res: EventResult;
  try { res = await handle(db, type, ev?.data ?? {}, deps); }
  catch (e: any) { res = { status: 'failed', actions: [], message: String(e?.message ?? e).slice(0, 300) }; }
  // αποτυχία → μένει «failed» ώστε η επόμενη αποστολή του Polar να ξαναδοκιμάσει (begin δίνει fresh ξανά)
  await db.fn('hyperadar_billing_event_end', { p_id: webhookId, p_status: res.status, p_result: res });
  return res;
}

async function handle(db: Db, type: string, data: any, deps: BillingDeps): Promise<EventResult> {
  const now = deps.now();
  const account = accountOf(data);
  const meta = metaOf(data, deps);
  const actions: string[] = [];
  if (!meta) return { status: 'ignored', actions, message: 'όχι προϊόν Hyperadar 2027 (legacy ή άλλο)' };
  if (!account) {
    await db.fn('hyperadar_billing_alert', { p_account: null, p_kind: 'no_account', p_ref: String(data?.id ?? ''), p_detail: { type } });
    return { status: 'needs_admin', actions, message: 'χωρίς αναγνωριστικό πελάτη' };
  }
  await db.fn('hyperadar_ensure_account', { p_account: account });

  if (type === 'order.paid') {
    const order = String(data.id);
    const reason = String(data.billing_reason ?? 'purchase');
    if (meta.kind === 'extra') {
      const ents = await deps.entitlements(account);
      const r = await buyExtra(db, { account, ents, orderRef: order, at: data.created_at ?? now });
      if (!r.ok) { await db.fn('hyperadar_billing_alert', { p_account: account, p_kind: 'extra_without_subscription', p_ref: order, p_detail: { message: r.message } }); return { status: 'needs_admin', actions, message: r.message }; }
      return { status: 'done', actions: [`extra +${r.amount}`] };
    }
    const plan = CATALOG[meta.plan as PlanId];
    if (!plan) return { status: 'needs_admin', actions, message: 'άγνωστο πακέτο' };
    if (plan.family === 'prepaid') {
      if (plan.promo?.one_per_customer && (await db.fn<boolean>('hyperadar_has_plan', { p_account: account, p_plan: plan.id }))) {
        // πλήρωσε ήδη· ΔΕΝ χάνει τα χρήματα του: δίνεται το πακέτο + ειδοποίηση admin (απόφαση επιστροφής)
        await db.fn('hyperadar_billing_alert', { p_account: account, p_kind: 'one_duplicate', p_ref: order, p_detail: {} });
        actions.push('ειδοποίηση: 2η αγορά One');
      }
      const g = await grantPurchase(db, { account, plan, at: data.created_at ?? now, orderRef: order });
      return { status: 'done', actions: [...actions, `${plan.id}: ${g.lots.length} παρτίδες`] };
    }
    // Συνδρομή: η πληρωμένη παραγγελία ορίζει το πακέτο της περιόδου (υποβάθμιση ισχύει από εδώ και πέρα)
    const sub = data.subscription ?? {};
    const subId = String(sub.id ?? data.subscription_id ?? '');
    if (!subId) return { status: 'needs_admin', actions, message: 'παραγγελία συνδρομής χωρίς συνδρομή' };
    const ps = sub.current_period_start ?? data.created_at ?? now, pe = sub.current_period_end ?? addMonthsIso(ps, periodMonths(meta.period) || 1);
    const before = (await deps.entitlements(account)).find((e: any) => e.source === 'polar_subscription' && e.source_ref === subId) as any;
    const s = await db.fn<any>('hyperadar_subscription_sync', { p_account: account, p_sub: subId, p_plan: plan.id, p_version: plan.version, p_status: 'active',
      p_period_start: ps, p_period_end: pe, p_cancel_at_end: sub.cancel_at_period_end ?? false, p_ends: null, p_meta: { period: meta.period, pending_plan: null } });
    if (!s?.ok) return { status: 'needs_admin', actions, message: s?.error };
    actions.push(`συνδρομή ${plan.id} ${s.created ? 'νέα' : 'ενημέρωση'}`);
    const ent = { id: s.entitlement_id, account_id: account, plan_id: plan.id, plan_version: plan.version, family: 'subscription', status: 'active', starts_at: ps, ends_at: null, period_start: ps, period_end: pe } as any;
    // (στην αναβάθμιση ΔΕΝ ξαναδίνεται η περίοδος — μόνο το συμπλήρωμα της διαφοράς παρακάτω)
    const g = reason === 'subscription_update' ? null : await subscriptionRefill(db, ent, data.created_at ?? now);
    if (g) actions.push('credits περιόδου');
    // Αναβάθμιση μέσα στην περίοδο → ΣΥΜΠΛΗΡΩΜΑ της διαφοράς για το τρέχον κομμάτι (όχι ξανά ολόκληρο)
    const prevPlan = before ? CATALOG[before.plan_id as PlanId] : null;
    if (reason === 'subscription_update' && prevPlan && RANK(plan) > RANK(prevPlan)) {
      const sl = sliceAt(ps, pe, data.created_at ?? now);
      if (sl) {
        const diff = (b: string, a: number) => a > 0 ? db.fn('hyperadar_grant', { p_account: account, p_bucket: b, p_amount: a, p_expires: sl.end, p_key: `upgrade:${s.entitlement_id}:${sl.start.slice(0, 10)}:${plan.id}:${b}`, p_entitlement: s.entitlement_id, p_scope_study: null, p_note: `Αναβάθμιση ${prevPlan.name}→${plan.name}`, p_kind: 'user', p_actor: null }) : null;
        const num = (x: any) => (typeof x === 'number' ? x : 0);
        await diff('month', (plan.credits_month ?? 0) - (prevPlan.credits_month ?? 0));
        await diff('advisor', num(plan.advisor.msgs_month) - num(prevPlan.advisor.msgs_month));
        await diff('comparison', (plan.comparisons?.per_month ?? 0) - (prevPlan.comparisons?.per_month ?? 0));
        await diff('strategic', num(plan.strategic?.per_month) - num(prevPlan.strategic?.per_month));
        actions.push(`αναβάθμιση ${prevPlan.id}→${plan.id}: συμπλήρωμα`);
      }
    }
    return { status: 'done', actions };
  }

  if (type.startsWith('subscription.')) {
    const subId = String(data.id ?? '');
    const plan = CATALOG[meta.plan as PlanId];
    if (!plan || plan.family !== 'subscription') return { status: 'needs_admin', actions, message: 'άγνωστο πακέτο συνδρομής' };
    const ents = await deps.entitlements(account);
    const cur = ents.find((e: any) => e.source === 'polar_subscription' && e.source_ref === subId) as any;
    const curPlan = cur ? CATALOG[cur.plan_id as PlanId] : null;
    const status = String(data.status ?? 'active');
    // Υποβάθμιση: ο πελάτης κρατά ό,τι πλήρωσε έως το τέλος της περιόδου → το νέο πακέτο ισχύει με την επόμενη πληρωμή
    const downgrade = Boolean(curPlan && RANK(plan) < RANK(curPlan) && status === 'active');
    const keepPlan = downgrade ? curPlan! : (cur && type !== 'subscription.created' ? (RANK(plan) > RANK(curPlan ?? plan) ? curPlan! : plan) : plan);
    // (αναβάθμιση: ενεργοποιείται με την πληρωμένη παραγγελία subscription_update — όχι πριν πληρωθεί)
    const revoked = type === 'subscription.revoked' || status === 'revoked' || (status === 'canceled' && data.ended_at);
    const ends = revoked ? (data.ended_at ?? now) : null;
    const s = await db.fn<any>('hyperadar_subscription_sync', { p_account: account, p_sub: subId, p_plan: keepPlan.id, p_version: keepPlan.version, p_status: revoked ? 'revoked' : status,
      p_period_start: data.current_period_start ?? null, p_period_end: data.current_period_end ?? null, p_cancel_at_end: Boolean(data.cancel_at_period_end), p_ends: ends,
      p_meta: { pending_plan: downgrade ? plan.id : null } });
    if (!s?.ok) return { status: 'needs_admin', actions, message: s?.error };
    actions.push(`${type}: ${s.plan}/${s.status}${downgrade ? ` (υποβάθμιση σε ${plan.id} στο τέλος της περιόδου)` : ''}${data.cancel_at_period_end ? ' · λήγει στο τέλος της περιόδου' : ''}`);
    if (revoked) {
      const r = await db.fn<any>('hyperadar_revoke_lots', { p_account: account, p_key_prefix: null, p_entitlement: s.entitlement_id, p_buckets: ['month', 'advisor', 'comparison', 'strategic'], p_reason: 'subscription_revoked', p_actor: null, p_now: now });
      actions.push(`ανάκληση αχρησιμοποίητου υπολοίπου περιόδου: ${r?.units ?? 0}`);
    }
    if (status === 'past_due') {
      await db.fn('hyperadar_billing_alert', { p_account: account, p_kind: 'payment_failed', p_ref: subId, p_detail: { plan: keepPlan.id } });
      actions.push('αποτυχία πληρωμής: χωρίς νέα μηνιαία credits μέχρι την εξόφληση· ειδοποίηση');
    }
    return { status: 'done', actions };
  }

  if (type === 'order.refunded') {
    const order = String(data.id);
    const full = data.status === 'refunded' || (Number(data.refunded_amount) >= Number(data.total_amount ?? data.amount ?? Infinity));
    if (!full) {
      await db.fn('hyperadar_billing_alert', { p_account: account, p_kind: 'partial_refund', p_ref: order, p_detail: { refunded: data.refunded_amount, total: data.total_amount ?? data.amount } });
      return { status: 'needs_admin', actions, message: 'μερική επιστροφή — απόφαση admin (καμία αυτόματη αφαίρεση)' };
    }
    if (meta.kind === 'extra') {
      const r = await db.fn<any>('hyperadar_revoke_lots', { p_account: account, p_key_prefix: `extra:${order}`, p_entitlement: null, p_buckets: null, p_reason: `refund:${order}`, p_actor: null, p_now: now });
      return { status: 'done', actions: [`επιστροφή extra: αφαιρέθηκαν ${r?.units ?? 0} αχρησιμοποίητα`] };
    }
    const plan = CATALOG[meta.plan as PlanId];
    if (plan?.family === 'prepaid') {
      const r = await db.fn<any>('hyperadar_revoke_lots', { p_account: account, p_key_prefix: `order:${order}:`, p_entitlement: null, p_buckets: null, p_reason: `refund:${order}`, p_actor: null, p_now: now });
      await db.fn('hyperadar_entitlement_set_status', { p_source: 'polar_order', p_ref: order, p_status: 'refunded', p_ends: now, p_actor: null, p_reason: 'refund' });
      return { status: 'done', actions: [`επιστροφή ${plan.id}: αφαιρέθηκαν ${r?.units ?? 0} αχρησιμοποίητα δικαιώματα· οι ολοκληρωμένες έρευνες μένουν`] };
    }
    // Συνδρομή: επιστροφή μιας πληρωμής περιόδου → αφαιρείται το αχρησιμοποίητο υπόλοιπο της περιόδου (η κατάσταση από τα subscription.*)
    const subId = String(data.subscription_id ?? data.subscription?.id ?? '');
    const ent = (await deps.entitlements(account)).find((e: any) => e.source === 'polar_subscription' && e.source_ref === subId) as any;
    if (!ent) return { status: 'needs_admin', actions, message: 'επιστροφή συνδρομής χωρίς δικαίωμα' };
    const r = await db.fn<any>('hyperadar_revoke_lots', { p_account: account, p_key_prefix: null, p_entitlement: ent.id, p_buckets: ['month', 'advisor', 'comparison', 'strategic'], p_reason: `refund:${order}`, p_actor: null, p_now: now });
    return { status: 'done', actions: [`επιστροφή περιόδου συνδρομής: αφαιρέθηκαν ${r?.units ?? 0}`] };
  }
  return { status: 'ignored', actions, message: `γεγονός ${type} δεν χρειάζεται ενέργεια` };
}
