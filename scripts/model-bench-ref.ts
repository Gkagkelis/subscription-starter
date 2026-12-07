// Δεδομένα αναφοράς για την αξιολόγηση μοντέλων (D-038): ΠΡΑΓΜΑΤΙΚΕΣ κατανομές από το πάνελ 74.503 ερωτώμενων (κώδικας, όχι AI)
import { ask, VALUE_LABELS } from '../lib/hyperadar/engine';
import fs from 'fs';
const AG: Record<number, string> = { 1: '<25', 2: '25–39', 3: '40–54', 4: '55+' };
const SET2 = process.env.SET === '2'; const SET3 = process.env.SET === '3';
const QS = SET3 ? [
  { id: 'R1', var: 'bills', text: 'Τους τελευταίους 12 μήνες, πόσο συχνά δυσκολευτήκατε να πληρώσετε τους λογαριασμούς σας στο τέλος του μήνα;' },
  { id: 'R2', var: 'economy', text: 'Πώς θα χαρακτηρίζατε τη σημερινή κατάσταση της ελληνικής οικονομίας;' },
  { id: 'R3', var: 'voice_gr', text: 'Πόσο συμφωνείτε με τη φράση «Η φωνή μου μετράει στην Ελλάδα»;' },
  { id: 'R4', var: 'eu_future', text: 'Πόσο αισιόδοξος/η είστε για το μέλλον της Ευρωπαϊκής Ένωσης;' }
] : SET2 ? [
  { id: 'R1', var: 'voice_gr', text: 'Πόσο συμφωνείτε με τη φράση «Η φωνή μου μετράει στην Ελλάδα»;' },
  { id: 'R2', var: 'eu_image', text: 'Γενικά, τι εικόνα έχετε για την Ευρωπαϊκή Ένωση;' },
  { id: 'R3', var: 'currency', text: 'Είστε υπέρ ή κατά του ευρώ ως νομίσματος της Ελλάδας;' },
  { id: 'R4', var: 'eu_climate', text: 'Αν σας ζητούσαν να διαλέξετε τα ΔΥΟ πιο σημαντικά ζητήματα που αντιμετωπίζει η ΕΕ, θα επιλέγατε την κλιματική αλλαγή;', labels: ['Δεν θα την επέλεγα', 'Θα την επέλεγα'] }
] : [
  { id: 'R1', var: 'bills', text: 'Τους τελευταίους 12 μήνες, πόσο συχνά δυσκολευτήκατε να πληρώσετε τους λογαριασμούς σας στο τέλος του μήνα;' },
  { id: 'R2', var: 'economy', text: 'Πώς θα χαρακτηρίζατε τη σημερινή κατάσταση της ελληνικής οικονομίας;' },
  { id: 'R3', var: 'eu_future', text: 'Πόσο αισιόδοξος/η είστε για το μέλλον της Ευρωπαϊκής Ένωσης;' },
  { id: 'R4', var: 'dem_sat_gr', text: 'Πόσο ικανοποιημένος/η είστε από τον τρόπο που λειτουργεί η δημοκρατία στην Ελλάδα;' }
];
const years: [number, number] = SET3 ? [2011, 2014] : SET2 ? [2015, 2025] : [2020, 2025];
const ref = QS.map((q) => {
  const all: any = ask({ var: q.var, years });
  const labels = VALUE_LABELS[q.var];
  const vals = Object.keys(labels).map(Number).sort((a, b) => a - b);
  const pick = (r: any) => vals.map((v) => r.distribution.find((d: any) => d.value === v)?.pct ?? 0);
  const by_age: Record<string, number[]> = {};
  for (const g of [1, 2, 3, 4]) { const r: any = ask({ var: q.var, years, age: [g] }); if (r.type === 'measured') by_age[AG[g]] = pick(r); }
  return { id: q.id, var: q.var, text: q.text, options: (q as any).labels ?? vals.map((v) => labels[v]), n: all.n, distribution: pick(all), by_age };
});
const product = [
  { id: 'P1', text: 'Πόσο πιθανό είναι να δοκιμάσετε μια νέα ελληνική μάρκα παγωμένου τσαγιού χωρίς ζάχαρη στα 1,80€ (330ml);', type: 'single', options: ['Σίγουρα θα τη δοκίμαζα', 'Μάλλον θα τη δοκίμαζα', 'Ίσως ναι, ίσως όχι', 'Μάλλον όχι', 'Σίγουρα όχι'] },
  { id: 'P2', text: 'Πού αγοράζετε συνήθως αναψυκτικά και κρύα ροφήματα;', type: 'single', options: ['Σούπερ μάρκετ', 'Περίπτερο / mini market', 'Καφετέρια / καντίνα', 'Online', 'Δεν αγοράζω'] },
  { id: 'P3', text: 'Πόσο σημαντική είναι για εσάς η απουσία ζάχαρης σε ένα ρόφημα;', type: 'single', options: ['Πολύ σημαντική', 'Αρκετά σημαντική', 'Λίγο σημαντική', 'Καθόλου σημαντική'] },
  { id: 'P4', text: 'Ποια είναι η μέγιστη τιμή που θα πληρώνατε για ένα παγωμένο τσάι 330ml;', type: 'single', options: ['Έως 1,00€', '1,01–1,50€', '1,51–2,00€', '2,01–2,50€', 'Πάνω από 2,50€'] }
];
const questions = [...ref.map((r) => ({ id: r.id, text: r.text, type: 'single', options: r.options })), ...product];
const payload = {
  brief: SET2 ? 'Έρευνα για νέα ελληνική εφαρμογή κινητού για έξυπνες αγορές σούπερ μάρκετ (συνδρομή 3,99€/μήνα) και γενικές στάσεις των καταναλωτών.' : 'Έρευνα για νέο ελληνικό παγωμένο τσάι χωρίς ζάχαρη (330ml, 1,80€) και γενικό κλίμα καταναλωτή στην Ελλάδα.',
  goal: 'Να εκτιμηθεί η πρόθεση δοκιμής και το οικονομικό/κοινωνικό κλίμα του κοινού.',
  anchors: { measured: [], market: null, published: [] },
  whole_questionnaire: null,
  sample_profile: { n: 1000, ages: 'όλες', sex: 'όλα', region: 'Πανελλαδικά', audience: 'όλοι οι ενήλικες', reference_period: SET3 ? '2011–2014 (η έρευνα έγινε τότε)' : SET2 ? 'μέσος όρος της περιόδου 2015–2025' : null },
  age_groups: ['<25', '25–39', '40–54', '55+'], sex_groups: ['Άνδρες', 'Γυναίκες'], competitors: null, attributes: null, questions
};
fs.writeFileSync(SET3 ? '/home/claude/bench/ref3.json' : SET2 ? '/home/claude/bench/ref2.json' : '/home/claude/bench/ref.json', JSON.stringify({ years, ref, payload }, null, 1));
console.log(JSON.stringify(ref.map((r) => ({ id: r.id, n: r.n, d: r.distribution, a: r.by_age })), null, 0));
