// HYPERADAR 2027 — Δεδομένα ΠΑΡΟΥΣΙΑΣΗΣ της σελίδας τιμών, υπολογισμένα από τον κατάλογο (plans2027.ts).
// Δεν ορίζει νέες τιμές, παροχές ή κανόνες: μόνο οργανώνει τα συμφωνημένα (CARDS / CATALOG / RESEARCH_TYPES) για ευανάγνωστη προβολή.
import { CATALOG, RESEARCH_TYPES, type PlanId } from './plans2027';

export type Period = 'month' | 'semester' | 'year';
export const PERIOD_MONTHS: Record<Period, number> = { month: 1, semester: 6, year: 12 };

// Πραγματική χρέωση περιόδου, μηνιαία αξία και εξοικονόμηση έναντι μηνιαίας — από τις τιμές του καταλόγου
export function periodPrice(id: PlanId, period: Period) {
  const p = CATALOG[id].prices as Record<string, number | undefined>;
  const charge = p[period]; const month = p.month;
  if (charge == null || month == null) return null;
  const months = PERIOD_MONTHS[period];
  const perMonth = Math.round((charge / months) * 100) / 100;
  const saving = Math.round((month * months - charge) * 100) / 100;
  const savingPct = months > 1 ? Math.round((saving / (month * months)) * 100) : 0;
  return { charge, months, perMonth, saving, savingPct, monthly: month };
}

// Ενδεικτικοί συνδυασμοί ερευνών ανά πακέτο: ο κώδικας συμπληρώνει τα υπόλοιπα credits με Basic,
// ώστε το άθροισμα να είναι ΑΚΡΙΒΩΣ τα μηνιαία credits και να χρησιμοποιούνται μόνο τύποι που περιλαμβάνει το πακέτο.
type Mix = Partial<Record<'basic' | 'plus' | 'deep' | 'strategic', number>>;
const RECIPES: Partial<Record<PlanId, Mix[]>> = {
  starter: [{}, { plus: 10 }, { plus: 6 }],
  pro: [{}, { deep: 12 }, { deep: 4, plus: 22 }],
  business: [{ strategic: 10 }, { strategic: 5, deep: 12 }, { deep: 20, plus: 13 }]
};
export function creditMixes(id: PlanId) {
  const plan = CATALOG[id]; const total = plan.credits_month ?? 0;
  return (RECIPES[id] ?? []).map((r) => {
    const used = (['plus', 'deep', 'strategic'] as const).reduce((s, t) => s + (r[t] ?? 0) * (RESEARCH_TYPES[t].credits ?? 0), 0);
    const basic = total - used;
    const mix: Mix = { ...r, basic: basic > 0 ? basic : undefined };
    const ok = basic >= 0 && (Object.keys(mix) as (keyof Mix)[]).every((t) => !mix[t] || plan.types.indexOf(t) >= 0);
    const parts = (['strategic', 'deep', 'plus', 'basic'] as const).filter((t) => (mix[t] ?? 0) > 0).map((t) => ({ type: t, count: mix[t]!, credits: mix[t]! * (RESEARCH_TYPES[t].credits ?? 0) }));
    return { ok, total, parts };
  }).filter((m) => m.ok && m.parts.reduce((s, p) => s + p.credits, 0) === total);
}

// Οι σημαντικότερες παροχές της πρώτης όψης κάθε κάρτας: δείκτες στις συμφωνημένες παροχές (CARDS[id].features), αυτούσιες
export const HIGHLIGHTS: Partial<Record<PlanId, number[]>> = {
  // πρώτα ό,τι παίρνεις και τι σε βοηθά να αποφασίσεις· τα τεχνικά όρια (ερωτήσεις/προφίλ) μένουν στις «Όλες οι παροχές» και στη σύγκριση
  one: [0, 7, 3], explore: [0, 7, 4], launch: [0, 1, 9, 8], growth: [0, 1, 7, 9],
  starter: [0, 5, 7, 9], pro: [0, 9, 6, 11], business: [0, 15, 9, 20], enterprise: [0, 1, 2, 3]
};

export const TYPE_LABEL: Record<string, string> = { quick: 'Quick', basic: 'Basic', plus: 'Plus', deep: 'Deep', strategic: 'Strategic' };

// Συγκριτικός πίνακας σε 7 ομάδες. Κάθε κελί προκύπτει από τον κατάλογο ή από τις συμφωνημένες παροχές των καρτών.
type Cell = string | boolean;
export type CmpRow = { label: string; note?: string; get: (id: PlanId) => Cell };
export type CmpGroup = { title: string; rows: CmpRow[] };
const has = (id: PlanId, ids: PlanId[]) => ids.indexOf(id) >= 0;
const maxType = (id: PlanId) => { const ts = CATALOG[id].types; return ts[ts.length - 1] as keyof typeof RESEARCH_TYPES; };
const PREPAID_RESEARCH: Partial<Record<PlanId, string>> = { one: '1 Quick', explore: '4 Basic', launch: '3 Basic + 1 Plus', growth: '6 Basic + 3 Plus' };
const SUBS: PlanId[] = ['starter', 'pro', 'business', 'enterprise'];
export const COMPARE: CmpGroup[] = [
  { title: 'Ερευνητικές δυνατότητες', rows: [
    { label: 'Έρευνες που περιλαμβάνονται', get: (id) => PREPAID_RESEARCH[id] ?? (CATALOG[id].credits_month ? `${CATALOG[id].credits_month} credits κάθε μήνα` : 'Εξατομικευμένα credits') },
    { label: 'Τύποι έρευνας', get: (id) => CATALOG[id].types.map((t) => TYPE_LABEL[t]).join(', ') },
    { label: 'Μέγιστες ερωτήσεις ανά έρευνα', get: (id) => String(RESEARCH_TYPES[maxType(id)].max_q) },
    { label: 'Μέγιστα συνθετικά προφίλ', get: (id) => RESEARCH_TYPES[maxType(id)].max_n.toLocaleString('el-GR') },
    { label: 'Επιλογή κοινού-στόχου και δημογραφικά φίλτρα', get: () => true },
    { label: 'Διασταυρώσεις δεδομένων', get: (id) => (has(id, ['pro', 'business', 'enterprise']) ? 'Προηγμένες' : 'Δημογραφικές') },
    { label: 'A/B Testing', get: (id) => (CATALOG[id].ab.max_variants ? `Έως ${CATALOG[id].ab.max_variants} εκδοχές` : false) }
  ] },
  { title: 'Hyperadar Intelligence', rows: [
    { label: 'Insights', get: (id) => (id === 'one' ? 'Βασικά συμπεράσματα' : id === 'explore' ? 'Αναλυτικά, με προτεινόμενες ενέργειες' : true) },
    { label: 'Advisor', get: (id) => ({ launch: 'Έκθεση + 3 μηνύματα στην Plus', growth: 'Έκθεση + 5 μηνύματα ανά Plus', starter: 'Έκθεση + 30 μηνύματα/μήνα', pro: 'Πλήρης', business: 'Πλήρης', enterprise: 'Πλήρης' } as Partial<Record<PlanId, string>>)[id] ?? false },
    { label: 'Συγκριτικές αναλύσεις', get: (id) => (has(id, ['pro', 'business']) ? '3/μήνα, έως 3 έρευνες' : id === 'enterprise' ? 'Κατά συμφωνία' : false) },
    { label: 'Strategic Intelligence', get: (id) => (id === 'business' ? '10/μήνα, έως 10 έρευνες' : id === 'enterprise' ? 'Κατά συμφωνία' : false) },
    { label: 'Executive reports', get: (id) => has(id, ['business', 'enterprise']) }
  ] },
  { title: 'Personas', rows: [
    { label: 'Synthetic Personas (συνθετικά πρόσωπα)', get: (id) => has(id, ['pro', 'business', 'enterprise']) },
    { label: 'Νέα συνθετικά πρόσωπα ανά μήνα', get: (id) => (id === 'pro' ? '20' : id === 'business' ? '60' : id === 'enterprise' ? 'Κατά συμφωνία' : false) },
    { label: 'Κοινό υπόλοιπο μηνυμάτων Advisor & Personas', note: 'μήνυμα 1 μονάδα · φωτογραφία 3 · ερωτηματολόγιο 2', get: (id) => (id === 'pro' ? '100/μήνα' : id === 'business' ? '250/μήνα' : id === 'enterprise' ? 'Κατά συμφωνία' : false) }
  ] },
  { title: 'Εξαγωγές', rows: [
    { label: 'Αναφορές PDF', get: () => true },
    { label: 'Συγκεντρωτικά δεδομένα CSV', get: (id) => CATALOG[id].exports.indexOf('csv_agg') >= 0 },
    { label: 'Ατομικά δεδομένα ανά ερωτώμενο (CSV για Excel, SPSS)', get: (id) => CATALOG[id].exports.indexOf('spss') >= 0 },
    { label: 'White-label εταιρικές αναφορές', get: (id) => CATALOG[id].exports.indexOf('white_label') >= 0 }
  ] },
  { title: 'Εταιρική συνεργασία', rows: [
    { label: 'Χρήστες', get: (id) => (CATALOG[id].users === 'custom' ? 'Εξατομικευμένος αριθμός' : String(CATALOG[id].users)) },
    { label: 'Κοινόχρηστος χώρος και ρόλοι', get: (id) => (id === 'pro' ? 'Κάτοχος και Ερευνητές' : has(id, ['business', 'enterprise']) ? 'Εταιρικό workspace, 4 ρόλοι' : false) },
    { label: 'Εταιρικά δεδομένα και μνήμη', note: 'PDF, Word, Excel, CSV', get: (id) => has(id, ['business', 'enterprise']) }
  ] },
  { title: 'Αποθήκευση και οργάνωση', rows: [
    { label: 'My Hyperadar Studio', get: () => true },
    { label: 'Διατήρηση ερευνών', get: (id) => (CATALOG[id].family === 'prepaid' ? '12 μήνες από την ολοκλήρωση' : id === 'enterprise' ? 'Κατά τη σύμβαση' : 'Όσο η συνδρομή + 12 μήνες') },
    { label: 'Φάκελοι, projects, αποθηκευμένα κοινά', get: (id) => CATALOG[id].studio.folders }
  ] },
  { title: 'Υποστήριξη', rows: [
    { label: 'Υποστήριξη', get: (id) => (id === 'business' ? 'Με προτεραιότητα' : id === 'enterprise' ? 'Κατά συμφωνία' : 'Μέσω email') },
    { label: 'Διάρκεια', get: (id) => (CATALOG[id].family === 'prepaid' ? '30 ημέρες, χωρίς ανανέωση' : id === 'enterprise' ? 'Ετήσια σύμβαση' : 'Ανανεώνεται· ακύρωση όποτε θέλεις') }
  ] }
];
export const PREPAID_IDS: PlanId[] = ['one', 'explore', 'launch', 'growth'];
export const SUB_IDS: PlanId[] = SUBS;
