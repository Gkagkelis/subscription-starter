// Hyperadar — Μόνιμο σετ δοκιμών (regression): σταθερά ερωτηματολόγια που ξανατρέχουν μετά από ΚΑΘΕ αλλαγή.
// Δεν ελέγχουν «ακριβή νούμερα» (το μοντέλο έχει θόρυβο) — ελέγχουν ΚΑΝΟΝΕΣ που πρέπει να ισχύουν πάντα:
// λογική σειρά τιμών, συνέπεια ανάμεσα σε ερωτήσεις, τίμια τεκμηρίωση, σωστή εισαγωγή, μαθηματικά, και 1–2 γνωστά πραγματικά νούμερα.
// Καθαρός κώδικας (τρέχει και στον browser της σελίδας διαχείρισης).

export type SuiteQ = { id: string; text: string; type: string; options: string[]; rows?: string[]; unit?: string | null; max_choices?: number | null; purpose?: string };
export type Expect = { name: string; ok: boolean; detail: string };
export type SuiteCase = { name: string; brief: string; sample: any; questions: SuiteQ[]; check: (res: any[], qc: any) => Expect[] };

const L5 = ['Καθόλου πιθανό', 'Μάλλον απίθανο', 'Ούτε πιθανό ούτε απίθανο', 'Μάλλον πιθανό', 'Πολύ πιθανό'];
const byId = (res: any[], id: string) => res.find((r) => r?.id === id);
const t2 = (r: any) => (r?.distribution ? r.distribution.slice(-2).reduce((a: number, d: any) => a + d.pct, 0) : NaN);
const sumFrom = (r: any, k: number) => (r?.distribution ? r.distribution.slice(k).reduce((a: number, d: any) => a + d.pct, 0) : NaN);
const f1 = (x: number) => Math.round(x * 10) / 10;
const E = (name: string, ok: boolean, detail: string): Expect => ({ name, ok, detail });
const noErrors = (qc: any): Expect => {
  const errs = (qc?.items ?? []).filter((x: any) => x.sev === 'error' && !x.fixed);
  return E('Κανένα αδιόρθωτο μαθηματικό/δομικό σφάλμα', !errs.length, errs.length ? errs.map((x: any) => `${x.q ?? ''} ${x.msg}`).join(' · ').slice(0, 300) : 'καθαρό');
};

export const SUITE: SuiteCase[] = [
  {
    name: 'Τιμολόγηση νέας υπηρεσίας (σχέσεις ανάμεσα σε ερωτήσεις)',
    brief: 'Ζήτηση και τιμολόγηση μιας νέας ελληνικής πλατφόρμας συνθετικών ερευνών αγοράς με AI. Κοινό: επαγγελματίες, επιχειρηματίες και στελέχη marketing στην Ελλάδα.',
    sample: { n: 500, bands: [], sex: [], region: 'Πανελλαδικά', years: [2015, 2025], audience: 'επαγγελματίες, επιχειρηματίες και στελέχη marketing', audience_share: 18 },
    questions: [
      { id: 's1', text: 'Ποια είναι η επαγγελματική σας ιδιότητα;', type: 'single', options: ['Ελεύθερος επαγγελματίας', 'Ιδιοκτήτης μικρής επιχείρησης', 'Στέλεχος μεγάλης επιχείρησης', 'Επαγγελματίας marketing', 'Άλλο'] },
      { id: 's2', text: 'Ποια εμπόδια σας αποτρέπουν από την πραγματοποίηση ερευνών αγοράς;', type: 'multi', options: ['Υψηλό κόστος', 'Μεγάλος χρόνος αναμονής', 'Έλλειψη γνώσεων', 'Κανένα'] },
      { id: 's3', text: 'Πόσο πιθανό είναι να αγοράσετε συνδρομή στα 99€ τον μήνα;', type: 'likert', options: L5 },
      { id: 's4', text: 'Πόσο πιθανό είναι να αγοράσετε συνδρομή στα 290€ τον μήνα, με περισσότερες λειτουργίες;', type: 'likert', options: L5 },
      { id: 's5', text: 'Πόσο πιθανό είναι να αγοράσετε συνδρομή στα 499€ τον μήνα, για ομάδες;', type: 'likert', options: L5 },
      { id: 's6', text: 'Ποιο είναι το μέγιστο μηνιαίο ποσό που θα μπορούσατε να διαθέσετε για μια τέτοια πλατφόρμα;', type: 'single', options: ['0€', '1–29€', '30–99€', '100–289€', '290–499€', '500€ και άνω'] },
      { id: 's7', text: 'Σε ποια τιμή ανά έρευνα θα τη θεωρούσατε τόσο φθηνή ώστε να αμφιβάλλετε για την ποιότητα;', type: 'numeric', options: [], unit: '€' },
      { id: 's8', text: 'Σε ποια τιμή ανά έρευνα θα τη θεωρούσατε καλή ευκαιρία;', type: 'numeric', options: [], unit: '€' },
      { id: 's9', text: 'Σε ποια τιμή ανά έρευνα θα αρχίζατε να τη θεωρείτε ακριβή;', type: 'numeric', options: [], unit: '€' },
      { id: 's10', text: 'Σε ποια τιμή ανά έρευνα θα ήταν υπερβολικά ακριβή για να την αγοράσετε;', type: 'numeric', options: [], unit: '€' },
      { id: 's11', text: 'Ποια χαρακτηριστικά θεωρείτε σημαντικότερα; (έως 3)', type: 'multi', options: ['Ακρίβεια', 'Ταχύτητα', 'Χαμηλή τιμή', 'Ευκολία χρήσης', 'Εξαγωγή δεδομένων'], max_choices: 3 }
    ],
    check: (res, qc) => {
      const a = t2(byId(res, 's3')), b = t2(byId(res, 's4')), c = t2(byId(res, 's5'));
      const bud100 = sumFrom(byId(res, 's6'), 3), bud500 = sumFrom(byId(res, 's6'), 5);
      const m = ['s7', 's8', 's9', 's10'].map((id) => byId(res, id)?.numeric?.median);
      const pricing = ['s3', 's4', 's5', 's6', 's7', 's8', 's9', 's10'].map((id) => byId(res, id)?.evidence);
      const mc = byId(res, 's11'); const avg = mc?.distribution ? mc.distribution.reduce((x: number, d: any) => x + d.pct, 0) / 100 : NaN;
      return [
        E('Πρόθεση: 99€ ≥ 290€ ≥ 499€', a >= b - 0.5 && b >= c - 0.5, `${f1(a)}% / ${f1(b)}% / ${f1(c)}%`),
        E('Πρόθεση 290€+ όχι πάνω από 3× όσους έχουν budget ≥100€', b <= Math.max(4, bud100 * 3) + 0.5, `πρόθεση 290€ ${f1(b)}% · budget ≥100€ ${f1(bud100)}%`),
        E('Πρόθεση 499€ όχι πάνω από 3× όσους έχουν budget ≥500€ (+3)', c <= bud500 * 3 + 3.5, `πρόθεση 499€ ${f1(c)}% · budget ≥500€ ${f1(bud500)}%`),
        E('Van Westendorp: φθηνό < ευκαιρία < ακριβό < πολύ ακριβό', m.every((x) => typeof x === 'number') && m[0] < m[1] && m[1] < m[2] && m[2] < m[3], m.join(' < ')),
        E('«Έως 3»: μέσος αριθμός επιλογών ≤ 3', avg <= 3.05, `μ.ό. ${f1(avg)}`),
        E('Τεκμηρίωση τίμια: καμία ερώτηση τιμολόγησης νέου προϊόντος «τεκμηριωμένη»', !pricing.some((e) => e === 'direct'), pricing.join(', ')),
        noErrors(qc)
      ];
    }
  },
  {
    name: 'Γνωστή αγορά (σύγκριση με πραγματικό νούμερο)',
    brief: 'Έρευνα για την αγορά ηλεκτρικού ρεύματος στα ελληνικά νοικοκυριά: πάροχος, ικανοποίηση, πρόθεση αλλαγής.',
    sample: { n: 1000, bands: [], sex: [], region: 'Ελλάδα', years: [2015, 2025] },
    questions: [
      { id: 'e1', text: 'Ποιος είναι ο πάροχος ηλεκτρικού ρεύματος του σπιτιού σας;', type: 'single', options: ['ΔΕΗ', 'Protergia', 'ZeniΘ', 'Ήρων', 'Elpedison', 'NRG', 'Άλλος'] },
      { id: 'e2', text: 'Πόσο ικανοποιημένοι είστε από τον πάροχό σας;', type: 'likert', options: ['Καθόλου', 'Λίγο', 'Μέτρια', 'Αρκετά', 'Πολύ'] },
      { id: 'e3', text: 'Σκοπεύετε να αλλάξετε πάροχο τους επόμενους 12 μήνες;', type: 'binary', options: ['Ναι', 'Όχι'] },
      { id: 'e4', text: 'Πόσα ευρώ πληρώνετε κατά μέσο όρο τον μήνα για ρεύμα;', type: 'numeric', options: [], unit: '€' }
    ],
    check: (res, qc) => {
      const e1 = byId(res, 'e1'); const dei = e1?.distribution?.[0]?.pct;
      return [
        E('ΔΕΗ κοντά στο δημοσιευμένο 70,9% (±3)', Math.abs(dei - 70.9) <= 3, `${dei}%`),
        E('Ο πάροχος σημειώνεται «τεκμηριωμένο»', e1?.evidence === 'direct', String(e1?.evidence)),
        E('«Ελλάδα» = πανελλαδικό δείγμα', !(qc?.items ?? []).some((x: any) => x.code === 'region_country'), 'περιοχή'),
        noErrors(qc)
      ];
    }
  },
  {
    name: 'Δομή & μαθηματικά (πίνακας, μοιρασιά 100%, αριθμοί, αποκλειόμενες επιλογές)',
    brief: 'Συνήθειες αγορών ρούχων στην Ελλάδα: κανάλια, κριτήρια, ποσά.',
    sample: { n: 800, bands: [], sex: [], region: 'Πανελλαδικά', years: [2015, 2025] },
    questions: [
      { id: 'm1', text: 'Από πού αγοράσατε ρούχα τους τελευταίους 12 μήνες; (όσα ισχύουν)', type: 'multi', options: ['Φυσικό κατάστημα', 'Ελληνικό e-shop', 'Ξένη πλατφόρμα', 'Δεν αγόρασα ρούχα'] },
      { id: 'm2', text: 'Τι ποσοστό των αγορών σας σε ρούχα γίνεται σε καθένα από τα παρακάτω; (σύνολο 100%)', type: 'sum', options: [], rows: ['Φυσικό κατάστημα', 'Ελληνικό e-shop', 'Ξένη πλατφόρμα'] },
      { id: 'm3', text: 'Πόσο σημαντικά είναι για εσάς τα παρακάτω όταν αγοράζετε ρούχα;', type: 'grid', options: ['Καθόλου', 'Λίγο', 'Μέτρια', 'Πολύ', 'Πάρα πολύ'], rows: ['Τιμή', 'Ποιότητα', 'Μάρκα', 'Βιωσιμότητα'] },
      { id: 'm4', text: 'Πόσα ευρώ ξοδεύετε κατά μέσο όρο τον μήνα σε ρούχα;', type: 'numeric', options: [], unit: '€' },
      { id: 'm5', text: 'Έχετε αγοράσει μεταχειρισμένα ρούχα τον τελευταίο χρόνο;', type: 'binary', options: ['Ναι', 'Όχι'] }
    ],
    check: (res, qc) => {
      const m1 = byId(res, 'm1'); const none = m1?.distribution?.[3]?.pct ?? 0; const maxOther = Math.max(...(m1?.distribution ?? []).slice(0, 3).map((d: any) => d.pct));
      const m2 = byId(res, 'm2'); const s = (m2?.shares ?? []).reduce((a: number, x: any) => a + x.pct, 0);
      const m4 = byId(res, 'm4')?.numeric;
      return [
        E('«Δεν αγόρασα» σέβεται τις άλλες επιλογές', maxOther <= 100 - none + 1.5, `«Δεν αγόρασα» ${none}% · μέγιστη άλλη ${maxOther}%`),
        E('Μοιρασιά = 100%', Math.abs(s - 100) <= 0.6, `${f1(s)}%`),
        E('Αριθμητική: p25 ≤ διάμεσος ≤ p75', Boolean(m4) && m4.p25 <= m4.median && m4.median <= m4.p75, m4 ? `${m4.p25} ≤ ${m4.median} ≤ ${m4.p75}` : '—'),
        E('Πίνακας: όλες οι γραμμές απαντήθηκαν', (byId(res, 'm3')?.grid?.length ?? 0) === 4, `${byId(res, 'm3')?.grid?.length ?? 0}/4`),
        noErrors(qc)
      ];
    }
  }
];

// Εισαγωγή (μόνο κώδικας): κείμενο με οδηγίες ανάμεσα/μετά τις επιλογές
export const IMPORT_CASE = {
  text: `Q1. Ποια είναι η επαγγελματική σας ιδιότητα;
- Ελεύθερος επαγγελματίας
- Ιδιοκτήτης μικρής επιχείρησης
- Άλλο

Q2. Πόσο πιθανό είναι να δοκιμάσετε την πλατφόρμα;
- Καθόλου πιθανό
- Μάλλον απίθανο
- Ούτε πιθανό ούτε απίθανο
- Μάλλον πιθανό
- Πολύ πιθανό
Σημείωση προς ερευνητή: διαβάστε την περιγραφή πριν την ερώτηση.

Q3. Ποιο είναι το μέγιστο μηνιαίο ποσό που θα μπορούσατε να διαθέσετε;
- 0€
- 1–15€
- 16–29€
- 1.000€ και άνω

Γεωγραφική κάλυψη: Ελλάδα.
Δείγμα: 700 επαγγελματίες`,
  expect: [['Ελεύθερος επαγγελματίας', 'Ιδιοκτήτης μικρής επιχείρησης', 'Άλλο'], L5, ['0€', '1–15€', '16–29€', '1.000€ και άνω']]
};
