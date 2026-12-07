// Τεστ ελέγχου ποιότητας (qc.ts) + εισαγωγής: οδηγίες ≠ επιλογές, διάμεσος από κατανομή, ομάδες ↔ σύνολο, «Κανένα»,
// σχέσεις συνέπειας (ψεύτικο AI — καμία χρεώσιμη κλήση), τεκμηρίωση.
// Τρέξιμο: npx esbuild scripts/test-qc.ts --bundle --platform=node --outfile=/tmp/tq.js && node /tmp/tq.js
import { sourceOf, isInstructionOption, checkBlock, codeBlocks } from '../lib/hyperadar/importer';
import { numericFromBuckets, codeFixAndCheck, harmonizeGroups, consistencyCheck, applyEvidence, evidenceMap, confidenceOf } from '../lib/hyperadar/qc';
let fails = 0; const ok = (c: any, m: string) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
// 1) εισαγωγή: οδηγία μετά τις επιλογές
const txt = `Q24. Ποιος είναι ο σημαντικότερος λόγος;
- Τιμή
- Κανένας

Q25. Ποιο είναι το μέγιστο μηνιαίο ποσό που θα μπορούσατε να διαθέσετε;
- 0€
- 1–15€
- 16–29€
- 1.000€ και άνω

Γεωγραφική κάλυψη: Ελλάδα.
Δείγμα: 700 επαγγελματίες`;
const cb = codeBlocks('Q1. Ποια είναι η ιδιότητά σας;\n- Α\n- Β\n\n' + txt.replace('Q24', 'Q2').replace('Q25', 'Q3'));
const last = cb!.blocks[cb!.blocks.length - 1];
const so = sourceOf(last.text);
ok(so.options.length === 4 && !so.options.some((o) => /Γεωγρ|Δείγμα/.test(o)), 'Q25: οι οδηγίες δεν μπαίνουν στις επιλογές ' + JSON.stringify(so.options));
const unmarked = sourceOf('Πόσο συχνά;\n- Καθημερινά\nΕβδομαδιαία\nΜηνιαία');
ok(unmarked.options.length === 3, 'γραμμές χωρίς σήμανση αμέσως μετά από επιλογές μένουν επιλογές ' + JSON.stringify(unmarked.options));
const ck = checkBlock(last, [{ text: 'Ποιο είναι το μέγιστο μηνιαίο ποσό;', type: 'single', options: ['0€', '1–15€', '16–29€', '1.000€ και άνω', 'Γεωγραφική κάλυψη: Ελλάδα.'] }], []);
ok(!ck.questions[0].options.some((o: string) => /Γεωγρ/.test(o)), 'checkBlock: η οδηγία του AI αφαιρείται');
for (const [s, want] of [['Γεωγραφική κάλυψη: Ελλάδα.', true], ['Δείγμα: 700', true], ['Σημείωση προς ερευνητή: διάβασε δυνατά', true], ['ΤΕΛΟΣ ΕΡΩΤΗΜΑΤΟΛΟΓΙΟΥ', true], ['Ελλάδα', false], ['Δεν θα αγόραζα', false], ['Κοινό ταμείο', false], ['Τιμή: χαμηλή', false], ['Starter 99€/μήνα', false]] as [string, boolean][])
  ok(isInstructionOption(s) === want, `isInstructionOption(${s}) = ${want}`);
// 2) διάμεσος από την κατανομή
const nb = numericFromBuckets([{ label: '5–10 €', pct: 28.4 }, { label: '10–15 €', pct: 34.7 }, { label: '15–20 €', pct: 22.1 }, { label: '20–30 €', pct: 10.3 }, { label: '30+ €', pct: 4.5 }]);
ok(nb && Math.abs(nb.median - 13.11) < 0.05 && nb.p25 < nb.median && nb.median < nb.p75, 'διάμεσος από διαστήματα ' + JSON.stringify(nb));
ok(numericFromBuckets([{ label: 'έως 5 €', pct: 50 }, { label: '5–10 €', pct: 50 }])!.median === 5, 'έως 5 → 0–5');
ok(numericFromBuckets([{ label: 'φθηνό', pct: 50 }, { label: 'ακριβό', pct: 50 }]) === null, 'μη αριθμητικές ετικέτες → null');
// 3) κώδικας: διορθώσεις + έλεγχοι
const R: any[] = [
  { id: 'q1', text: 'Τι χρησιμοποιείτε;', type: 'multi', kind: 'estimate', options: ['Α', 'Β', 'Κανένα'], distribution: [{ label: 'Α', pct: 80 }, { label: 'Β', pct: 40 }, { label: 'Κανένα', pct: 30 }] },
  { id: 'q2', text: 'Πόσο;', type: 'likert', kind: 'estimate', options: ['1', '2', '3'], distribution: [{ label: '1', pct: 30 }, { label: '2', pct: 30 }, { label: '3', pct: 45 }],
    by_age: { '<25': [{ label: '1', pct: 10 }, { label: '2', pct: 20 }, { label: '3', pct: 70 }], '25–39': [{ label: '1', pct: 10 }, { label: '2', pct: 20 }, { label: '3', pct: 70 }], '40–54': [{ label: '1', pct: 15 }, { label: '2', pct: 25 }, { label: '3', pct: 60 }], '55+': [{ label: '1', pct: 20 }, { label: '2', pct: 25 }, { label: '3', pct: 55 }] } },
  { id: 'q3', text: 'Τιμή;', type: 'numeric', kind: 'estimate', numeric: { median: 15, p25: 10, p75: 20, unit: '€' }, distribution: [{ label: '5–10 €', pct: 28.4 }, { label: '10–15 €', pct: 34.7 }, { label: '15–20 €', pct: 22.1 }, { label: '20–30 €', pct: 10.3 }, { label: '30+ €', pct: 4.5 }] },
  { id: 'q4', text: 'Ποσό;', type: 'single', kind: 'estimate', options: ['0€', '1–15€', 'Γεωγραφική κάλυψη: Ελλάδα.'], distribution: [{ label: '0€', pct: 40 }, { label: '1–15€', pct: 60 }, { label: 'Γεωγραφική κάλυψη: Ελλάδα.', pct: 0 }] }
];
const items = codeFixAndCheck(R);
console.log(items.map((x) => `${x.sev} ${x.code} ${x.q}: ${x.msg}`).join('\n'));
ok(R[0].distribution[0].pct <= 71, 'multi: «Κανένα» 30% → καμία άλλη πάνω από 71%');
ok(Math.abs(R[1].distribution.reduce((a: number, d: any) => a + d.pct, 0) - 100) < 0.3, 'άθροισμα 105 → 100');
const W: any = { '<25': 0.09, '25–39': 0.23, '40–54': 0.28, '55+': 0.4 };
const avg3 = Object.keys(R[1].by_age).reduce((a, l) => a + W[l] * R[1].by_age[l][2].pct, 0);
ok(Math.abs(avg3 - R[1].distribution[2].pct) < 1, `ομάδες ηλικίας ↔ σύνολο: ${avg3.toFixed(1)} vs ${R[1].distribution[2].pct}`);
ok(R[1].by_age['<25'][2].pct > R[1].by_age['55+'][2].pct, 'οι διαφορές ανάμεσα στις ομάδες μένουν');
ok(Math.abs(R[2].numeric.median - 13.11) < 0.05, 'αριθμητική: διάμεσος ξαναϋπολογίστηκε από την κατανομή');
ok(R[3].options.length === 2 && R[3].distribution.length === 2, 'οδηγία στα αποτελέσματα αφαιρείται');
// 4) συνέπεια: η AI ορίζει σχέσεις, ο ΚΩΔΙΚΑΣ κρίνει & διορθώνει
const L5 = ['Κ', 'Μα', 'Ο', 'Μπ', 'Π'];
const mk = (id: string, text: string, v: number[]) => ({ id, text, type: 'likert', kind: 'estimate', options: L5, distribution: L5.map((l, k) => ({ label: l, pct: v[k] })) });
const P: any[] = [mk('p1', 'Θα αγοράζατε στα 99€ τον μήνα;', [20, 20, 18, 26, 16]), mk('p2', 'Θα αγοράζατε στα 290€ τον μήνα;', [30, 25, 25, 13, 7]), mk('p3', 'Θα αγοράζατε στα 499€ τον μήνα;', [25, 25, 25.8, 15, 9.2]),
  { id: 'b', text: 'Προϋπολογισμός', type: 'single', kind: 'estimate', options: ['0€', '1–99€', '100–499€', '500€ και άνω'], distribution: [{ label: '0€', pct: 30 }, { label: '1–99€', pct: 50 }, { label: '100–499€', pct: 18.9 }, { label: '500€ και άνω', pct: 1.1 }] }];
(globalThis as any).__mock = { relations: [{ a: 'Q3', a_opts: [3, 4], b: 'Q4', b_opts: [2, 3], k: 3, why: 'πρόθεση 499 ↔ budget (το AI έβαλε και το 100–499)' }, { a: 'Q1', a_opts: [3, 4], b: 'Q4', b_opts: [1, 2, 3], k: 3, why: 'πρόθεση 99 ↔ budget' }] };
(async () => {
  const ch = await consistencyCheck(P, 'x', 'm', 30000, async () => (globalThis as any).__mock);
  console.log(ch.map((c) => `${c.verdict} ${c.a}->${c.b} ${c.note} ${c.fix ? c.fix.from + '→' + c.fix.to : ''}`).join('\n'));
  const t2 = (r: any) => r.distribution[3].pct + r.distribution[4].pct;
  ok(t2(P[2]) <= t2(P[1]) + 0.6, `κλίμακα τιμών: 499€ (${t2(P[2]).toFixed(1)}) ≤ 290€ (${t2(P[1]).toFixed(1)})`);
  ok(t2(P[2]) <= 3 * 1.1 + 3 + 0.1 || t2(P[2]) >= 24.2 * 0.3 - 0.1, `499€ ↔ budget 500+: ${t2(P[2]).toFixed(1)}`);
  ok(Math.abs(t2(P[0]) - 42) < 0.01, '99€ ΔΕΝ πειράζεται (μέσα στο ανθρώπινο όριο)');
  ok(ch.some((c) => c.verdict === 'human' || c.verdict === 'ok'), 'σχέση μέσα στο όριο → όχι διόρθωση');
  ok(Math.abs(P[2].distribution.reduce((a: number, d: any) => a + d.pct, 0) - 100) < 0.3, 'μετά τη διόρθωση άθροισμα 100');
  // 4β) ΟΧΙ ψευδής «ίδια προσφορά σε άλλη τιμή» (δοκιμή 100 ερωτήσεων 7/12): άλλη ερώτηση, άλλη εκδοχή, δεκαδικές τιμές
  const X: any[] = [mk('x1', 'Πόσο πιστευτή σου φαίνεται η υπόσχεση «specialty καφές στα 2,20€»;', [10, 15, 25, 30, 20]), mk('x2', 'Πόσο σε ενδιαφέρει μια έκδοση με 1,90€ αλλά χωρίς εφαρμογή και πόντους;', [20, 25, 30, 15, 10])];
  const cx = await consistencyCheck(X, 'x', 'm', 30000, async () => ({ relations: [] }));
  ok(!cx.some((c) => c.fix) && Math.abs(X[0].distribution[3].pct - 30) < 0.01, 'διαφορετικές ερωτήσεις με τιμές (2,20€ / 1,90€) ΔΕΝ «διορθώνονται» ως κλίμακα τιμών');
  const Y: any[] = [mk('y1', 'Θα αγόραζες τον καφέ στα 2,20€;', [20, 20, 20, 25, 15]), mk('y2', 'Θα αγόραζες τον καφέ στα 2,80€;', [15, 15, 20, 30, 20])];
  await consistencyCheck(Y, 'x', 'm', 30000, async () => ({ relations: [] }));
  const ty = (r: any) => r.distribution[3].pct + r.distribution[4].pct;
  ok(ty(Y[1]) <= ty(Y[0]) + 0.6, `ίδια προσφορά με δεκαδικές τιμές: 2,80€ (${ty(Y[1]).toFixed(1)}) ≤ 2,20€ (${ty(Y[0]).toFixed(1)})`);
  // 4γ) συνολική τεκμηρίωση από την πραγματική τεκμηρίωση ανά ερώτηση (όχι από τη «σιγουριά» του μοντέλου)
  const many = (n: number, ev: string) => Array.from({ length: n }, () => ({ kind: 'estimate', confidence: 'μέτρια', evidence: ev }));
  ok(confidenceOf([...many(93, 'none'), ...many(3, 'direct'), ...many(4, 'indirect')], 3).label === 'Κατευθυντική', '93/100 μόνο-μοντέλο → «Κατευθυντική» (όχι «Ισχυρή»)');
  ok(confidenceOf(Array.from({ length: 10 }, () => ({ kind: 'measured' })), 2).label === 'Ισχυρή' && confidenceOf([...many(5, 'direct'), ...many(5, 'none')], 1).label === 'Καλή', 'μετρημένα → «Ισχυρή» · μισά άμεσα → «Καλή»');
  // 5) τεκμηρίωση
  const res: any[] = [{ id: 'a', kind: 'estimate', confidence: 'μέτρια', rationale: 'βάσει δημοσιευμένων στοιχείων' }, { id: 'b', kind: 'estimate' }, { id: 'c', kind: 'estimate', evidence: 'direct' }];
  applyEvidence(res, evidenceMap([{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], { covered: ['b'] }, { internal: [] }));
  ok(res[0].evidence === 'none' && res[0].source_label === 'Synthetic · Hyperadar' && !/δημοσιευμ/.test(res[0].rationale), '«μέτρια» σιγουριά χωρίς στήριγμα → Synthetic (κατευθυντικό) + τίμιο «πού στηρίζεται»');
  ok(res[1].evidence === 'indirect' && res[2].evidence === 'direct', 'βιβλιοθήκη → έμμεσο · κούμπωμα → τεκμηριωμένο');
  console.log(fails ? `\n${fails} ΑΠΟΤΥΧΙΕΣ` : '\nΟΛΑ ΟΚ');
})();
