// HYPERADAR 2027 — Φάση 4 · Μοντέλα AI ανά λειτουργία (D-037): ρύθμιση χωρίς νέο κώδικα + έλεγχος αποσύρσεων + αξιολόγηση
// (1) Κάθε λειτουργία έχει δική της μεταβλητή (ήδη υπάρχουσες) → αλλαγή μοντέλου ανά λειτουργία από το Vercel.
// (2) HYPERADAR_MODEL_MAP (JSON, π.χ. {"gpt-4.1-mini":"gpt-6-luna"}) → ΚΕΝΤΡΙΚΗ αντιστοίχιση σε ΚΑΘΕ κλήση OpenAI (meter.oaFetch):
//     μία ρύθμιση αλλάζει όλα τα σημεία που χρησιμοποιούν ένα μοντέλο που αποσύρεται. Κενή = τίποτα δεν αλλάζει.
// (3) Η επιλογή διαδόχου γίνεται ΜΟΝΟ μετά από αξιολόγηση ποιότητας/κόστους/ταχύτητας (scripts/model-eval.ts) με εγκεκριμένο προϋπολογισμό.

export type ModelStatus = 'active' | 'deprecated' | 'shutdown' | 'candidate';
export type ModelInfo = { status: ModelStatus; shutdown?: string; replacement?: string; price?: { in: number; cached: number; out: number }; price_source: string };
// Πηγή αποσύρσεων: developers.openai.com/api/docs/deprecations (έλεγχος 7/12/2026). Τιμές: επίσημες όπου σημειώνεται.
export const MODEL_INFO: Record<string, ModelInfo> = {
  'gpt-4o-mini':  { status: 'deprecated', shutdown: '2027-01-14', replacement: 'gpt-6-luna', price: { in: 0.15, cached: 0.075, out: 0.6 }, price_source: 'OpenAI επίσημη (7/12)' },
  'gpt-4o':       { status: 'deprecated', shutdown: '2027-01-14', replacement: 'gpt-6-luna', price_source: '—' },
  'gpt-4.1-mini': { status: 'deprecated', shutdown: '2027-01-14', replacement: 'gpt-6-luna', price: { in: 0.4, cached: 0.1, out: 1.6 }, price_source: 'OpenAI επίσημη (7/12)' },
  'gpt-4.1':      { status: 'deprecated', shutdown: '2027-01-14', replacement: 'gpt-6-luna', price: { in: 2, cached: 0.5, out: 8 }, price_source: 'OpenAI επίσημη (7/12)' },
  'gpt-image-1':  { status: 'shutdown', shutdown: '2026-10-23', replacement: 'gpt-image-2.5-flare', price_source: '—' },
  // Υποψήφιοι διάδοχοι — τιμές από δευτερογενείς πηγές: ΝΑ ΕΠΙΒΕΒΑΙΩΘΟΥΝ στην επίσημη σελίδα τιμών πριν την ενεργοποίηση
  'gpt-6-luna':   { status: 'candidate', price: { in: 0.1, cached: 0.01, out: 0.5 }, price_source: 'δευτερογενής (προς επιβεβαίωση)' },
  'gpt-6-sol':    { status: 'candidate', price: { in: 2, cached: 0.2, out: 10 }, price_source: 'δευτερογενής (προς επιβεβαίωση)' }
};

// Λειτουργίες → μεταβλητή → σημερινή προεπιλογή (ό,τι τρέχει ΗΔΗ ο κώδικας — εδώ καταγράφεται, δεν αλλάζει)
export const FUNCTIONS: { fn: string; label: string; env: string; def: string }[] = [
  { fn: 'general', label: 'Σχεδιασμός, κοινό, γρήγορες εργασίες', env: 'HYPERADAR_OPENAI_MODEL', def: 'gpt-4o-mini' },
  { fn: 'estimate', label: 'Εκτιμήσεις απαντήσεων, A/B, προφίλ ερωτώμενων', env: 'HYPERADAR_ESTIMATE_MODEL', def: 'gpt-4.1-mini' },
  { fn: 'strong', label: 'Έλεγχος ποιότητας, δύσκολες εκτιμήσεις', env: 'HYPERADAR_STRONG_MODEL', def: 'gpt-4.1' },
  { fn: 'web', label: 'Αναζήτηση στοιχείων στο διαδίκτυο', env: 'HYPERADAR_WEB_MODEL', def: 'gpt-4o-mini' },
  { fn: 'ladder', label: 'Σκάλα αναζήτησης', env: 'HYPERADAR_LADDER_MODEL', def: 'gpt-4.1-mini' },
  { fn: 'segments', label: 'Ομάδες κοινού', env: 'HYPERADAR_SEG_MODEL', def: 'gpt-4.1' },
  { fn: 'insights', label: 'Insights', env: 'HYPERADAR_INSIGHTS_MODEL', def: 'gpt-4.1-mini' },
  { fn: 'advisor', label: 'Έκθεση Advisor', env: 'HYPERADAR_ADVISOR_MODEL', def: 'gpt-4.1' },
  { fn: 'chat', label: 'Συνομιλία Advisor', env: 'HYPERADAR_ADVISOR_CHAT_MODEL', def: 'gpt-4.1-mini' },
  { fn: 'strategic', label: 'Strategic Intelligence / συγκρίσεις', env: 'HYPERADAR_STRATEGIC_MODEL', def: 'gpt-4.1' },
  { fn: 'image', label: 'Φωτογραφίες Personas', env: 'HYPERADAR_IMAGE_MODEL', def: 'gpt-image-2.6-flare,gpt-image-2.5-flare,gpt-image-1' }
];

// Κεντρική αντιστοίχιση (από μεταβλητή περιβάλλοντος — όχι από αίτημα χρήστη)
let cache: { raw: string; map: Record<string, string> } | null = null;
export function modelMap(env: string | undefined = process.env.HYPERADAR_MODEL_MAP): Record<string, string> {
  const raw = env ?? '';
  if (cache && cache.raw === raw) return cache.map;
  let map: Record<string, string> = {};
  try { const j = raw ? JSON.parse(raw) : {}; if (j && typeof j === 'object') for (const [k, v] of Object.entries(j)) if (typeof v === 'string' && /^[\w.\-:]+$/.test(v) && /^[\w.\-:]+$/.test(k)) map[k] = v; } catch { map = {}; }
  cache = { raw, map };
  return map;
}
export const mapModel = (name: string, map = modelMap()) => (name && map[name] ? map[name] : name);

// Ποιες λειτουργίες θα σταματήσουν και πότε (για admin + ειδοποίηση) — με την αντιστοίχιση εφαρμοσμένη
export function deprecationReport(now: string, env: Record<string, string | undefined> = process.env as any, withinDays = 60) {
  const map = modelMap(env.HYPERADAR_MODEL_MAP);
  const t = new Date(now).getTime();
  return FUNCTIONS.map((f) => {
    const configured = (env[f.env] || f.def).split(',')[0].trim();
    const effective = mapModel(configured, map);
    const info = MODEL_INFO[effective];
    const days = info?.shutdown ? Math.ceil((new Date(info.shutdown).getTime() - t) / 864e5) : null;
    const risk = info?.status === 'shutdown' || (days != null && days <= 0) ? 'stopped' : days != null && days <= withinDays ? 'soon' : 'ok';
    return { fn: f.fn, label: f.label, env: f.env, configured, effective, shutdown: info?.shutdown ?? null, days_left: days, replacement: info?.replacement ?? null, risk };
  });
}
