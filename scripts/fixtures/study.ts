// Δοκιμαστικές έρευνες για τα τεστ της Φάσης 3 (χωρίς AI). Ίδιο σχήμα με studies.results (runSurvey / deepFinalize).
// 1) «coffee»: ρεαλιστική έρευνα 12 ερωτήσεων με ΟΛΑ τα είδη (μετρημένα, εκτιμήσεις, ομάδες, φύλο, χρονική σειρά, χοάνη, grid, ανοιχτή, αριθμητική, A/B)
// 2) bigStudy(100): 100 ερωτήσεις × 5.000 προφίλ για κλίμακα Strategic Research
let seed = 11;
const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const r1 = (x: number) => Math.round(x * 10) / 10;
function norm(v: number[]) { const s = v.reduce((a, b) => a + b, 0); const o = v.map((x) => r1((x / s) * 100)); o[0] = r1(o[0] + 100 - o.reduce((a, b) => a + b, 0)); return o; }
const LIK = ['Καθόλου', 'Λίγο', 'Μέτρια', 'Αρκετά', 'Πολύ'];
const AGES = ['<25', '25–39', '40–54', '55+'];
const dist = (labels: string[], w: number[]) => labels.map((label, i) => ({ label, pct: norm(w)[i] }));
const byAge = (labels: string[], w: number[], tilt: number[]) => Object.fromEntries(AGES.map((g, k) => [g, dist(labels, w.map((x, j) => x * (j >= labels.length - 2 ? tilt[k] : 1)))]));

export function coffeeStudy(o: { variant?: 'A' | 'B'; audience?: string | null; engine?: string; as_of?: string | null } = {}) {
  const v = o.variant === 'B' ? 1.15 : 1;
  const results: any[] = [
    { id: 'q1', text: 'Πόσο συχνά πίνεις καφέ εκτός σπιτιού;', type: 'single', kind: 'measured', options: ['Καθημερινά', 'Μερικές φορές την εβδομάδα', 'Σπάνια', 'Ποτέ'],
      distribution: dist(['Καθημερινά', 'Μερικές φορές την εβδομάδα', 'Σπάνια', 'Ποτέ'], [31, 28, 26, 15]),
      by_age: byAge(['Καθημερινά', 'Μερικές φορές την εβδομάδα', 'Σπάνια', 'Ποτέ'], [31, 28, 26, 15], [1, 1, 1, 1]), by_sex: { 'Άνδρες': dist(['Καθημερινά', 'Μερικές φορές την εβδομάδα', 'Σπάνια', 'Ποτέ'], [34, 27, 25, 14]), 'Γυναίκες': dist(['Καθημερινά', 'Μερικές φορές την εβδομάδα', 'Σπάνια', 'Ποτέ'], [28, 29, 27, 16]) },
      trend: [{ period: '2015–2017', pct: 24.1 }, { period: '2018–2020', pct: 26.3 }, { period: '2021–2023', pct: 29.8 }, { period: '2024–2025', pct: 31.2 }] },
    { id: 'q2', text: 'Γνωρίζεις υπηρεσίες συνδρομής καφέ;', type: 'binary', kind: 'estimate', evidence: 'indirect', funnel_stage: 'awareness', options: ['Ναι', 'Όχι'],
      distribution: dist(['Ναι', 'Όχι'], [38, 62]), by_age: Object.fromEntries(AGES.map((g, k) => [g, dist(['Ναι', 'Όχι'], [52 - k * 8, 48 + k * 8])])) },
    { id: 'q3', text: 'Πόσο σε ενδιαφέρει μια μηνιαία συνδρομή καφέ από τοπικό καφεκοπτείο;', type: 'likert', kind: 'estimate', evidence: 'direct', funnel_stage: 'interest', options: LIK,
      distribution: dist(LIK, [12, 14, 24, 28 * v, 22 * v]), by_age: byAge(LIK, [12, 14, 24, 28, 22], [1.5, 1.25, 0.9, 0.55]), by_sex: { 'Άνδρες': dist(LIK, [13, 15, 24, 27, 21]), 'Γυναίκες': dist(LIK, [11, 13, 24, 29, 23]) } },
    { id: 'q4', text: 'Πόσο πιθανό είναι να γραφτείς σε μια τέτοια συνδρομή τους επόμενους 3 μήνες;', type: 'likert', kind: 'estimate', evidence: 'none', funnel_stage: 'intent',
      options: ['Σίγουρα όχι', 'Μάλλον όχι', 'Ίσως', 'Μάλλον ναι', 'Σίγουρα ναι'], distribution: dist(['Σίγουρα όχι', 'Μάλλον όχι', 'Ίσως', 'Μάλλον ναι', 'Σίγουρα ναι'], [22, 24, 31, 16, 7]),
      by_age: byAge(['Σίγουρα όχι', 'Μάλλον όχι', 'Ίσως', 'Μάλλον ναι', 'Σίγουρα ναι'], [22, 24, 31, 16, 7], [1.6, 1.2, 0.8, 0.5]) },
    { id: 'q5', text: 'Ποια μηνιαία τιμή θεωρείς λογική για 1 κιλό καφέ με παράδοση;', type: 'single', kind: 'estimate', evidence: 'indirect', options: ['Έως 15€', '15–20€', '20–25€', 'Πάνω από 25€'],
      distribution: dist(['Έως 15€', '15–20€', '20–25€', 'Πάνω από 25€'], [34, 37, 20, 9]), by_age: byAge(['Έως 15€', '15–20€', '20–25€', 'Πάνω από 25€'], [34, 37, 20, 9], [0.8, 1.2, 1.1, 0.9]) },
    { id: 'q6', text: 'Πόσο σημαντικά είναι τα παρακάτω όταν διαλέγεις καφέ;', type: 'grid', kind: 'estimate', evidence: 'none', options: LIK, rows: ['Γεύση', 'Τιμή', 'Τοπικό προϊόν', 'Βιωσιμότητα'],
      grid: [{ row: 'Γεύση', t2b: 81.4, mean: 4.3 }, { row: 'Τιμή', t2b: 69.2, mean: 3.9 }, { row: 'Τοπικό προϊόν', t2b: 44.7, mean: 3.2 }, { row: 'Βιωσιμότητα', t2b: 38.1, mean: 3.0 }] },
    { id: 'q7', text: 'Τι θα σε έκανε να δοκιμάσεις μια συνδρομή καφέ;', type: 'open', kind: 'estimate', evidence: 'none',
      themes: [{ theme: 'Δωρεάν πρώτη παράδοση', pct: 27.4 }, { theme: 'Χαμηλότερη τιμή από το σούπερ μάρκετ', pct: 21.9 }, { theme: 'Ευελιξία ακύρωσης', pct: 17.2 }, { theme: 'Φρέσκος καβουρδισμένος καφές', pct: 12.6 }], none_pct: 20.9 },
    { id: 'q8', text: 'Πόσα € ξοδεύεις τον μήνα σε καφέ για το σπίτι;', type: 'numeric', kind: 'estimate', evidence: 'indirect', numeric: { median: 18, p25: 11, p75: 27, unit: '€' },
      distribution: dist(['0–10€', '10–20€', '20–30€', '30€+'], [24, 33, 26, 17]) },
    { id: 'q9', text: 'Θα σύστηνες μια τέτοια υπηρεσία σε φίλο;', type: 'likert', kind: 'estimate', evidence: 'none', funnel_stage: 'purchase', options: LIK, distribution: dist(LIK, [15, 17, 29, 24, 15]) },
    { id: 'q10', text: 'Πόσο ικανοποιημένος/η είσαι από τον καφέ που αγοράζεις σήμερα;', type: 'likert', kind: 'measured', options: LIK, distribution: dist(LIK, [6, 11, 27, 35, 21]) },
    { id: 'q11', text: 'Πώς θα προτιμούσες να πληρώνεις;', type: 'single', kind: 'estimate', evidence: 'direct', options: ['Μηνιαία συνδρομή', 'Ανά παραγγελία', 'Προπληρωμένο πακέτο', 'Δεν με ενδιαφέρει'],
      distribution: dist(['Μηνιαία συνδρομή', 'Ανά παραγγελία', 'Προπληρωμένο πακέτο', 'Δεν με ενδιαφέρει'], [23.6, 31.2, 13.7, 31.5]) },
    { id: 'q12', text: 'Ποιο κανάλι θα χρησιμοποιούσες για την παραγγελία;', type: 'single', kind: 'hypothesis', options: ['Εφαρμογή', 'Ιστοσελίδα', 'Τηλέφωνο'] }
  ];
  const funnel = [
    { stage: 'Γνώση / χρήση', pct: results[1].distribution[0].pct, question: results[1].text, kind: 'estimate' },
    { stage: 'Ενδιαφέρον', pct: r1(results[2].distribution[3].pct + results[2].distribution[4].pct), question: results[2].text, kind: 'estimate' },
    { stage: 'Πρόθεση', pct: r1(results[3].distribution[3].pct + results[3].distribution[4].pct), question: results[3].text, kind: 'estimate' },
    { stage: 'Αγορά / σύσταση', pct: r1(results[8].distribution[3].pct + results[8].distribution[4].pct), question: results[8].text, kind: 'estimate' }
  ];
  return {
    id: crypto.randomUUID(), title: 'Συνδρομή καφέ από τοπικό καφεκοπτείο', research_type: 'plus', engine_version: o.engine ?? '2027.1', created_at: '2027-03-02T10:00:00Z', status: 'completed',
    brief: 'Είμαι ιδιοκτήτης καφεκοπτείου στη Θεσσαλονίκη. Θέλω να μάθω αν αξίζει να ξεκινήσω μηνιαία συνδρομή καφέ με παράδοση στο σπίτι, σε ποια τιμή και σε ποιους να απευθυνθώ.',
    goal: 'Απόφαση για λανσάρισμα συνδρομής καφέ',
    results: {
      sample: { n: 1000, region: 'Θεσσαλονίκη', sex: 'Όλα τα φύλα', ages: [], audience: o.audience ?? null, as_of: o.as_of ?? null, years: [2015, 2025] },
      results, age_groups: AGES, funnel,
      ab: { verdict_label: 'Προβάδισμα της Α', margin: 6.4, variants: [{ key: 'A', name: 'Φρέσκος καφές κάθε μήνα', preference: 53.2, appeal_t2b: 51.7, intent_t2b: 24.9 }, { key: 'B', name: 'Ο καφές της γειτονιάς σου', preference: 46.8, appeal_t2b: 47.3, intent_t2b: 21.2 }] },
      market_ctx: { cpi_coffee: 'x' }, confidence: 62, confidence_label: 'Καλή'
    },
    qc: { items: [{ sev: 'warn', code: 'scale_skew', q: 'q9', msg: 'internal' }] }
  };
}

export function bigStudy(nq = 100, n = 5000) {
  const results: any[] = [];
  for (let k = 0; k < nq; k++) {
    const t = ['single', 'likert', 'binary', 'likert'][k % 4];
    const options = t === 'binary' ? ['Ναι', 'Όχι'] : t === 'likert' ? LIK : ['Α', 'Β', 'Γ', 'Δ'].map((x) => `Επιλογή ${x}`);
    const w = options.map(() => 5 + R() * 40);
    results.push({ id: 'q' + (k + 1), text: `Ερώτηση ${k + 1} για τη στρατηγική της εταιρείας`, type: t, kind: k % 7 === 0 ? 'measured' : 'estimate', evidence: ['direct', 'indirect', 'none'][k % 3], options,
      distribution: dist(options, w), by_age: byAge(options, w, [1.4, 1.1, 0.9, 0.7]), by_sex: { 'Άνδρες': dist(options, w.map((x, j) => x * (j === 0 ? 1.1 : 1))), 'Γυναίκες': dist(options, w) } });
  }
  return { id: crypto.randomUUID(), title: 'Strategic 100', research_type: 'strategic', engine_version: '2027.1', created_at: '2027-03-05T10:00:00Z', status: 'completed', brief: 'Στρατηγική επέκτασης αλυσίδας λιανικής σε νέες πόλεις.', goal: null,
    results: { sample: { n, region: 'Πανελλαδικά', sex: 'Όλα τα φύλα', ages: [], audience: null, years: [2015, 2025] }, results, age_groups: AGES, funnel: null, confidence_label: 'Κατευθυντική' }, qc: null };
}
