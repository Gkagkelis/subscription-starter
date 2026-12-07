// Τεστ συμβατότητας μηχανής (Strategic 100 ερωτ. × 5.000 προφίλ) — καθαρός κώδικας, χωρίς AI.
// Τρέξιμο: npx esbuild scripts/test-engine-scale.ts --bundle --platform=node --outfile=/tmp/te.js && node /tmp/te.js
// Συμβατότητα μηχανής για Strategic: 100 ερωτήσεις × 5.000 προφίλ (καθαρός κώδικας, χωρίς AI)
import { allocate, rng } from '../lib/hyperadar/microcore';
import { codeFixAndCheck } from '../lib/hyperadar/qc';
const R = rng(7);
function prof(N: number) { const p = { age: [] as number[], sex: [] as number[], urban: [] as number[], edu: [] as number[], cls: [] as number[] };
  for (let i = 0; i < N; i++) { p.age.push(1 + Math.floor(R() * 4)); p.sex.push(1 + Math.floor(R() * 2)); p.urban.push(1 + Math.floor(R() * 3)); p.edu.push(1 + Math.floor(R() * 3)); p.cls.push(1 + Math.floor(R() * 4)); } return p; }
const norm = (v: number[]) => { const s = v.reduce((a, b) => a + b, 0); return v.map((x) => Math.round((x / s) * 1000) / 10); };
function mkQs(nq: number) {
  const qs: any[] = []; const struct: any = {};
  for (let k = 0; k < nq; k++) {
    const t = ['single', 'likert', 'binary', 'multi'][k % 4]; const id = 'q' + (k + 1);
    const no = t === 'binary' ? 2 : t === 'likert' ? 5 : 4 + (k % 3);
    const options = t === 'binary' ? ['Ναι', 'Όχι'] : t === 'likert' ? ['Καθόλου', 'Λίγο', 'Μέτρια', 'Αρκετά', 'Πολύ'] : Array.from({ length: no }, (_, j) => `Επιλογή ${j + 1} της ${id}`);
    const raw = options.map(() => 5 + R() * 40);
    const dist = t === 'multi' ? raw.map((x) => Math.round(x * 10) / 10) : norm(raw);
    const byAge: any = {}; for (const g of [1, 2, 3, 4]) byAge[g] = t === 'multi' ? dist.map((x: number) => Math.min(95, Math.max(1, x * (0.8 + 0.1 * g)))) : norm(dist.map((x: number, j: number) => x * (1 + (j === 0 ? 0.1 * g : 0))));
    qs.push({ id, text: `Ερώτηση ${k + 1} για το θέμα`, type: t === 'multi' ? 'single' : t, options, dist, byAge, multi: t === 'multi' });
    struct[id] = { dir: t === 'likert' ? 'last' : t === 'binary' ? 'first' : 'none', load: [R() - 0.5, R() - 0.5, R() - 0.5, R() - 0.5] };
  }
  return { qs, struct };
}
for (const [NQ, N] of [[10, 500], [50, 2000], [100, 5000]] as [number, number][]) {
  const p = prof(N); const { qs, struct } = mkQs(NQ);
  const t0 = Date.now(); const out = allocate(qs, p, struct, 42); const ms = Date.now() - t0;
  let worst = 0;
  qs.forEach((q, k) => {
    const c = out.rows.map((x) => x[k]);
    if (q.multi) { q.options.forEach((_: any, j: number) => { const got = 100 * c.filter((v) => v & (1 << j)).length / N; worst = Math.max(worst, Math.abs(got - q.dist[j])); }); return; }
    const cc = c.filter((v) => v > 0); q.options.forEach((_: any, j: number) => { const got = 100 * cc.filter((v) => v === j + 1).length / cc.length; worst = Math.max(worst, Math.abs(got - q.dist[j])); });
  });
  // έλεγχος ποιότητας στα συνολικά αποτελέσματα
  const res = qs.map((q) => ({ id: q.id, text: q.text, type: q.multi ? 'multi' : q.type, kind: 'estimate', options: q.options, distribution: q.options.map((o: string, j: number) => ({ label: o, pct: q.dist[j] })) }));
  const t1 = Date.now(); const items = codeFixAndCheck(res); const ms2 = Date.now() - t1;
  console.log(`${NQ} ερωτήσεις × ${N} προφίλ: κατανομή ${ms} ms · μέγιστη απόκλιση συνόλων ${worst.toFixed(2)} μον. · έλεγχος ποιότητας ${ms2} ms, ${items.filter((x) => x.sev === 'error' && !x.fixed).length} αδιόρθωτα σφάλματα · μνήμη ${Math.round(process.memoryUsage().heapUsed / 1e6)} MB`);
}
