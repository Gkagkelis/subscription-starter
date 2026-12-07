// HYPERADAR 2027 — Φάση 4 · Σημασιολογική ορθότητα ισχυρισμών Intelligence (D-035 Β — υποχρεωτικό πριν το λανσάρισμα)
// Ο έλεγχος αριθμών της Φάσης 3 εξασφαλίζει ότι κάθε αριθμός ΥΠΑΡΧΕΙ στα τεκμήρια. Εδώ ελέγχουμε ότι λέει το ΣΩΣΤΟ πράγμα:
//   (1) εύρος: «25% για 300–399€» ≠ «25% κάτω από 400€» — το «κάτω από 400€» επιτρέπεται ΜΟΝΟ ως άθροισμα ΟΛΩΝ των ζωνών <400€,
//       υπολογισμένο από κώδικα
//   (2) πλειοψηφία: «οι περισσότεροι / η πλειοψηφία / πάνω από τους μισούς» μόνο με ποσοστό >50%
//   (3) ομάδα/περίοδος: «στους 25–39 το 41%» μόνο αν το 41% είναι πράγματι της ομάδας 25–39 (όχι το σύνολο ή άλλη ομάδα)
//   (4) βάση: ποσοστό ομάδας δεν παρουσιάζεται ως σύνολο («συνολικά», «όλοι») και το αντίστροφο
// Καθαρός κώδικας — τρέχει στον server και στα τεστ.

import type { Fact } from './evidence';
import { bucketRanges } from './microcore';

const num = (s: string) => Number(String(s).replace(/\./g, '').replace(',', '.'));
const close = (a: number, b: number, tol = 0.15) => Math.abs(a - b) <= tol;
const pctsIn = (t: string) => Array.from(t.matchAll(/(\d+(?:,\d+)?)\s*%/g)).map((m) => num(m[1]));

const BELOW = String.raw`κάτω\s+από|κατω\s+απο|λιγότερο\s+από|λιγοτερο\s+απο|έως|εως|μέχρι|μεχρι|το\s+πολύ`;
const ABOVE = String.raw`πάνω\s+από|πανω\s+απο|περισσότερο\s+από|περισσοτερο\s+απο|άνω\s+των|ανω\s+των|τουλάχιστον|τουλαχιστον|από\s+και\s+πάνω`;
const RANGE_RE = new RegExp(String.raw`(${BELOW}|${ABOVE})\s+(?:τα\s+|τις\s+|τους\s+|το\s+)?(\d+(?:[.,]\d+)?)\s*(€|ευρώ|ευρω|λεπτά|ώρες|χρόνια|ετών|φορές)?`, 'giu');
const MAJORITY = new RegExp(String.raw`πλειοψηφ|πλειονότητ|οι\s+περισσότερ(οι|ες)|πάνω\s+από\s+(τους|τις|τα)\s+μισ|πανω\s+απο\s+(τους|τις|τα)\s+μισ|η\s+μεγάλη\s+πλειοψηφ`, 'iu');
const GROUPS = ['<25', '25–39', '40–54', '55+', 'Άνδρες', 'Γυναίκες'];
const groupRe = (g: string) => new RegExp(String.raw`(^|[^\p{L}\d])${g.replace('+', '\\+').replace('–', '[–-]')}(?![\d])`, 'iu');
const SEX_WORD: Record<string, RegExp> = { 'Άνδρες': new RegExp('άνδρ|ανδρ', 'i'), 'Γυναίκες': new RegExp('γυναίκ|γυναικ', 'i') };
const PERIOD_RE = /\b(20\d\d)\s*[–-]\s*(20\d\d)\b/g;
const TOTAL_RE = new RegExp('(συνολικά|συνολικα|στο σύνολο|στο συνολο|όλοι οι|ολοι οι|όλο το δείγμα|ολο το δειγμα)', 'i');

export type SemIssue = { rule: 'range' | 'majority' | 'group' | 'base'; detail: string };

// Κάθε επιλογή μιας ερώτησης με το εύρος της (από την ετικέτα) — για αθροίσματα «κάτω/πάνω από Χ»
function optionsOf(q: string, all: Iterable<Fact>) {
  const opts = Array.from(all).filter((f) => f.q === q && f.kind === 'option' && typeof f.value === 'number');
  const { ranges } = bucketRanges(opts.map((o) => String(o.label ?? '')));
  return opts.map((o, i) => ({ f: o, r: ranges[i] }));
}

export function semanticIssues(text: string, refs: Fact[], all: Map<string, Fact> | Fact[]): SemIssue[] {
  const out: SemIssue[] = [];
  const facts = Array.isArray(all) ? all : Array.from(all.values());
  const pcts = pctsIn(text);
  // (1) εύρος
  for (const m of Array.from(text.matchAll(RANGE_RE))) {
    const below = new RegExp(`^(?:${BELOW})$`, 'iu').test(m[1].replace(/\s+/g, ' ').trim());
    const X = num(m[2]);
    for (const q of Array.from(new Set(refs.filter((f) => f.kind === 'option' && f.q).map((f) => f.q as string)))) {
      const opts = optionsOf(q, facts);
      if (opts.length < 2 || opts.some((o) => !o.r)) continue;                       // ετικέτες χωρίς εύρος → ο κανόνας δεν εφαρμόζεται
      const inSet = opts.filter((o) => (below ? o.r![1] <= X : o.r![0] >= X));
      const exact = Math.round(inSet.reduce((a, o) => a + (o.f.value as number), 0) * 10) / 10;
      for (const p of pcts) {
        if (close(p, exact, 0.25)) continue;                                           // σωστό άθροισμα των ζωνών
        const asOne = opts.find((o) => close(p, o.f.value as number));
        if (!asOne) continue;                                                          // άλλος αριθμός — τον ελέγχει ο έλεγχος αριθμών
        if (inSet.length === 1 && inSet[0] === asOne) continue;
        out.push({ rule: 'range', detail: `«${m[0].trim()}» με ${String(p).replace('.', ',')}% — αυτό είναι μόνο η ζώνη «${asOne.f.label}»· το «${m[1]} ${m[2]}» είναι ${String(exact).replace('.', ',')}% (${inSet.length} ζώνες)` });
      }
    }
  }
  // (2) πλειοψηφία
  if (MAJORITY.test(text)) {
    const vals = pcts.length ? pcts : refs.filter((f) => typeof f.value === 'number' && f.unit === '%').map((f) => f.value as number);
    if (vals.length && !vals.some((v) => v > 50)) out.push({ rule: 'majority', detail: `«πλειοψηφία/οι περισσότεροι» με ${vals.map((v) => String(v).replace('.', ',') + '%').join(', ')} (≤50%)` });
  }
  // (3) ομάδα / περίοδος: κάθε ποσοστό του κειμένου πρέπει να ανήκει στην ομάδα/περίοδο που κατονομάζεται
  const named = [...GROUPS.filter((g) => groupRe(g).test(text) || (SEX_WORD[g]?.test(text) ?? false)), ...Array.from(text.matchAll(PERIOD_RE)).map((m) => `${m[1]}–${m[2]}`)];
  if (named.length && pcts.length) {
    for (const p of pcts) {
      const cands = refs.filter((f) => typeof f.value === 'number' && close(p, f.value as number));
      if (!cands.length) continue;                                                     // αριθμός άλλης φύσης — τον ελέγχει ο έλεγχος αριθμών
      const grouped = cands.filter((f) => f.group);
      if (!grouped.length) {
        if (cands.every((f) => f.kind === 'option' || f.kind === 'kpi')) out.push({ rule: 'group', detail: `${String(p).replace('.', ',')}% είναι του ΣΥΝΟΛΟΥ, όχι της ομάδας ${named.join('/')}` });
        continue;
      }
      if (!grouped.some((f) => named.some((g) => String(f.group).replace('-', '–').includes(g)))) out.push({ rule: 'group', detail: `${String(p).replace('.', ',')}% ανήκει σε «${grouped[0].group}», όχι σε ${named.join('/')}` });
    }
  }
  // (4) βάση: ποσοστό ομάδας ως «συνολικά»
  if (TOTAL_RE.test(text)) {
    for (const p of pcts) {
      const cands = refs.filter((f) => typeof f.value === 'number' && close(p, f.value as number));
      if (cands.length && cands.every((f) => f.kind === 'group' || f.kind === 'trend')) out.push({ rule: 'base', detail: `${String(p).replace('.', ',')}% είναι ποσοστό ομάδας/περιόδου, όχι του συνόλου` });
    }
  }
  return out;
}
