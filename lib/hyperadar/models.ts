// HYPERADAR 2027 — Model Management (D-037 → D-038)
// Μία πηγή αλήθειας για ΚΑΘΕ κλήση AI: ποιο μοντέλο ανά λειτουργία, εφεδρικό, παράμετροι, όρια, κόστος, επαναλήψεις.
//
// Αρχές (οδηγίες ιδιοκτήτη 7/12/2026):
//  • Καμία αθόρυβη μετάβαση σε κατώτερο μοντέλο: εφεδρικό ΜΟΝΟ ίδιας ή ανώτερης βαθμίδας, εκτός αν ο διαχειριστής το
//    επιτρέψει ρητά (allow_downgrade) — και τότε καταγράφεται στην έρευνα.
//  • Κανένα αποσυρμένο μοντέλο και κανένας μη διαθέσιμος πάροχος δεν παρουσιάζεται ως εφεδρικός.
//    Το Anthropic μένει ως αρχιτεκτονική δυνατότητα (κλειστό: HYPERADAR_ANTHROPIC_ENABLED≠1).
//  • Καταγράφεται ποιο μοντέλο χρησιμοποιήθηκε ΠΡΑΓΜΑΤΙΚΑ σε κάθε κλήση (meter → έρευνα → κόστος).
//  • Αν δεν υπάρχει κατάλληλο μοντέλο → σφάλμα «model_unavailable» (η ουρά ξαναδοκιμάζει αργότερα· η χρέωση αποδεσμεύεται).
//
// Δύο σύνολα ρυθμίσεων:
//  • legacy (HYPERADAR_MODELS_V2 ≠ 1): ΑΚΡΙΒΩΣ η σημερινή συμπεριφορά του live (ίδια μοντέλα, ίδιες μεταβλητές, ίδια εφεδρεία).
//  • v2     (HYPERADAR_MODELS_V2 = 1): οι προφίλ ανά λειτουργία (DEFAULTS_V2) + JSON από HYPERADAR_MODEL_PROFILES + ρυθμίσεις admin
//            (βάση, με ιστορικό εκδόσεων, audit log και επαναφορά — migration 008).
// Η HYPERADAR_MODEL_MAP (μετονομασία μοντέλου, Φάση 4) εξακολουθεί να ισχύει και στα δύο.

export type ModelStatus = 'active' | 'deprecated' | 'shutdown' | 'candidate';
export type Effort = 'none' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type Family = 'gpt4' | 'gpt6' | 'image' | 'anthropic';
export type ModelInfo = {
  status: ModelStatus; family: Family; tier: number; shutdown?: string; replacement?: string;
  efforts?: Effort[];                      // επιτρεπτά reasoning effort (μόνο gpt6)
  price?: { in: number; cached: number; out: number }; price_source: string;
  image_price?: { text_in: number; image_out: number };
};

// Πηγές (έλεγχος 7/12/2026): developers.openai.com/api/docs/{models,pricing,deprecations} + σελίδες μοντέλων.
export const PRICE_CHECKED = '2026-12-07';
export const MODEL_INFO: Record<string, ModelInfo> = {
  'gpt-4o-mini':  { status: 'deprecated', family: 'gpt4', tier: 1, shutdown: '2027-01-14', replacement: 'gpt-6-luna', price: { in: 0.15, cached: 0.075, out: 0.6 }, price_source: 'OpenAI επίσημη (7/12)' },
  'gpt-4o':       { status: 'deprecated', family: 'gpt4', tier: 2, shutdown: '2027-01-14', replacement: 'gpt-6-luna', price: { in: 2.5, cached: 1.25, out: 10 }, price_source: 'OpenAI επίσημη (7/12)' },
  'gpt-4.1-mini': { status: 'deprecated', family: 'gpt4', tier: 1, shutdown: '2027-01-14', replacement: 'gpt-6-luna', price: { in: 0.4, cached: 0.1, out: 1.6 }, price_source: 'OpenAI επίσημη (7/12)' },
  'gpt-4.1':      { status: 'deprecated', family: 'gpt4', tier: 2, shutdown: '2027-01-14', replacement: 'gpt-6-luna', price: { in: 2, cached: 0.5, out: 8 }, price_source: 'OpenAI επίσημη (7/12)' },
  'gpt-image-1':  { status: 'shutdown', family: 'image', tier: 1, shutdown: '2026-10-23', replacement: 'gpt-image-2.5-flare', price_source: '—' },
  'gpt-image-2':  { status: 'deprecated', family: 'image', tier: 2, shutdown: '2027-02-10', replacement: 'gpt-image-2.6-flare', price_source: '—' },
  // GPT-6 — επίσημες σελίδες μοντέλων (Standard τιμές ανά 1M tokens· Batch/Flex 50%)
  'gpt-6-luna':    { status: 'active', family: 'gpt6', tier: 1, efforts: ['none', 'low', 'medium', 'high', 'xhigh', 'max'], price: { in: 0.1, cached: 0.01, out: 0.5 }, price_source: 'OpenAI επίσημη (models/gpt-6-luna, 7/12)' },
  'gpt-6.2-sol':   { status: 'active', family: 'gpt6', tier: 3, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], price: { in: 2, cached: 0.1, out: 10 }, price_source: 'OpenAI επίσημη (models + pricing, 7/12)' },
  'gpt-6.2-astra': { status: 'active', family: 'gpt6', tier: 4, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], price: { in: 8, cached: 0.4, out: 40 }, price_source: 'OpenAI επίσημη (models/gpt-6.2-astra, 7/12)' },
  // Εικόνες — τιμές ανά 1M tokens (η OpenAI δεν δίνει πλέον τιμή ανά εικόνα· η μέτρηση γίνεται από τα tokens της απάντησης)
  'gpt-image-2.6-flare': { status: 'active', family: 'image', tier: 3, image_price: { text_in: 5, image_out: 30 }, price_source: 'OpenAI επίσημη (pricing, 7/12)' },
  'gpt-image-2.5-flare': { status: 'active', family: 'image', tier: 2, image_price: { text_in: 2.5, image_out: 15 }, price_source: 'OpenAI επίσημη (pricing, 7/12)' },
  // Anthropic: αρχιτεκτονική δυνατότητα — ΔΕΝ είναι διαθέσιμος πάροχος (χωρίς εγκεκριμένο υπόλοιπο)
  'claude-haiku-5-5': { status: 'candidate', family: 'anthropic', tier: 2, price_source: '—' }
};

// ───────────────────────── Λειτουργίες ─────────────────────────
export type Fn =
  | 'design' | 'design_aux' | 'options' | 'import' | 'review' | 'profile' | 'estimate' | 'qc'
  | 'web' | 'ladder' | 'segments' | 'segments_aux' | 'insights' | 'advisor' | 'advisor_chat' | 'comparison' | 'strategic' | 'executive'
  | 'persona_create' | 'persona_chat' | 'persona_survey' | 'advise_legacy' | 'ask' | 'image';

export type Profile = {
  primary: string; fallback: string | null;
  effort: Effort | null;           // null = παράμετρος δεν στέλνεται (παλιά μοντέλα)
  temperature: number | null;      // null = ό,τι ζητά η κλήση· ισχύει ΜΟΝΟ με effort 'none' στα GPT-6
  max_tokens: number | null;       // ανώτατο όριο εξόδου (null = ό,τι ζητά η κλήση)
  max_cost_usd: number;            // ανώτατο κόστος ΜΙΑΣ κλήσης (χειρότερη περίπτωση) — αλλιώς δεν στέλνεται
  retries: number;                 // άμεσες επαναλήψεις σε 500/502/503 (όχι 429: εκεί η ουρά περιμένει)
  enabled: boolean; allow_downgrade: boolean;
};

export const FN_LABEL: Record<Fn, string> = {
  design: 'Κύριος σχεδιασμός ερωτηματολογίου', design_aux: 'Κατηγορία αγοράς, περιοχή, εταιρείες', options: 'Συμπλήρωση επιλογών και πρόταση κοινού',
  import: 'Εισαγωγή έτοιμων ερωτηματολογίων', review: 'Βελτίωση ερωτηματολογίου με AI', profile: 'Προφίλ πληθυσμού και συσχετίσεις',
  estimate: 'Προσομοίωση απαντήσεων (και A/B, επίσημα στοιχεία)', qc: 'Research Quality Control', web: 'Διαδικτυακές αναζητήσεις', ladder: 'Σκάλα αναζήτησης',
  segments: 'Σύνθετη ανάλυση τμημάτων αγοράς', segments_aux: 'Τμήματα αγοράς — βοηθητικά', insights: 'Hyperadar Insights', advisor: 'Advisor — αρχική έκθεση',
  advisor_chat: 'Advisor — συνομιλία', comparison: 'Συγκριτικές αναλύσεις', strategic: 'Strategic Intelligence', executive: 'Executive Reports',
  persona_create: 'Επιλογή και δημιουργία Personas', persona_chat: 'Συνομιλία Personas', persona_survey: 'Ερωτηματολόγια Personas',
  advise_legacy: '«Συμβουλή» (σημερινό live)', ask: 'Γρήγορη ερώτηση (ask)', image: 'Φωτογραφίες Personas'
};
export const ALL_FNS = Object.keys(FN_LABEL) as Fn[];

// Σημερινές (live) προεπιλογές — για την αναφορά/admin. Η ΠΡΑΓΜΑΤΙΚΗ legacy επιλογή γίνεται στο σημείο κλήσης (fx(fn, legacy)).
export const LEGACY_DEFAULT: Record<Fn, string> = {
  design: 'gpt-4.1', design_aux: 'gpt-4o-mini', options: 'gpt-4.1-mini', import: 'gpt-4.1-mini', review: 'gpt-4.1', profile: 'gpt-4.1-mini',
  estimate: 'gpt-4.1-mini', qc: 'gpt-4.1', web: 'gpt-4o-mini', ladder: 'gpt-4.1-mini', segments: 'gpt-4.1', segments_aux: 'gpt-4.1-mini',
  insights: 'gpt-4.1-mini', advisor: 'gpt-4.1', advisor_chat: 'gpt-4.1-mini', comparison: 'gpt-4.1', strategic: 'gpt-4.1', executive: 'gpt-4.1',
  persona_create: 'gpt-4.1', persona_chat: 'gpt-4o-mini', persona_survey: 'gpt-4o-mini', advise_legacy: 'gpt-4.1', ask: 'gpt-4o-mini', image: 'gpt-image-2.6-flare'
};

const P = (primary: string, effort: Effort | null, o: Partial<Profile> = {}): Profile => ({
  primary, fallback: null, effort, temperature: null, max_tokens: null,
  max_cost_usd: primary.includes('astra') ? 1.5 : primary.includes('sol') ? 0.5 : 0.08, retries: 1, enabled: true, allow_downgrade: false, ...o
});
// v2: αντιστοίχιση ΜΕΤΑ την αξιολόγηση 8/12/2026 (QA_TEST_MATRIX §15 · DECISION_LOG D-038). Αρχική πρόταση ιδιοκτήτη + μετρήσεις:
//  • εκτιμήσεις: luna low — 3 σετ αναφοράς πάνελ: μέση απόκλιση 7,2 μον. (σήμερα gpt-4.1-mini 15,6 · sol 6,4 με 20× κόστος, 2,5× χρόνο)
//  • Strategic/Executive: astra low — 0 άκυροι ισχυρισμοί, πιο συγκεκριμένη σύνοψη, 37″ (sol medium 43″ — κοντά στο όριο 60″)
//  • Advisor έκθεση/QC/σχεδιασμός: sol low — 0 άκυροι ισχυρισμοί / ακριβέστερες σχέσεις / μεθοδολογικότερες ερωτήσεις
//  • Insights/συνομιλία Advisor/εισαγωγή/αναζητήσεις/Personas: luna — ίδια ή καλύτερη ποιότητα στις δοκιμές, πολύ χαμηλότερο κόστος
// Με effort 'none' τα GPT-6 δέχονται temperature (Personas). Όσα δεν δοκιμάστηκαν χωριστά σημειώνονται στο QA §15 ως εκκρεμότητα.
export const DEFAULTS_V2: Record<Fn, Profile> = {
  design: P('gpt-6.2-sol', 'low'), design_aux: P('gpt-6-luna', 'none'), options: P('gpt-6-luna', 'none'), import: P('gpt-6-luna', 'low'),
  review: P('gpt-6.2-sol', 'low'), profile: P('gpt-6-luna', 'none'), estimate: P('gpt-6-luna', 'low'), qc: P('gpt-6.2-sol', 'low'),
  web: P('gpt-6-luna', 'low'), ladder: P('gpt-6-luna', 'low'), segments: P('gpt-6.2-sol', 'low'), segments_aux: P('gpt-6-luna', 'low'),
  insights: P('gpt-6-luna', 'low'), advisor: P('gpt-6.2-sol', 'low'), advisor_chat: P('gpt-6-luna', 'low'), comparison: P('gpt-6.2-sol', 'low'),
  strategic: P('gpt-6.2-astra', 'low'), executive: P('gpt-6.2-astra', 'low'),
  persona_create: P('gpt-6-luna', 'none'), persona_chat: P('gpt-6-luna', 'none'), persona_survey: P('gpt-6-luna', 'none'),
  advise_legacy: P('gpt-6.2-sol', 'low'), ask: P('gpt-6-luna', 'none'), image: P('gpt-image-2.6-flare', null, { max_cost_usd: 0.15, retries: 0 })
};

// ───────────────────────── Κεντρική μετονομασία (Φάση 4) ─────────────────────────
let cache: { raw: string; map: Record<string, string> } | null = null;
const SAFE = /^[\w.\-:]+$/;
export function modelMap(env: string | undefined = process.env.HYPERADAR_MODEL_MAP): Record<string, string> {
  const raw = env ?? '';
  if (cache && cache.raw === raw) return cache.map;
  let map: Record<string, string> = {};
  try { const j = raw ? JSON.parse(raw) : {}; if (j && typeof j === 'object') for (const [k, v] of Object.entries(j)) if (typeof v === 'string' && SAFE.test(v) && SAFE.test(k)) map[k] = v; } catch { map = {}; }
  cache = { raw, map };
  return map;
}
export const mapModel = (name: string, map = modelMap()) => (name && map[name] ? map[name] : name);

// ───────────────────────── Ετικέτα κλήσης ─────────────────────────
// Το σημείο κλήσης δηλώνει ΛΕΙΤΟΥΡΓΙΑ + το σημερινό (legacy) μοντέλο του: fx('estimate', 'gpt-4.1-mini')
// → η τελική επιλογή γίνεται κεντρικά (meter.oaFetch) με βάση το ενεργό σύνολο ρυθμίσεων.
export const TAG_HEADER = 'x-hyperadar-fn';
export function fx(fn: Fn, legacy?: string | null): string { const l = legacy || LEGACY_DEFAULT[fn]; return l.startsWith('fn:') ? l : `fn:${fn}:${l}`; }
export function parseFx(s: string | undefined | null): { fn: Fn; legacy: string } | null {
  const m = /^fn:([a-z_]+):(.+)$/.exec(String(s ?? ''));
  return m && (m[1] in FN_LABEL) ? { fn: m[1] as Fn, legacy: m[2] } : null;
}
export const v2Enabled = (env: Record<string, string | undefined> = process.env as any) => env.HYPERADAR_MODELS_V2 === '1';
export const anthropicEnabled = (env: Record<string, string | undefined> = process.env as any) => env.HYPERADAR_ANTHROPIC_ENABLED === '1' && Boolean(env.ANTHROPIC_API_KEY);

// ───────────────────────── Επικύρωση ρυθμίσεων admin ─────────────────────────
export type Overrides = Partial<Record<Fn, Partial<Profile>>>;
const EFFORTS: Effort[] = ['none', 'low', 'medium', 'high', 'xhigh', 'max'];
export function usable(model: string, now: number): { ok: boolean; why?: string } {
  const i = MODEL_INFO[model];
  if (!i) return { ok: false, why: 'άγνωστο μοντέλο' };
  if (i.family === 'anthropic') return { ok: false, why: 'ο πάροχος Anthropic δεν είναι ενεργός (χωρίς εγκεκριμένο υπόλοιπο)' };
  if (i.status === 'shutdown' || (i.shutdown && new Date(i.shutdown).getTime() <= now)) return { ok: false, why: `αποσύρθηκε (${i.shutdown})` };
  return { ok: true };
}
// Επιστρέφει λίστα προβλημάτων (κενή = έγκυρο). Τα v2 προφίλ δεν δέχονται μοντέλα που αποσύρονται.
export function validateProfile(fn: Fn, p: Profile, now = Date.now()): string[] {
  const e: string[] = [];
  const u = usable(p.primary, now); if (!u.ok) e.push(`${fn}: κύριο ${p.primary}: ${u.why}`);
  const pi = MODEL_INFO[p.primary];
  if (pi && pi.status === 'deprecated') e.push(`${fn}: το ${p.primary} αποσύρεται ${pi.shutdown} — δεν επιτρέπεται στη νέα αρχιτεκτονική`);
  if (fn === 'image' ? pi?.family !== 'image' : pi?.family === 'image') e.push(`${fn}: λάθος είδος μοντέλου`);
  if (p.fallback) {
    const f = usable(p.fallback, now); if (!f.ok) e.push(`${fn}: εφεδρικό ${p.fallback}: ${f.why}`);
    const fi = MODEL_INFO[p.fallback];
    if (fi?.status === 'deprecated') e.push(`${fn}: εφεδρικό ${p.fallback} αποσύρεται`);
    if (fi && pi && fi.tier < pi.tier && !p.allow_downgrade) e.push(`${fn}: εφεδρικό ${p.fallback} είναι κατώτερης βαθμίδας — χρειάζεται ρητό allow_downgrade`);
    if (p.fallback === p.primary) e.push(`${fn}: εφεδρικό = κύριο`);
  }
  if (p.effort != null) {
    if (!EFFORTS.includes(p.effort)) e.push(`${fn}: άγνωστο effort ${p.effort}`);
    else if (pi?.family === 'gpt6' && !(pi.efforts ?? []).includes(p.effort)) e.push(`${fn}: το ${p.primary} δεν δέχεται effort ${p.effort}`);
  }
  if (p.temperature != null && (p.temperature < 0 || p.temperature > 2)) e.push(`${fn}: temperature εκτός 0–2`);
  if (p.temperature != null && pi?.family === 'gpt6' && p.effort !== 'none') e.push(`${fn}: temperature ισχύει μόνο με effort none`);
  if (p.max_tokens != null && (p.max_tokens < 100 || p.max_tokens > 128000)) e.push(`${fn}: max_tokens εκτός 100–128000`);
  if (!(p.max_cost_usd > 0 && p.max_cost_usd <= 5)) e.push(`${fn}: max_cost_usd εκτός (0, 5]`);
  if (!(Number.isInteger(p.retries) && p.retries >= 0 && p.retries <= 3)) e.push(`${fn}: retries 0–3`);
  return e;
}
export function validateOverrides(o: unknown, now = Date.now()): { ok: boolean; errors: string[]; clean: Overrides } {
  const errors: string[] = []; const clean: Overrides = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, errors: ['μη έγκυρο JSON αντικείμενο'], clean };
  const KEYS: (keyof Profile)[] = ['primary', 'fallback', 'effort', 'temperature', 'max_tokens', 'max_cost_usd', 'retries', 'enabled', 'allow_downgrade'];
  for (const [fn, raw] of Object.entries(o as any)) {
    if (!(fn in FN_LABEL)) { errors.push(`άγνωστη λειτουργία ${fn}`); continue; }
    if (!raw || typeof raw !== 'object') { errors.push(`${fn}: μη έγκυρο`); continue; }
    const part: any = {};
    for (const [k, v] of Object.entries(raw as any)) {
      if (!KEYS.includes(k as any)) { errors.push(`${fn}: άγνωστο πεδίο ${k}`); continue; }
      if ((k === 'primary' || k === 'fallback') && v != null && !(typeof v === 'string' && SAFE.test(v))) { errors.push(`${fn}: ${k} μη έγκυρο`); continue; }
      part[k] = v;
    }
    const merged = { ...DEFAULTS_V2[fn as Fn], ...part } as Profile;
    if (merged.enabled) errors.push(...validateProfile(fn as Fn, merged, now));
    else if (fn === 'design' || fn === 'estimate' || fn === 'qc') errors.push(`${fn}: βασική λειτουργία έρευνας — δεν απενεργοποιείται`);
    clean[fn as Fn] = part;
  }
  return { ok: errors.length === 0, errors, clean };
}

// ───────────────────────── Επίλυση προφίλ ─────────────────────────
export type Resolved = { fn: Fn; mode: 'legacy' | 'v2'; chain: string[]; profile: Profile; error?: string };
export function envProfiles(raw = process.env.HYPERADAR_MODEL_PROFILES): Overrides {
  try { const v = validateOverrides(raw ? JSON.parse(raw) : {}); return v.ok ? v.clean : {}; } catch { return {}; }
}
export function resolve(tag: { fn: Fn; legacy: string }, o: { v2?: boolean; overrides?: Overrides; now?: number; map?: Record<string, string> } = {}): Resolved {
  const now = o.now ?? Date.now(); const map = o.map ?? modelMap();
  if (!(o.v2 ?? v2Enabled())) {
    // ΑΚΡΙΒΩΣ σαν σήμερα: το μοντέλο του σημείου κλήσης (+ μετονομασία)· σε «μη διαθέσιμο μοντέλο» → το γρήγορο (σημερινή συμπεριφορά live)
    const primary = mapModel(tag.legacy, map);
    const fast = mapModel(process.env.HYPERADAR_OPENAI_MODEL || 'gpt-4o-mini', map);
    const isImage = MODEL_INFO[primary]?.family === 'image';
    return { fn: tag.fn, mode: 'legacy', chain: !isImage && primary !== fast ? [primary, fast] : [primary],
      profile: { primary, fallback: !isImage && primary !== fast ? fast : null, effort: null, temperature: null, max_tokens: null, max_cost_usd: 99, retries: 0, enabled: true, allow_downgrade: true } };
  }
  const base = DEFAULTS_V2[tag.fn];
  const env = envProfiles();
  const p: Profile = { ...base, ...(env[tag.fn] ?? {}), ...(o.overrides?.[tag.fn] ?? {}) } as Profile;
  p.primary = mapModel(p.primary, map); if (p.fallback) p.fallback = mapModel(p.fallback, map);
  if (!p.enabled) return { fn: tag.fn, mode: 'v2', chain: [], profile: p, error: 'function_disabled' };
  const chain: string[] = [];
  const pi = MODEL_INFO[p.primary];
  if (usable(p.primary, now).ok) chain.push(p.primary);
  if (p.fallback && usable(p.fallback, now).ok) {
    const fi = MODEL_INFO[p.fallback];
    if (!fi || !pi || fi.tier >= pi.tier || p.allow_downgrade) chain.push(p.fallback);
  }
  return chain.length ? { fn: tag.fn, mode: 'v2', chain, profile: p } : { fn: tag.fn, mode: 'v2', chain, profile: p, error: 'model_unavailable' };
}

// ───────────────────────── Προσαρμογή αιτήματος ανά οικογένεια μοντέλων ─────────────────────────
// GPT-6: reasoning effort (Chat: reasoning_effort · Responses: reasoning.effort) · temperature ΜΟΝΟ με effort none ·
// τα reasoning tokens μετράνε στο όριο εξόδου → προσθέτουμε περιθώριο ώστε να μην «κόβεται» το JSON.
const HEADROOM: Record<Effort, number> = { none: 0, low: 1500, medium: 4000, high: 10000, xhigh: 20000, max: 32000 };
export function effectiveEffort(model: string, wanted: Effort | null): Effort | null {
  const i = MODEL_INFO[model]; if (i?.family !== 'gpt6') return null;
  const allowed = i.efforts ?? [];
  const w = wanted ?? 'none';     // χωρίς ρύθμιση (π.χ. μετονομασία legacy): η πιο κοντινή συμπεριφορά στα παλιά μοντέλα
  return allowed.includes(w) ? w : (allowed.includes('low') ? 'low' : allowed[0] ?? null);
}
export function estTokens(s: string) { return Math.ceil(s.length / 2.5); }       // συντηρητικά για ελληνικό κείμενο
export function adaptBody(body: any, model: string, p: Profile, api: 'chat' | 'responses' | 'images'): { body: any; error?: string; worst_usd?: number } {
  const b = { ...body, model };
  const i = MODEL_INFO[model];
  if (api === 'images' || i?.family !== 'gpt6') {
    if (api !== 'images' && p.max_tokens != null) { if (b.max_completion_tokens != null) b.max_completion_tokens = Math.min(b.max_completion_tokens, p.max_tokens); if (b.max_tokens != null) b.max_tokens = Math.min(b.max_tokens, p.max_tokens); }
    return { body: b };
  }
  const eff = effectiveEffort(model, p.effort);
  const askOut = Number(b.max_completion_tokens ?? b.max_tokens ?? b.max_output_tokens ?? 2000);
  let out = Math.min(p.max_tokens ?? askOut, askOut) + (eff ? HEADROOM[eff] : 0);
  // ανώτατο κόστος κλήσης (χειρότερη περίπτωση): input × τιμή + έξοδος × τιμή
  const inTok = estTokens(JSON.stringify(b.messages ?? b.input ?? ''));
  const pr = i.price!;
  const inUsd = (inTok * pr.in) / 1e6;
  if (inUsd >= p.max_cost_usd) return { body: b, error: 'cost_cap_input' };
  const maxOutByCost = Math.floor(((p.max_cost_usd - inUsd) * 1e6) / pr.out);
  if (maxOutByCost < Math.min(askOut, 600)) return { body: b, error: 'cost_cap' };
  out = Math.max(200, Math.min(out, maxOutByCost, 128000));
  delete b.max_tokens; delete b.top_p;
  const keepTemp = eff === 'none' && (p.temperature != null || b.temperature != null);
  const temp = p.temperature ?? b.temperature;
  delete b.temperature;
  if (api === 'chat') {
    b.max_completion_tokens = out;
    if (eff) b.reasoning_effort = eff;
  } else {
    delete b.max_completion_tokens; b.max_output_tokens = out;
    if (eff) b.reasoning = { effort: eff };
  }
  if (keepTemp) b.temperature = temp;
  return { body: b, worst_usd: Math.round((inUsd + (out * pr.out) / 1e6) * 1e6) / 1e6 };
}
// Σφάλμα «το μοντέλο δεν υπάρχει / δεν επιτρέπεται» → επιτρέπεται το εφεδρικό (όχι 429/5xx: εκεί περιμένει η ουρά)
export function isModelUnavailable(status: number, text: string) {
  return status === 404 || ((status === 400 || status === 403) && /model[_ ](not[_ ]found|does not exist)|does not have access to model|model_not_found|invalid model|unsupported model/i.test(text));
}

// ───────────────────────── Αναφορές ─────────────────────────
export function deprecationReport(now: string, env: Record<string, string | undefined> = process.env as any, withinDays = 60) {
  const map = modelMap(env.HYPERADAR_MODEL_MAP);
  const t = new Date(now).getTime(); const v2 = v2Enabled(env);
  return ALL_FNS.map((fn) => {
    const configured = v2 ? DEFAULTS_V2[fn].primary : LEGACY_DEFAULT[fn];
    const effective = mapModel(configured, map);
    const info = MODEL_INFO[effective];
    const days = info?.shutdown ? Math.ceil((new Date(info.shutdown).getTime() - t) / 864e5) : null;
    const risk = info?.status === 'shutdown' || (days != null && days <= 0) ? 'stopped' : days != null && days <= withinDays ? 'soon' : 'ok';
    return { fn, label: FN_LABEL[fn], mode: v2 ? 'v2' : 'legacy', configured, effective, shutdown: info?.shutdown ?? null, days_left: days, replacement: info?.replacement ?? null, risk };
  });
}
// Συμβατότητα με Φάση 4 (scripts/model-eval.ts)
export const FUNCTIONS = ALL_FNS.map((fn) => ({ fn, label: FN_LABEL[fn], env: 'HYPERADAR_MODEL_PROFILES', def: LEGACY_DEFAULT[fn] }));

// Σύνοψη «ποιο μοντέλο χρησιμοποιήθηκε» για έρευνα/ανάλυση (από τις καταγραφές του meter)
export type ModelUse = { fn: string; requested: string; used: string | null; fallback: boolean; ok: boolean; mode: string; error?: string };
export function summarizeUses(uses: ModelUse[]) {
  const by: Record<string, { models: string[]; calls: number; fallback: number; failed: number }> = {};
  for (const u of uses) {
    const r = (by[u.fn] ??= { models: [], calls: 0, fallback: 0, failed: 0 });
    r.calls++; if (u.fallback) r.fallback++; if (!u.ok) r.failed++;
    if (u.used && !r.models.includes(u.used)) r.models.push(u.used);
  }
  return { by_fn: by, any_fallback: uses.some((u) => u.fallback), any_downgrade: uses.some((u) => u.fallback && u.used && MODEL_INFO[u.used] && MODEL_INFO[u.requested] && MODEL_INFO[u.used].tier < MODEL_INFO[u.requested].tier) };
}
