// Τεστ πιστής εισαγωγής: έτοιμα ερωτηματολόγια 5/10/15/20/30 ερωτήσεων σε διαφορετικές μορφές.
// Κάθε fixture: text (όπως θα το επικολλούσε ο χρήστης) + expected (τι ΠΡΕΠΕΙ να βγει).
export type Exp = { text: string; type: string; options: string[]; alt?: string };
export type Fixture = { name: string; text: string; expected: Exp[]; kind: 'ready' | 'partial' | 'brief' };

const YN = ['Ναι', 'Όχι'];
const BANK: Exp[] = [
  { text: 'Πόσο συχνά πίνετε καφέ εκτός σπιτιού;', type: 'single', options: ['Καθημερινά', '2-3 φορές την εβδομάδα', 'Μία φορά την εβδομάδα', 'Σπανιότερα', 'Ποτέ'] },
  { text: 'Έχετε αγοράσει ποτέ καφέ σε κουτάκι;', type: 'binary', options: YN },
  { text: 'Ποια μάρκα καφέ αγοράζετε συνήθως;', type: 'single', options: ['Nescafé', 'Λουμίδης', 'Jacobs', 'Lavazza', 'Άλλη', 'Δεν γνωρίζω'] },
  { text: 'Από πού αγοράζετε συνήθως καφέ;', type: 'multi', options: ['Σούπερ μάρκετ', 'Καφεκοπτείο', 'Online', 'Περίπτερο'] },
  { text: 'Πόσο ικανοποιημένοι είστε από τον καφέ που πίνετε;', type: 'likert', options: ['Πολύ δυσαρεστημένος', 'Δυσαρεστημένος', 'Ουδέτερος', 'Ικανοποιημένος', 'Πολύ ικανοποιημένος'] },
  { text: 'Θα δοκιμάζατε έναν νέο ελληνικό καφέ φίλτρου;', type: 'binary', options: YN },
  { text: 'Πόσο σημαντική είναι για εσάς η τιμή;', type: 'likert', options: ['Πολύ', 'Αρκετά', 'Λίγο', 'Καθόλου'] },
  { text: 'Τι θα σας έκανε να αλλάξετε μάρκα καφέ;', type: 'open', options: [] },
  { text: 'Πίνετε καφέ χωρίς ζάχαρη;', type: 'binary', options: YN },
  { text: 'Ποιο είδος καφέ προτιμάτε;', type: 'single', options: ['Ελληνικός', 'Φίλτρου', 'Espresso', 'Freddo espresso', 'Στιγμιαίος'] },
  { text: 'Χρησιμοποιείτε κάψουλες καφέ στο σπίτι;', type: 'binary', options: YN },
  { text: 'Πόσα χρήματα ξοδεύετε τον μήνα σε καφέ;', type: 'single', options: ['Έως 10€', '11-20€', '21-40€', 'Πάνω από 40€'] },
  { text: 'Πόσο πιθανό είναι να προτείνετε τη μάρκα σας σε φίλο;', type: 'likert', options: ['Καθόλου πιθανό', 'Μάλλον απίθανο', 'Ούτε πιθανό ούτε απίθανο', 'Μάλλον πιθανό', 'Πολύ πιθανό'] },
  { text: 'Ποιες ώρες πίνετε συνήθως καφέ;', type: 'multi', options: ['Πρωί', 'Μεσημέρι', 'Απόγευμα', 'Βράδυ'] },
  { text: 'Αγοράζετε βιολογικό καφέ;', type: 'binary', options: YN },
  { text: 'Πού πίνετε συνήθως τον πρώτο καφέ της ημέρας;', type: 'single', options: ['Σπίτι', 'Δουλειά', 'Καφετέρια', 'Στον δρόμο'] },
  { text: 'Τι σας αρέσει περισσότερο στον καφέ σας;', type: 'open', options: [] },
  { text: 'Έχετε μηχανή espresso στο σπίτι;', type: 'binary', options: YN },
  { text: 'Πόσο συχνά δοκιμάζετε νέες μάρκες καφέ;', type: 'single', options: ['Συχνά', 'Μερικές φορές', 'Σπάνια', 'Ποτέ'] },
  { text: 'Ποιο μέγεθος συσκευασίας προτιμάτε;', type: 'single', options: ['100γρ', '250γρ', '500γρ', '1 κιλό'] },
];
const pick = (n: number, off = 0) => Array.from({ length: n }, (_, k) => BANK[(k + off) % BANK.length]);

// μορφή 1: «Q1.» + κουκκίδες «- » + υποδείξεις σε παρένθεση
function fmtQ(list: Exp[]) {
  return 'Ερωτηματολόγιο για τον καφέ — κοινό 18-65, πανελλαδικά.\n\n' + list.map((q, k) =>
    `Q${k + 1}. ${q.text}${q.type === 'multi' ? ' (πολλές απαντήσεις)' : q.type === 'open' ? ' (ανοιχτή)' : ''}\n` + q.options.map((o) => `- ${o}`).join('\n')).join('\n\n');
}
// μορφή 2: markdown τύπου ChatGPT
function fmtMd(list: Exp[]) {
  let out = '# Έρευνα καφέ\n\nΣτόχος: να καταλάβουμε τις συνήθειες.\n\n## Ενότητα Α: Συνήθειες\n\n';
  list.forEach((q, k) => {
    if (k === Math.floor(list.length / 2)) out += '## Ενότητα Β: Απόψεις\n\n';
    out += `**${k + 1}. ${q.text}**${q.type === 'multi' ? ' *(επιλέξτε όσα ισχύουν)*' : ''}\n` + q.options.map((o) => `* ${o}`).join('\n') + '\n\n';
  });
  return out;
}
// μορφή 3: «1)» + επιλογές «a)» (λατινικά γράμματα)
function fmtParen(list: Exp[]) {
  return list.map((q, k) => `${k + 1}) ${q.text}${q.type === 'multi' ? ' (Multiple answers)' : ''}\n` + q.options.map((o, j) => `   ${String.fromCharCode(97 + j)}) ${o}`).join('\n')).join('\n');
}
// μορφή 4: «Ε1.» + αριθμημένες επιλογές «1)» + Ναι/Όχι στην ίδια γραμμή
function fmtE(list: Exp[]) {
  return 'ΕΡΩΤΗΜΑΤΟΛΟΓΙΟ\n' + list.map((q, k) => {
    if (q.type === 'binary') return `Ε${k + 1}. ${q.text} (Ναι / Όχι)`;
    return `Ε${k + 1}. ${q.text}${q.type === 'multi' ? ' (πολλαπλή επιλογή)' : ''}\n` + q.options.map((o, j) => `${j + 1}) ${o}`).join('\n');
  }).join('\n');
}
// μορφή 5: αγγλικό «Question 1:» + ☐
function fmtEn(list: Exp[]) {
  return 'Survey draft (from ChatGPT)\n\n' + list.map((q, k) => `Question ${k + 1}: ${q.text}${q.type === 'multi' ? ' (select all that apply)' : ''}\n` + q.options.map((o) => `☐ ${o}`).join('\n')).join('\n\n');
}

export const FIXTURES: Fixture[] = [
  { name: '5 · Q1 + κουκκίδες', text: fmtQ(pick(5)), expected: pick(5), kind: 'ready' },
  { name: '10 · markdown ChatGPT', text: fmtMd(pick(10, 3)), expected: pick(10, 3), kind: 'ready' },
  { name: '15 · 1) + a)', text: fmtParen(pick(15, 5)), expected: pick(15, 5), kind: 'ready' },
  { name: '20 · Ε1 + 1) + (Ναι / Όχι)', text: fmtE(pick(20)), expected: pick(20), kind: 'ready' },
  { name: '30 · Question 1: + ☐', text: fmtEn(pick(30, 7)), expected: pick(30, 7), kind: 'ready' },
  // γενική οδηγία: οι 3–6 χωρίς επιλογές, «να είναι Ναι/Όχι»
  {
    name: '8 · γενική οδηγία Ναι/Όχι',
    text: 'Οι ερωτήσεις 3 έως 6 να είναι Ναι/Όχι.\n\n1. Πόσο συχνά πίνετε καφέ εκτός σπιτιού;\n- Καθημερινά\n- Σπάνια\n- Ποτέ\n2. Ποιο είδος καφέ προτιμάτε;\n- Ελληνικός\n- Φίλτρου\n- Espresso\n3. Πίνετε καφέ χωρίς ζάχαρη;\n4. Έχετε μηχανή espresso στο σπίτι;\n5. Αγοράζετε βιολογικό καφέ;\n6. Χρησιμοποιείτε κάψουλες καφέ στο σπίτι;\n7. Τι σας αρέσει περισσότερο στον καφέ σας;\n8. Πού πίνετε συνήθως τον πρώτο καφέ της ημέρας;\n- Σπίτι\n- Δουλειά\n- Καφετέρια',
    expected: [
      { text: 'Πόσο συχνά πίνετε καφέ εκτός σπιτιού;', type: 'single', options: ['Καθημερινά', 'Σπάνια', 'Ποτέ'] },
      { text: 'Ποιο είδος καφέ προτιμάτε;', type: 'single', options: ['Ελληνικός', 'Φίλτρου', 'Espresso'] },
      { text: 'Πίνετε καφέ χωρίς ζάχαρη;', type: 'binary', options: YN },
      { text: 'Έχετε μηχανή espresso στο σπίτι;', type: 'binary', options: YN },
      { text: 'Αγοράζετε βιολογικό καφέ;', type: 'binary', options: YN },
      { text: 'Χρησιμοποιείτε κάψουλες καφέ στο σπίτι;', type: 'binary', options: YN },
      { text: 'Τι σας αρέσει περισσότερο στον καφέ σας;', type: 'open', options: [] },
      { text: 'Πού πίνετε συνήθως τον πρώτο καφέ της ημέρας;', type: 'single', options: ['Σπίτι', 'Δουλειά', 'Καφετέρια'] },
    ],
    kind: 'ready'
  },
  { name: '12 · «1.» και επιλογές επίσης «1.»', text: pick(12, 2).map((q, k) => `${k + 1}. ${q.text}${q.type === 'multi' ? ' (πολλές απαντήσεις)' : ''}\n` + q.options.map((o, j) => `   ${j + 1}. ${o}`).join('\n')).join('\n'), expected: pick(12, 2), kind: 'ready' },
  { name: '6 · επιλογές στην ίδια γραμμή', text: pick(6, 8).map((q, k) => `Q${k + 1}) ${q.text}${q.options.length ? ` (${q.options.join(' / ')})` : ''}`).join('\n'), expected: pick(6, 8).map((q) => (q.type === 'multi' ? { ...q, type: 'single', alt: 'multi' } : q)), kind: 'ready' },
  { name: 'partial · 4 έτοιμες + «πρόσθεσε 3»', text: fmtQ(pick(4)) + '\n\nΠρόσθεσε ακόμα 3 ερωτήσεις για την τιμή.', expected: pick(4), kind: 'partial' },
];

export const BRIEFS = [
  'Θέλω να βγάλω νέα craft μπύρα στα 2,50€ για νέους σε μεγάλες πόλεις — αξίζει;',
  'Θέλω να μάθω:\n1. τι καφέ πίνουν οι φοιτητές\n2. πόσα ξοδεύουν τον μήνα\n3. ποιες μάρκες ξέρουν\n4. αν θα δοκίμαζαν κάτι νέο',
  'Σκέφτομαι κανάλι με βίντεο εκπαίδευσης σκύλων, τι περιεχόμενο να κάνω; Ποιο κοινό; Πόσο να χρεώνω;',
];
