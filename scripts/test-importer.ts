// Regression tests πιστής εισαγωγής: npx esbuild scripts/test-importer.ts --bundle --platform=node --outfile=/tmp/ti.js && node /tmp/ti.js
import { detectInput, codeBlocks, checkBlock, checkAll, extractRules, norm } from '../lib/hyperadar/importer';
import { FIXTURES, BRIEFS } from '../lib/hyperadar/importer.fixtures';
const SC5 = ['Καθόλου', 'Λίγο', 'Μέτρια', 'Πολύ', 'Πάρα πολύ'];
// «AI» που κάνει τα λάθη που είδαμε
function corrupt(e: any, k: number): any[] {
  if (k % 7 === 4) return [];                                            // χάνει την ερώτηση
  let q: any = { text: e.text, type: e.type, options: e.options.slice() };
  if (e.type === 'binary' && k % 2 === 1) { q.type = 'likert'; q.options = SC5; }   // Ναι/Όχι → κλίμακα
  if (k % 5 === 2) q.text = 'Σε γενικές γραμμές, ' + e.text.toLowerCase();         // ξαναγραμμένη διατύπωση
  if (k % 6 === 3 && q.options.length > 2) q.options = q.options.slice(0, -1).map((o: string) => o.slice(0, 6)); // κομμένες επιλογές
  if (e.type === 'multi') q.type = 'single';                                        // χάνει το «πολλές απαντήσεις»
  if (e.type === 'open' && k % 3 === 0) { q.type = 'single'; q.options = ['Τιμή', 'Γεύση', 'Ποιότητα']; } // εφευρίσκει επιλογές
  if (k % 9 === 5) return [q, { text: 'Πόσο σημαντικό είναι αυτό για εσάς;', type: 'likert', options: SC5 }]; // προσθέτει ερώτηση
  return [q];
}
let fails = 0;
const ok = (c: boolean, msg: string) => { if (!c) { fails++; console.log('   ✗', msg); } };
for (const f of FIXTURES) {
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
      ok(q.type === e.type, `${f.name} [${AI}] Q${k + 1} type ${q.type} ≠ ${e.type}`);
      ok(JSON.stringify(q.options) === JSON.stringify(e.options), `${f.name} [${AI}] Q${k + 1} options ${JSON.stringify(q.options)} ≠ ${JSON.stringify(e.options)}`);
    });
    if (AI === 'clean') ok(issues === 0, `${f.name} [clean]: ${issues} issues reported on clean input`);
  }
  console.log(`${fails ? '…' : '✓'} ${f.name}: ${cb.blocks.length} ερωτήσεις, κανόνες ${rules.length}, «AI με λάθη» → διορθώσεις ${issues}`);
}
{ const t = '## Α\n1. Πόσο συχνά πίνετε καφέ;\n- Συχνά\n- Σπάνια\n2. Πού τον αγοράζετε;\n- Σούπερ μάρκετ\n- Καφεκοπτείο\n3. Ποια μάρκα προτιμάτε;\n- Α\n- Β\n## Β\n1. Πόσο σας αρέσει η τιμή;\n- Πολύ\n- Λίγο\n2. Θα αλλάζατε μάρκα;\n- Ναι\n- Όχι\n3. Τι θα σας έκανε να αλλάξετε;';
  const cb = codeBlocks(t); ok(cb === null, 'αρίθμηση που ξαναρχίζει: δεν πρέπει να εμπιστευτούμε την αρίθμηση'); const d = detectInput(t); ok(d.kind !== 'brief', 'αρίθμηση που ξαναρχίζει: είναι ερωτηματολόγιο (' + d.kind + ')'); console.log((cb === null && d.kind !== 'brief' ? '✓' : '…') + ' αρίθμηση ανά ενότητα → το AI βρίσκει τις ερωτήσεις, ' + d.count + ' εντοπίστηκαν'); }
for (const b of BRIEFS) { const d = detectInput(b); ok(d.kind === 'brief', `brief detected as ${d.kind}: ${b.slice(0, 40)}`); }
console.log(fails ? `ΑΠΟΤΥΧΙΕΣ: ${fails}` : 'ΟΛΑ ΣΩΣΤΑ');
