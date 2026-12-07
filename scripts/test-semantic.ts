// HYPERADAR 2027 — D-035 Β · τεστ αποδοχής σημασιολογικής ορθότητας (υποχρεωτικό πριν το εμπορικό λανσάρισμα). Χωρίς AI.
import { buildPack } from '../lib/hyperadar/evidence';
import { checkClaims, factIndex } from '../lib/hyperadar/claims';

let pass = 0, fail = 0;
const ok = (id: string, c: boolean, d = '') => { if (c) { pass++; console.log('✓ ' + id); } else { fail++; console.log('✗ ' + id + ' ' + d); } };
const AG = ['<25', '25–39', '40–54', '55+'];
const d = (labels: string[], v: number[]) => labels.map((label, i) => ({ label, pct: v[i] }));
const PRICE = ['Έως 299€', '300–399€', '400–499€', '500€ και πάνω'];
const study = { brief: 'Νέο κινητό', results: { sample: { n: 1000 }, results: [
  { id: 'q1', text: 'Πόσα θα έδινες για κινητό;', type: 'single', kind: 'estimate', evidence: 'indirect', options: PRICE, distribution: d(PRICE, [30, 25, 28, 17]) },
  { id: 'q2', text: 'Θα το αγόραζες;', type: 'binary', kind: 'estimate', evidence: 'indirect', options: ['Ναι', 'Όχι'], distribution: d(['Ναι', 'Όχι'], [41, 59]),
    by_age: Object.fromEntries(AG.map((g, k) => [g, d(['Ναι', 'Όχι'], [[52, 48][0] - k * 5, 48 + k * 5])])) },
  { id: 'q3', text: 'Ενδιαφέρον;', type: 'likert', kind: 'estimate', evidence: 'indirect', options: ['Καθόλου', 'Λίγο', 'Μέτρια', 'Αρκετά', 'Πολύ'], distribution: d(['Καθόλου', 'Λίγο', 'Μέτρια', 'Αρκετά', 'Πολύ'], [10, 14, 21, 30, 25]) }
] } };
const pack = buildPack(study as any);
const seen = factIndex(pack.facts);
const F = (pred: (f: any) => boolean) => pack.facts.find(pred)!.id;
const opt = (q: string, label: string) => F((f) => f.q === q && f.kind === 'option' && f.label === label);
const cum = F((f) => f.q === 'Q1' && f.kind === 'kpi' && f.label === 'έως 399');
const grp = (g: string) => F((f) => f.q === 'Q2' && f.kind === 'group' && String(f.group).includes(g));
const t2b = F((f) => f.q === 'Q3' && f.kind === 'kpi' && /θετικές/.test(f.label));
const run = (text: string, refs: string[]) => checkClaims([{ text, refs, type: 'finding' }], seen);
const kept = (text: string, refs: string[]) => run(text, refs).kept.length === 1;
const why = (text: string, refs: string[]) => JSON.stringify(run(text, refs).dropped.map((x) => [x.issues, x.detail]));

ok('Β0 ο κώδικας δίνει έτοιμο άθροισμα «έως 399 (κάτω από 400)» = 55%', pack.facts.some((f: any) => f.label === 'έως 399' && f.value === 55));
console.log('B1 λόγος:', why('Το 25% θα έδινε κάτω από 400€ (Q1).', [opt('Q1', '300–399€'), opt('Q1', '400–499€')]));
ok('Β1 ΤΕΣΤ ΑΠΟΔΟΧΗΣ: «25% κάτω από 400€» με τη ζώνη 300–399€ → ΑΠΟΡΡΙΠΤΕΤΑΙ', !kept('Το 25% θα έδινε κάτω από 400€ (Q1).', [opt('Q1', '300–399€'), opt('Q1', '400–499€')]), why('Το 25% θα έδινε κάτω από 400€ (Q1).', [opt('Q1', '300–399€')]));
ok('Β2 «55% κάτω από 400€» με το άθροισμα του κώδικα → γίνεται δεκτό', kept('Το 55% θα έδινε κάτω από 400€ (Q1).', [cum]), why('Το 55% θα έδινε κάτω από 400€ (Q1).', [cum]));
ok('Β3 «25% στη ζώνη 300–399€» (σωστή περιγραφή μίας ζώνης) → δεκτό', kept('Το 25% επιλέγει τη ζώνη 300–399€ (Q1).', [opt('Q1', '300–399€')]), why('Το 25% επιλέγει τη ζώνη 300–399€ (Q1).', [opt('Q1', '300–399€')]));
ok('Β4 «17% πάνω από 500€» = μία ζώνη που είναι ΟΛΟ το εύρος → δεκτό · «28% πάνω από 400€» → απορρίπτεται (σωστό: 45%)',
  kept('Το 17% θα έδινε πάνω από 500€ (Q1).', [opt('Q1', '500€ και πάνω')]) && !kept('Το 28% θα έδινε πάνω από 400€ (Q1).', [opt('Q1', '400–499€'), opt('Q1', '500€ και πάνω')]), why('Το 17% θα έδινε πάνω από 500€ (Q1).', [opt('Q1', '500€ και πάνω')]));
ok('Β5 «η πλειοψηφία» με 41% → απορρίπτεται · «οι περισσότεροι (55%)» → δεκτό', !kept('Η πλειοψηφία (41%) θα το αγόραζε (Q2).', [opt('Q2', 'Ναι')]) && kept('Οι περισσότεροι (55%) θα έδιναν κάτω από 400€ (Q1).', [cum]));
ok('Β6 «στους 25–39 το 41%» όταν το 41% είναι το ΣΥΝΟΛΟ → απορρίπτεται', !kept('Στους 25–39 το 41% θα το αγόραζε (Q2).', [opt('Q2', 'Ναι')]), why('Στους 25–39 το 41% θα το αγόραζε (Q2).', [opt('Q2', 'Ναι')]));
const g2 = pack.facts.find((f: any) => f.id === grp('25–39'))!;
ok('Β7 ποσοστό της σωστής ομάδας → δεκτό · ποσοστό ΑΛΛΗΣ ομάδας → απορρίπτεται', kept(`Στους 25–39 το ${String(g2.value).replace('.', ',')}% θα το αγόραζε (Q2).`, [grp('25–39')]) && !kept(`Στους 55+ το ${String(g2.value).replace('.', ',')}% θα το αγόραζε (Q2).`, [grp('25–39')]),
  why(`Στους 25–39 το ${g2.value}% θα το αγόραζε (Q2).`, [grp('25–39')]));
ok('Β8 «συνολικά» με ποσοστό ομάδας → απορρίπτεται', !kept(`Συνολικά το ${String(g2.value).replace('.', ',')}% θα το αγόραζε (Q2).`, [grp('25–39')]));
ok('Β9 κανονικά ευρήματα δεν επηρεάζονται (θετικές απαντήσεις 55%)', kept('Στην Q3 οι θετικές απαντήσεις είναι 55%.', [t2b]), why('Στην Q3 οι θετικές απαντήσεις είναι 55%.', [t2b]));
console.log(`\n${pass}/${pass + fail} πέρασαν`);
if (fail) process.exit(1);
