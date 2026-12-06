// Regression tests πιστής εισαγωγής: npx esbuild scripts/test-importer.ts --bundle --platform=node --outfile=/tmp/ti.js && node /tmp/ti.js
import { detectInput, codeBlocks, checkBlock, checkAll, extractRules, norm } from '../lib/hyperadar/importer';
import { top2Of } from '../lib/hyperadar/scale';
import { FIXTURES, BRIEFS } from '../lib/hyperadar/importer.fixtures';
let CUR = '';
const b0 = (e: any) => { const m = CUR.split('\n').find((l) => l.indexOf(e.text) >= 0); const h = m ? m.slice(m.indexOf(e.text) + e.text.length).trim() : ''; return /^\(.*\)$/.test(h.replace(/[*_]/g, '').trim()) ? h.replace(/[*_]/g, '').trim() : ''; };
const SC5 = ['Καθόλου', 'Λίγο', 'Μέτρια', 'Πολύ', 'Πάρα πολύ'];
// «AI» που κάνει τα λάθη που είδαμε
function corrupt(e: any, k: number): any[] {
  if (k % 7 === 4) return [];                                            // χάνει την ερώτηση
  let q: any = { text: e.text, type: e.type, options: e.options.slice() };
  if (e.type === 'binary' && k % 2 === 1) { q.type = 'likert'; q.options = SC5; }   // Ναι/Όχι → κλίμακα
  if (k % 5 === 2) q.text = 'Σε γενικές γραμμές, ' + e.text.toLowerCase();         // ξαναγραμμένη διατύπωση
  if (k % 6 === 3 && q.options.length > 2) q.options = q.options.slice(0, -1).map((o: string) => o.slice(0, 6)); // κομμένες επιλογές
  if (e.type === 'multi') q.type = 'single';                                        // χάνει το «πολλές απαντήσεις»
  if (e.type === 'likert' && k % 2 === 0) q.type = 'single';                       // κλίμακα → «μία επιλογή» (το είδαμε live)
  if (k % 4 === 1 && k % 5 !== 2) { const t = b0(e); if (t) q.text = e.text + ' ' + t; }
  if (k % 3 === 2 && k % 5 !== 2) q.text = `${k + 1}. ` + q.text;                 // κρατά τον αριθμό («5. …») — το είδαμε live  // κρατά την οδηγία/επιλογές μέσα στο κείμενο (live)
  if (e.type === 'open' && k % 3 === 0) { q.type = 'single'; q.options = ['Τιμή', 'Γεύση', 'Ποιότητα']; } // εφευρίσκει επιλογές
  if (k % 9 === 5) return [q, { text: 'Πόσο σημαντικό είναι αυτό για εσάς;', type: 'likert', options: SC5 }]; // προσθέτει ερώτηση
  return [q];
}
let fails = 0;
const ok = (c: boolean, msg: string) => { if (!c) { fails++; console.log('   ✗', msg); } };
for (const f of FIXTURES) {
  CUR = f.text;
  const d = detectInput(f.text);
  const cb = codeBlocks(f.text)!;
  const rules = extractRules(f.text);
  ok(d.kind === f.kind, `${f.name}: kind ${d.kind} ≠ ${f.kind}`);
  ok(!!cb && cb.blocks.length === f.expected.length, `${f.name}: blocks ${cb?.blocks.length} ≠ ${f.expected.length}`);
  if (!cb) continue;
  const all: any[] = []; let issues = 0;
  for (const AI of ['clean', 'corrupt']) {
    all.length = 0; issues = 0;
    cb.blocks.forEach((b, k) => {
      const e = f.expected[k];
      const parsed = AI === 'clean' ? [{ text: e.text, type: e.type, options: e.options.slice() }] : corrupt(e, k);
      const r = checkBlock(b, parsed, rules); issues += r.issues.length;
      r.questions.forEach((q) => all.push({ ...q, block: b.i }));
    });
    const ca = checkAll(cb.blocks, all);
    ok(ca.ok && all.length === f.expected.length, `${f.name} [${AI}]: count ${all.length}/${f.expected.length} missing ${ca.missing}`);
    all.forEach((q, k) => {
      const e = f.expected[k]; if (!e) return;
      ok(q.text === e.text, `${f.name} [${AI}] Q${k + 1} text «${q.text}» ≠ «${e.text}»`);
      ok(q.type === e.type || q.type === (e as any).alt, `${f.name} [${AI}] Q${k + 1} type ${q.type} ≠ ${e.type}`);
      ok(JSON.stringify(q.options) === JSON.stringify(e.options), `${f.name} [${AI}] Q${k + 1} options ${JSON.stringify(q.options)} ≠ ${JSON.stringify(e.options)}`);
    });
    if (AI === 'clean') ok(issues === 0, `${f.name} [clean]: ${issues} issues reported on clean input`);
  }
  console.log(`${fails ? '…' : '✓'} ${f.name}: ${cb.blocks.length} ερωτήσεις, κανόνες ${rules.length}, «AI με λάθη» → διορθώσεις ${issues}`);
}
{ const t = '## Α\n1. Πόσο συχνά πίνετε καφέ;\n- Συχνά\n- Σπάνια\n2. Πού τον αγοράζετε;\n- Σούπερ μάρκετ\n- Καφεκοπτείο\n3. Ποια μάρκα προτιμάτε;\n- Α\n- Β\n## Β\n1. Πόσο σας αρέσει η τιμή;\n- Πολύ\n- Λίγο\n2. Θα αλλάζατε μάρκα;\n- Ναι\n- Όχι\n3. Τι θα σας έκανε να αλλάξετε;';
  const cb = codeBlocks(t); ok(cb === null, 'αρίθμηση που ξαναρχίζει: δεν πρέπει να εμπιστευτούμε την αρίθμηση'); const d = detectInput(t); ok(d.kind !== 'brief', 'αρίθμηση που ξαναρχίζει: είναι ερωτηματολόγιο (' + d.kind + ')'); console.log((cb === null && d.kind !== 'brief' ? '✓' : '…') + ' αρίθμηση ανά ενότητα → το AI βρίσκει τις ερωτήσεις, ' + d.count + ' εντοπίστηκαν'); }
{ const t = 'E1. Τι ποσοστό των αγορών ρούχων σας γίνεται; (σύνολο 100%)\n- Σε φυσικό κατάστημα\n- Σε ελληνικό e-shop\n- Σε ξένη πλατφόρμα\nE2. Πόσο συχνά αγοράζετε ρούχα;\n- Κάθε μήνα\n- Σπανιότερα\nE3. Μοιράζεστε ρούχα με τα αδέλφια σας;\n- Ναι\n- Όχι';
  const cb = codeBlocks(t)!; const r1 = checkBlock(cb.blocks[0], [{ text: 'Τι ποσοστό των αγορών ρούχων σας γίνεται;', type: 'single', options: ['Σε φυσικό κατάστημα', 'Σε ελληνικό e-shop', 'Σε ξένη πλατφόρμα'] }], []);
  const r3 = checkBlock(cb.blocks[2], [{ text: 'Μοιράζεστε ρούχα με τα αδέλφια σας;', type: 'binary', options: ['Ναι', 'Όχι'] }], []);
  const okSum = r1.questions[0].type === 'sum' && r1.questions[0].rows.length === 3 && r3.questions[0].type === 'binary';
  ok(okSum, 'μοιρασιά 100%: ' + JSON.stringify(r1.questions[0]) + ' / ' + r3.questions[0].type); console.log((okSum ? '✓' : '…') + ' «μοίρασε 100%» αναγνωρίζεται (και το «Μοιράζεστε…;» μένει Ναι/Όχι)'); }
for (const b of BRIEFS) { const d = detectInput(b); ok(d.kind === 'brief', `brief detected as ${d.kind}: ${b.slice(0, 40)}`); }
{ const t2 = top2Of([{ label: 'Πολύ', pct: 30 }, { label: 'Αρκετά', pct: 25 }, { label: 'Λίγο', pct: 25 }, { label: 'Καθόλου', pct: 20 }]);
  const t3 = top2Of([{ label: 'Καθόλου', pct: 20 }, { label: 'Λίγο', pct: 25 }, { label: 'Αρκετά', pct: 25 }, { label: 'Πολύ', pct: 30 }]);
  const t4 = top2Of([{ label: 'Πολύ δυσαρεστημένος', pct: 10 }, { label: 'Δυσαρεστημένος', pct: 10 }, { label: 'Ουδέτερος', pct: 20 }, { label: 'Ικανοποιημένος', pct: 40 }, { label: 'Πολύ ικανοποιημένος', pct: 15 }, { label: 'Δεν γνωρίζω', pct: 5 }]);
  ok(t2 === 55 && t3 === 55 && t4 === 55, `top-2 κλίμακας: ${t2}/${t3}/${t4} (πρέπει 55)`); console.log((t2 === 55 && t3 === 55 && t4 === 55 ? '✓' : '…') + ' top-2 σε κλίμακα «Πολύ→Καθόλου», «Καθόλου→Πολύ» και με «Δεν γνωρίζω»'); }
console.log(fails ? `ΑΠΟΤΥΧΙΕΣ: ${fails}` : 'ΟΛΑ ΣΩΣΤΑ');
