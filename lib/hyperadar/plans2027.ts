// HYPERADAR 2027 — Ενιαίο σύστημα πακέτων & δικαιωμάτων (Φάση 1)
// ΜΙΑ πηγή αλήθειας για: πακέτα, εκδόσεις, τιμές (τελικές, με ΦΠΑ), τύπους έρευνας, κόστος σε credits,
// δικαιώματα, όρια AI, εξαγωγές, χρήστες, Studio, διατήρηση, προσφορές.
// Καθαρός κώδικας (χωρίς βάση/δίκτυο) → τρέχει ίδιος σε server, browser και τεστ.
// Σύνδεση με τα live routes: ΜΟΝΟ μέσω lib/hyperadar/engine2027.ts πίσω από τα flags HYPERADAR_LEDGER / HYPERADAR_COSTLOG
// (κλειστά από προεπιλογή — στην παραγωγή ισχύει ακόμα το credits.ts). Βλ. project: hyperadar2027/IMPLEMENTATION_STATUS.md
//
// Κανόνες που εφαρμόζει (από HYPERADAR_2027_MASTER_SPEC + συμπληρωματικές αποφάσεις 7/12/2026):
// - Τα credits και τα δικαιώματα πρόσβασης είναι ΔΥΟ διαφορετικά πράγματα: έχεις credits ≠ μπορείς Deep.
// - Ποτέ αυτόματο κόψιμο ερωτήσεων/δείγματος: αν δεν χωράει → πρόταση επόμενου τύπου ή αναβάθμισης.
// - Versioning: κάθε πελάτης δεμένος στην έκδοση πακέτου που αγόρασε (legacy 2026.1 ≠ 2027.1).
// - Τιμές = τελικές τιμές καταναλωτή (tax-inclusive), ακέραια ευρώ.

export const CATALOG_VERSION = '2027.1';
export const LEGACY_VERSION = '2026.1';

// ---------- Τύποι έρευνας ----------
export type ResearchType = 'quick' | 'basic' | 'plus' | 'deep' | 'strategic';
export const TYPE_ORDER: ResearchType[] = ['quick', 'basic', 'plus', 'deep', 'strategic'];
// web_searches = όριο ΝΕΩΝ διαδικτυακών αναζητήσεων ανά έρευνα (απόφαση D-015, ρυθμιζόμενο — ο admin μπορεί να το αλλάξει
// μέσω hyperadar_settings 'search_caps'). Μνήμη αναζητήσεων, βιβλιοθήκη ευρημάτων και επίσημα στατιστικά ΔΕΝ μετράνε.
// Όταν εξαντληθεί: η έρευνα συνεχίζει με μνήμη/βιβλιοθήκη/επίσημα στοιχεία — ποτέ κόψιμο ερωτήσεων — και η τεκμηρίωση
// σημειώνεται τίμια (ό,τι δεν στηρίχτηκε σε στοιχείο → «Synthetic · Hyperadar»).
export type TypeDef = { label: string; max_q: number; max_n: number; credits: number | null; web_searches: number };
export const RESEARCH_TYPES: Record<ResearchType, TypeDef> = {
  quick:     { label: 'Quick Research',     max_q: 5,   max_n: 300,  credits: null, web_searches: 2 }, // μόνο ως δικαίωμα του One
  basic:     { label: 'Basic Research',     max_q: 10,  max_n: 500,  credits: 1,    web_searches: 2 },
  plus:      { label: 'Plus Research',      max_q: 20,  max_n: 1000, credits: 3,    web_searches: 4 },
  deep:      { label: 'Deep Research',      max_q: 50,  max_n: 2000, credits: 8,    web_searches: 8 },
  strategic: { label: 'Strategic Research', max_q: 100, max_n: 5000, credits: 20,   web_searches: 12 }
};
// Όριο νέων αναζητήσεων για έναν τύπο (με προαιρετική υπέρβαση από ρυθμίσεις admin· ποτέ αρνητικό/μη ακέραιο)
export function searchBudget(t: ResearchType, overrides?: Partial<Record<ResearchType, number>> | null): number {
  const o = overrides?.[t];
  return typeof o === 'number' && Number.isFinite(o) && o >= 0 ? Math.floor(o) : RESEARCH_TYPES[t].web_searches;
}

// ---------- Καταμέτρηση ερωτήσεων (ενιαία & διαφανής) ----------
// Κάθε ερώτηση = 1. Πίνακας/matrix: 1 ανά 5 γραμμές (≤5 γραμμές = 1, 6–10 = 2, …). «Μοίρασε 100%»: όπως ο πίνακας.
// Ερωτήσεις-φίλτρα (screener) μετράνε κανονικά. Εκδοχές A/B: ΔΕΝ μετράνε ως ερωτήσεις — κάθε εκδοχή = χωριστή εκτέλεση.
// (Εγκρίθηκε από τον ιδιοκτήτη 7/12/2026 — DECISION_LOG D-019)
export type QLike = { type?: string; rows?: unknown[] | null };
export function countQuestions(qs: QLike[]): number {
  let n = 0;
  for (const q of qs) {
    const rows = Array.isArray(q?.rows) ? q.rows.length : 0;
    n += (q?.type === 'grid' || q?.type === 'sum') && rows > 0 ? Math.ceil(rows / 5) : 1;
  }
  return n;
}
// Ο μικρότερος τύπος που χωράει ΚΑΙ ερωτήσεις ΚΑΙ δείγμα (χωρίς περιορισμό πακέτου)
export function smallestTypeFor(questions: number, n: number, from: ResearchType = 'quick'): ResearchType | null {
  for (const t of TYPE_ORDER.slice(TYPE_ORDER.indexOf(from))) {
    const d = RESEARCH_TYPES[t];
    if (questions <= d.max_q && n <= d.max_n) return t;
  }
  return null;
}

// ---------- Πακέτα ----------
export type PlanId = 'one' | 'explore' | 'launch' | 'growth' | 'starter' | 'pro' | 'business' | 'enterprise'
  | 'legacy_free' | 'legacy_starter' | 'legacy_pro' | 'legacy_custom';
export type Family = 'prepaid' | 'subscription' | 'enterprise' | 'legacy';
export type ExportKind = 'pdf' | 'csv_agg' | 'csv_rows' | 'xlsx' | 'spss' | 'white_label' | 'executive';
export type Retention = { kind: 'from_completion'; months: number } | { kind: 'subscription_plus'; months: number } | { kind: 'contract' };
export type PlanDef = {
  id: PlanId; version: string; family: Family; name: string;
  message: string;                               // συναισθηματική ταύτιση (κάρτα τιμών)
  prices: { once?: number; month?: number; semester?: number; year?: number }; // € τελικές (με ΦΠΑ), ακέραιες
  validity_days?: number;                        // προπληρωμένα: διάρκεια χρήσης δικαιωμάτων (όχι αποθήκευσης)
  rights?: Partial<Record<'quick' | 'basic' | 'plus', number>>; // προπληρωμένα δικαιώματα ανά τύπο
  credits_month?: number;                        // συνδρομές
  credit_cost?: Partial<Record<ResearchType, number>>; // αν διαφέρει από το RESEARCH_TYPES (legacy)
  type_limits?: Partial<Record<ResearchType, { max_q?: number; max_n?: number }>>; // αν διαφέρει (legacy)
  types: ResearchType[];
  insights: 'intro' | 'full';
  advisor: { initial_report: 'none' | 'plus' | 'eligible' | 'full'; msgs_per_plus?: number; msgs_month?: number | 'custom'; shared_with_personas?: boolean };
  personas: boolean;
  ab: { max_variants: number; cost: 'none' | 'plus_per_variant' | 'credits_per_run' };
  exports: ExportKind[];
  comparisons?: { per_month: number; max_studies: number };
  strategic?: { per_month: number | 'custom'; max_studies: number | 'custom' };
  users: number | 'custom';
  studio: { folders: boolean; projects: boolean; saved_audiences: boolean; reusable: boolean; workspace: 'personal' | 'shared_basic' | 'company'; retention: Retention };
  extra_credits?: { pack: number; price: number; validity_months: number };
  corporate_data?: boolean; priority_support?: boolean;
  promo?: { window_days: number; one_per_customer: boolean };
  public: boolean;                               // εμφανίζεται στη σελίδα τιμών (το One μόνο εντός παραθύρου)
};

const STUDIO_PREPAID = { folders: false, projects: false, saved_audiences: false, reusable: false, workspace: 'personal' as const, retention: { kind: 'from_completion' as const, months: 12 } };
const STUDIO_SUB = (workspace: 'personal' | 'shared_basic' | 'company') => ({ folders: true, projects: true, saved_audiences: true, reusable: true, workspace, retention: { kind: 'subscription_plus' as const, months: 12 } });
const EXTRA = { pack: 10, price: 45, validity_months: 12 };

export const CATALOG: Record<PlanId, PlanDef> = {
  // ——— Κατηγορία Α — Χωρίς συνδρομή ———
  one: {
    id: 'one', version: CATALOG_VERSION, family: 'prepaid', name: 'One', message: 'Έχω μια ιδέα.',
    prices: { once: 9 }, validity_days: 30, rights: { quick: 1 }, types: ['quick'],
    insights: 'intro', advisor: { initial_report: 'none' }, personas: false, ab: { max_variants: 0, cost: 'none' },
    exports: ['pdf'], users: 1, studio: STUDIO_PREPAID, promo: { window_days: 90, one_per_customer: true }, public: true
  },
  explore: {
    id: 'explore', version: CATALOG_VERSION, family: 'prepaid', name: 'Explore', message: 'Έχω μια ιδέα και θέλω να την αναπτύξω.',
    prices: { once: 29 }, validity_days: 30, rights: { basic: 4 }, types: ['basic'],
    insights: 'full', advisor: { initial_report: 'none' }, personas: false, ab: { max_variants: 0, cost: 'none' },
    exports: ['pdf'], users: 1, studio: STUDIO_PREPAID, public: true
  },
  launch: {
    id: 'launch', version: CATALOG_VERSION, family: 'prepaid', name: 'Launch', message: 'Είμαι έτοιμος για το επόμενο βήμα.',
    prices: { once: 39 }, validity_days: 30, rights: { basic: 3, plus: 1 }, types: ['basic', 'plus'],
    insights: 'full', advisor: { initial_report: 'plus', msgs_per_plus: 3 }, personas: false, ab: { max_variants: 0, cost: 'none' },
    exports: ['pdf'], users: 1, studio: STUDIO_PREPAID, public: true
  },
  growth: {
    id: 'growth', version: CATALOG_VERSION, family: 'prepaid', name: 'Growth', message: 'Θέλω να εξελιχθώ και να αναπτυχθώ.',
    prices: { once: 79 }, validity_days: 30, rights: { basic: 6, plus: 3 }, types: ['basic', 'plus'],
    insights: 'full', advisor: { initial_report: 'plus', msgs_per_plus: 5 }, personas: false, ab: { max_variants: 2, cost: 'plus_per_variant' },
    exports: ['pdf', 'csv_agg'], users: 1, studio: STUDIO_PREPAID, public: true
  },
  // ——— Κατηγορία Β — Συνδρομές (ετήσια/εξάμηνη: ακέραια ποσά απόφασης 7/12) ———
  starter: {
    id: 'starter', version: CATALOG_VERSION, family: 'subscription', name: 'Starter', message: 'Θέλω να γνωρίζω συνεχώς την αγορά μου.',
    prices: { month: 99, semester: 535, year: 950 }, credits_month: 30, types: ['basic', 'plus'],
    insights: 'full', advisor: { initial_report: 'eligible', msgs_month: 30 }, personas: false, ab: { max_variants: 2, cost: 'credits_per_run' },
    exports: ['pdf', 'csv_agg'], users: 1, studio: STUDIO_SUB('personal'), extra_credits: EXTRA, public: true
  },
  pro: {
    id: 'pro', version: CATALOG_VERSION, family: 'subscription', name: 'Pro', message: 'Η έρευνα είναι μέρος της δουλειάς μου.',
    prices: { month: 290, semester: 1566, year: 2784 }, credits_month: 100, types: ['basic', 'plus', 'deep'],
    insights: 'full', advisor: { initial_report: 'full', msgs_month: 100, shared_with_personas: true }, personas: true, ab: { max_variants: 4, cost: 'credits_per_run' },
    exports: ['pdf', 'csv_agg', 'csv_rows', 'xlsx', 'spss'], comparisons: { per_month: 3, max_studies: 3 },
    users: 3, studio: STUDIO_SUB('shared_basic'), extra_credits: EXTRA, public: true
  },
  business: {
    id: 'business', version: CATALOG_VERSION, family: 'subscription', name: 'Business', message: 'Οι αποφάσεις μου καθορίζουν το αύριο.',
    prices: { month: 499, semester: 2695, year: 4790 }, credits_month: 200, types: ['basic', 'plus', 'deep', 'strategic'],
    insights: 'full', advisor: { initial_report: 'full', msgs_month: 250, shared_with_personas: true }, personas: true, ab: { max_variants: 4, cost: 'credits_per_run' },
    exports: ['pdf', 'csv_agg', 'csv_rows', 'xlsx', 'spss', 'white_label', 'executive'], comparisons: { per_month: 3, max_studies: 3 },
    strategic: { per_month: 10, max_studies: 10 }, users: 10, studio: STUDIO_SUB('company'), extra_credits: EXTRA,
    corporate_data: true, priority_support: true, public: true
  },
  enterprise: {
    id: 'enterprise', version: CATALOG_VERSION, family: 'enterprise', name: 'Enterprise', message: 'Χρειάζομαι μια λύση στα μέτρα του οργανισμού μου.',
    prices: {}, credits_month: 0 /* ανά σύμβαση */, types: ['basic', 'plus', 'deep', 'strategic'],
    insights: 'full', advisor: { initial_report: 'full', msgs_month: 'custom', shared_with_personas: true }, personas: true, ab: { max_variants: 4, cost: 'credits_per_run' },
    exports: ['pdf', 'csv_agg', 'csv_rows', 'xlsx', 'spss', 'white_label', 'executive'], comparisons: { per_month: 3, max_studies: 3 },
    strategic: { per_month: 'custom', max_studies: 'custom' }, users: 'custom', studio: { ...STUDIO_SUB('company'), retention: { kind: 'contract' } },
    extra_credits: EXTRA, corporate_data: true, priority_support: true, public: true
  },
  // ——— Legacy (έκδοση 2026.1): ό,τι ισχύει σήμερα live — ΚΑΝΕΝΑ υπάρχον δικαίωμα δεν αλλάζει ———
  // Χάρτης: credits.ts PLANS (free/starter/pro/custom). Απλή έρευνα έως 10 ερωτ. = 1 πίστωση· Βαθιά 11–50 = 3 πιστώσεις.
  legacy_free: {
    id: 'legacy_free', version: LEGACY_VERSION, family: 'legacy', name: 'Δοκιμή (παλιά)', message: '',
    prices: {}, credits_month: 0, types: ['basic', 'deep'], credit_cost: { basic: 1, deep: 3 },
    type_limits: { basic: { max_q: 10, max_n: 100 }, deep: { max_q: 50, max_n: 100 } },
    insights: 'full', advisor: { initial_report: 'none' }, personas: true, ab: { max_variants: 0, cost: 'none' },
    exports: ['pdf'], users: 1, studio: STUDIO_PREPAID, public: false
  },
  legacy_starter: {
    id: 'legacy_starter', version: LEGACY_VERSION, family: 'legacy', name: 'Starter (2026)', message: '',
    prices: { month: 99 }, credits_month: 30, types: ['basic'], credit_cost: { basic: 1 },
    type_limits: { basic: { max_q: 10, max_n: 1000 } },
    insights: 'full', advisor: { initial_report: 'none' }, personas: true, ab: { max_variants: 0, cost: 'none' },
    exports: ['pdf'], users: 1, studio: STUDIO_SUB('personal'), public: false
  },
  legacy_pro: {
    id: 'legacy_pro', version: LEGACY_VERSION, family: 'legacy', name: 'Pro (2026)', message: '',
    prices: { month: 290 }, credits_month: 100, types: ['basic', 'deep'], credit_cost: { basic: 1, deep: 3 },
    type_limits: { basic: { max_q: 10, max_n: 2000 }, deep: { max_q: 50, max_n: 2000 } },
    insights: 'full', advisor: { initial_report: 'full', msgs_month: 999 }, personas: true, ab: { max_variants: 4, cost: 'credits_per_run' },
    exports: ['pdf', 'csv_agg', 'csv_rows', 'spss'], users: 1, studio: STUDIO_SUB('personal'), public: false
  },
  legacy_custom: {
    id: 'legacy_custom', version: LEGACY_VERSION, family: 'legacy', name: 'Custom (2026)', message: '',
    prices: {}, credits_month: 2000, types: ['basic', 'deep'], credit_cost: { basic: 1, deep: 3 },
    type_limits: { basic: { max_q: 10, max_n: 5000 }, deep: { max_q: 50, max_n: 5000 } },
    insights: 'full', advisor: { initial_report: 'full', msgs_month: 999 }, personas: true, ab: { max_variants: 4, cost: 'credits_per_run' },
    exports: ['pdf', 'csv_agg', 'csv_rows', 'spss'], users: 1, studio: STUDIO_SUB('personal'), public: false
  }
};

// Παλιό πακέτο (credits.ts) → legacy έκδοση. Admin/tester: δεν περνούν από εδώ (ειδικοί λογαριασμοί).
export function legacyPlanFor(old: 'free' | 'starter' | 'pro' | 'custom'): PlanId {
  return ({ free: 'legacy_free', starter: 'legacy_starter', pro: 'legacy_pro', custom: 'legacy_custom' } as const)[old];
}

// Όρια & κόστος τύπου για ΣΥΓΚΕΚΡΙΜΕΝΟ πακέτο (το legacy κρατά τα δικά του)
export function limitsOf(plan: PlanDef, t: ResearchType): { max_q: number; max_n: number } {
  const base = RESEARCH_TYPES[t]; const o = plan.type_limits?.[t] ?? {};
  return { max_q: o.max_q ?? base.max_q, max_n: o.max_n ?? base.max_n };
}
export function creditCost(plan: PlanDef, t: ResearchType): number | null {
  if (plan.credit_cost && plan.credit_cost[t] != null) return plan.credit_cost[t] as number;
  return RESEARCH_TYPES[t].credits;
}

// ---------- Υπόλοιπα (τα δίνει το Credit Engine της Φάσης 2· εδώ μόνο ο τύπος) ----------
export type Balances = {
  credits_month?: number;                                  // μηνιαία credits συνδρομής (δεν συσσωρεύονται)
  extra?: { amount: number; expires_at: string }[];        // extra credits (12 μήνες)
  grants?: { type: 'quick' | 'basic' | 'plus'; left: number; expires_at: string; id: string }[]; // προπληρωμένα δικαιώματα
  now?: string;
};
export type Payment =
  | { kind: 'credits'; amount: number; from: { month: number; extra: number } }
  | { kind: 'right'; type: 'quick' | 'basic' | 'plus'; grant_id: string; upgraded?: boolean };
export type RunCheck = {
  ok: boolean; type: ResearchType | null; questions: number; n: number;
  pay?: Payment; reason?: 'too_big' | 'type_not_in_plan' | 'no_balance' | 'expired' | 'subscription_required';
  message?: string; suggest?: { type?: ResearchType; plan?: PlanId; cost?: number };
};

const live = (exp: string, now: string) => new Date(exp).getTime() > new Date(now).getTime();

// Μπορεί να τρέξει αυτή η έρευνα; Ποιο είναι το κόστος; ΠΟΤΕ δεν «κόβει» ερωτήσεις ή δείγμα.
export function checkRun(plan: PlanDef, bal: Balances, req: { questions: number; n: number }): RunCheck {
  const now = bal.now ?? new Date().toISOString();
  const { questions, n } = req;
  // ο μικρότερος τύπος ΤΟΥ ΠΑΚΕΤΟΥ που χωράει
  const fits = plan.types.filter((t) => { const l = limitsOf(plan, t); return questions <= l.max_q && n <= l.max_n; })
    .sort((a, b) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b));
  if (!fits.length) {
    const need = smallestTypeFor(questions, n);
    const up = need ? upgradeFor(plan, need) : null;
    return { ok: false, type: need, questions, n, reason: need ? 'type_not_in_plan' : 'too_big',
      message: need ? `Αυτή η έρευνα (${questions} ερωτήσεις, ${n} προφίλ) είναι ${RESEARCH_TYPES[need].label} — δεν περιλαμβάνεται στο ${plan.name}.` : `Πάνω από ${RESEARCH_TYPES.strategic.max_q} ερωτήσεις ή ${RESEARCH_TYPES.strategic.max_n} προφίλ — μίλα μαζί μας (Enterprise).`,
      suggest: up ? { plan: up, type: need ?? undefined } : { plan: 'enterprise' } };
  }
  // Προπληρωμένα: δικαιώματα ανά τύπο — πρώτα αυτό που λήγει νωρίτερα· αν ο τύπος εξαντλήθηκε, μεγαλύτερο δικαίωμα (με ένδειξη)
  if (plan.family === 'prepaid' || (plan.family === 'legacy' && !plan.credits_month && bal.grants?.length)) {
    const grants = (bal.grants ?? []).filter((g) => g.left > 0);
    const valid = grants.filter((g) => live(g.expires_at, now));
    for (const t of fits) {
      if (t !== 'quick' && t !== 'basic' && t !== 'plus') continue;
      const g = valid.filter((x) => x.type === t).sort((a, b) => a.expires_at.localeCompare(b.expires_at))[0];
      if (g) return { ok: true, type: t, questions, n, pay: { kind: 'right', type: t, grant_id: g.id, upgraded: t !== fits[0] } };
    }
    return { ok: false, type: fits[0], questions, n, reason: grants.length && !valid.length ? 'expired' : 'no_balance',
      message: grants.length && !valid.length ? 'Τα δικαιώματα του πακέτου σου έληξαν (30 ημέρες από την αγορά).' : `Δεν έχεις διαθέσιμη ${RESEARCH_TYPES[fits[0]].label}.`,
      suggest: { plan: nextPrepaid(plan) ?? 'starter' } };
  }
  // Συνδρομές / legacy με μηνιαίες πιστώσεις: credits — πρώτα τα μηνιαία (λήγουν νωρίτερα), μετά τα extra (12μηνα, παλαιότερα πρώτα)
  const t = fits[0];
  const cost = creditCost(plan, t);
  if (cost == null) return { ok: false, type: t, questions, n, reason: 'type_not_in_plan' };
  const month = Math.max(0, bal.credits_month ?? 0);
  const extraLive = (bal.extra ?? []).filter((e) => e.amount > 0 && live(e.expires_at, now)).reduce((a, e) => a + e.amount, 0);
  if (month + extraLive < cost) {
    return { ok: false, type: t, questions, n, reason: 'no_balance',
      message: `Χρειάζονται ${cost} credits· διαθέσιμα ${month + extraLive}.`, suggest: { cost } };
  }
  const fromMonth = Math.min(month, cost);
  return { ok: true, type: t, questions, n, pay: { kind: 'credits', amount: cost, from: { month: fromMonth, extra: cost - fromMonth } } };
}

// Ποιο πακέτο ξεκλειδώνει τον τύπο (επόμενο στην ίδια οικογένεια, αλλιώς συνδρομή)
export function upgradeFor(plan: PlanDef, t: ResearchType): PlanId | null {
  const order: PlanId[] = plan.family === 'prepaid' ? ['explore', 'launch', 'growth', 'starter', 'pro', 'business', 'enterprise'] : ['starter', 'pro', 'business', 'enterprise'];
  for (const id of order) if (CATALOG[id].types.includes(t) && id !== plan.id) return id;
  return null;
}
function nextPrepaid(plan: PlanDef): PlanId | null {
  const order: PlanId[] = ['one', 'explore', 'launch', 'growth'];
  const i = order.indexOf(plan.id);
  return i >= 0 && i < order.length - 1 ? order[i + 1] : plan.family === 'prepaid' ? 'starter' : null;
}

// ---------- Λειτουργίες (το backend ελέγχει ΠΑΝΤΑ εδώ — το κρυμμένο κουμπί δεν είναι ασφάλεια) ----------
export type Feature = 'advisor_report' | 'advisor_chat' | 'personas' | 'ab' | 'comparisons' | 'strategic' | 'corporate_data'
  | 'studio_folders' | 'studio_projects' | 'saved_audiences' | 'shared_workspace' | 'company_workspace' | 'extra_credits'
  | `export:${ExportKind}`;
export function can(plan: PlanDef, f: Feature, ctx: { type?: ResearchType } = {}): boolean {
  switch (f) {
    case 'advisor_report':
      if (plan.advisor.initial_report === 'none') return false;
      if (plan.advisor.initial_report === 'plus' || plan.advisor.initial_report === 'eligible') return ctx.type ? TYPE_ORDER.indexOf(ctx.type) >= TYPE_ORDER.indexOf('plus') : true;
      return true;
    case 'advisor_chat': return Boolean(plan.advisor.msgs_per_plus || plan.advisor.msgs_month);
    case 'personas': return plan.personas;
    case 'ab': return plan.ab.max_variants >= 2;
    case 'comparisons': return Boolean(plan.comparisons);
    case 'strategic': return Boolean(plan.strategic);
    case 'corporate_data': return Boolean(plan.corporate_data);
    case 'studio_folders': return plan.studio.folders;
    case 'studio_projects': return plan.studio.projects;
    case 'saved_audiences': return plan.studio.saved_audiences;
    case 'shared_workspace': return plan.studio.workspace !== 'personal';
    case 'company_workspace': return plan.studio.workspace === 'company';
    case 'extra_credits': return Boolean(plan.extra_credits) && plan.family !== 'prepaid';
    default:
      if (f.startsWith('export:')) return plan.exports.includes(f.slice(7) as ExportKind);
      return false;
  }
}

// Μηνύματα Advisor: πόσα δικαιούται για μια έρευνα / τον μήνα (η αρχική έκθεση ΔΕΝ αφαιρεί από αυτά)
export function advisorAllowance(plan: PlanDef, type: ResearchType): { initial_report: boolean; msgs: number | 'custom'; scope: 'per_study' | 'per_month' | 'none' } {
  const report = can(plan, 'advisor_report', { type });
  if (plan.advisor.msgs_per_plus) return { initial_report: report, msgs: TYPE_ORDER.indexOf(type) >= TYPE_ORDER.indexOf('plus') ? plan.advisor.msgs_per_plus : 0, scope: 'per_study' };
  if (plan.advisor.msgs_month) return { initial_report: report, msgs: plan.advisor.msgs_month, scope: 'per_month' };
  return { initial_report: false, msgs: 0, scope: 'none' };
}

// A/B: κόστος = κάθε εκδοχή είναι χωριστή εκτέλεση (ποτέ «μία απλή έρευνα» για πολλές προσομοιώσεις)
export function abCost(plan: PlanDef, variants: number, type: ResearchType): { ok: boolean; message?: string; rights?: { plus: number }; credits?: number } {
  if (!can(plan, 'ab')) return { ok: false, message: `Το A/B Testing δεν περιλαμβάνεται στο ${plan.name}.` };
  if (variants < 2 || variants > plan.ab.max_variants) return { ok: false, message: `Το ${plan.name} επιτρέπει έως ${plan.ab.max_variants} εκδοχές.` };
  if (plan.ab.cost === 'plus_per_variant') return { ok: true, rights: { plus: variants } };
  const c = creditCost(plan, type);
  return c == null ? { ok: false, message: 'Μη διαθέσιμος τύπος.' } : { ok: true, credits: c * variants };
}

// ---------- Προσφορά One (90 ημέρες από την ΠΡΑΓΜΑΤΙΚΗ ημερομηνία λανσαρίσματος — ορίζεται από το admin) ----------
export function oneAvailable(o: { launch_date: string | null; now?: string; already_bought: boolean }): { ok: boolean; reason?: 'not_launched' | 'window_closed' | 'already_bought'; until?: string } {
  if (!o.launch_date) return { ok: false, reason: 'not_launched' };
  const start = new Date(o.launch_date).getTime();
  const until = new Date(start + (CATALOG.one.promo?.window_days ?? 90) * 864e5);
  const now = new Date(o.now ?? Date.now()).getTime();
  if (now < start) return { ok: false, reason: 'not_launched' };
  if (now >= until.getTime()) return { ok: false, reason: 'window_closed', until: until.toISOString() };
  if (o.already_bought && CATALOG.one.promo?.one_per_customer) return { ok: false, reason: 'already_bought', until: until.toISOString() };
  return { ok: true, until: until.toISOString() };
}

// Προπληρωμένη αγορά → ανεξάρτητα δικαιώματα με ΔΙΚΗ τους λήξη (ποτέ παράταση παλιότερων)
export function grantsForPurchase(plan: PlanDef, purchasedAt: string, orderRef: string) {
  if (plan.family !== 'prepaid' || !plan.rights) return [];
  const exp = new Date(new Date(purchasedAt).getTime() + (plan.validity_days ?? 30) * 864e5).toISOString();
  return (Object.keys(plan.rights) as ('quick' | 'basic' | 'plus')[]).map((t) => ({
    id: `${orderRef}:${t}`, type: t, left: plan.rights![t] as number, total: plan.rights![t] as number, expires_at: exp, source_plan: plan.id, plan_version: plan.version
  }));
}

// Διατήρηση ολοκληρωμένης έρευνας στο Studio
export function retentionUntil(plan: PlanDef, o: { completed_at: string; subscription_ended_at?: string | null }): string | null {
  const r = plan.studio.retention;
  if (r.kind === 'contract') return null;
  const addM = (iso: string, m: number) => { const d = new Date(iso); d.setUTCMonth(d.getUTCMonth() + m); return d.toISOString(); };
  if (r.kind === 'from_completion') return addM(o.completed_at, r.months);
  return o.subscription_ended_at ? addM(o.subscription_ended_at, r.months) : null; // ενεργή συνδρομή = χωρίς λήξη
}

// ---------- Έλεγχος ακεραιότητας καταλόγου (τρέχει σε τεστ + πριν από κάθε δημοσίευση από το admin) ----------
export function catalogIssues(cat: Record<string, PlanDef> = CATALOG): string[] {
  const out: string[] = [];
  for (const p of Object.values(cat)) {
    for (const [k, v] of Object.entries(p.prices)) if (v != null && (!Number.isInteger(v) || v <= 0)) out.push(`${p.id}: τιμή ${k}=${v} όχι ακέραιη/θετική`);
    if (p.family === 'prepaid') {
      if (p.validity_days !== 30) out.push(`${p.id}: προπληρωμένο χωρίς 30 ημέρες`);
      if (!p.rights || !Object.keys(p.rights).length) out.push(`${p.id}: χωρίς δικαιώματα`);
      if (p.credits_month) out.push(`${p.id}: προπληρωμένο με μηνιαία credits`);
      if (p.extra_credits) out.push(`${p.id}: προπληρωμένο με extra credits`);
      for (const t of Object.keys(p.rights ?? {})) if (!p.types.includes(t as ResearchType)) out.push(`${p.id}: δικαίωμα ${t} χωρίς τύπο`);
    }
    if (p.family === 'subscription') {
      const m = p.prices.month ?? 0;
      if (p.prices.semester != null && Math.abs(p.prices.semester - m * 6 * 0.9) > 1) out.push(`${p.id}: εξάμηνο ${p.prices.semester} ≠ −10%`);
      if (p.prices.year != null && Math.abs(p.prices.year - m * 12 * 0.8) > 1) out.push(`${p.id}: έτος ${p.prices.year} ≠ −20%`);
      if (!p.credits_month) out.push(`${p.id}: συνδρομή χωρίς credits`);
    }
    if (p.types.includes('quick') && p.id !== 'one') out.push(`${p.id}: Quick εκτός One`);
    if (p.ab.max_variants > 0 && p.ab.max_variants < 2) out.push(`${p.id}: A/B με <2 εκδοχές`);
  }
  for (let i = 1; i < TYPE_ORDER.length; i++) {
    const a = RESEARCH_TYPES[TYPE_ORDER[i - 1]], b = RESEARCH_TYPES[TYPE_ORDER[i]];
    if (!(b.max_q >= a.max_q && b.max_n >= a.max_n)) out.push(`τύποι εκτός σειράς: ${TYPE_ORDER[i]}`);
  }
  return out;
}
