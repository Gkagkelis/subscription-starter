// Hyperadar — κλίμακες (καθαρός κώδικας)
// Σειρά κλίμακας «χαμηλό → υψηλό», χωρίς «Δεν γνωρίζω»: η κλίμακα μένει όπως τη γράφει ο χρήστης (π.χ. «Πολύ … Καθόλου»)
// αλλά το top-2 μετριέται πάντα στο θετικό άκρο.
const SC_DK = /δεν\s+(γνωρ|ξερ|εφαρμ|απαντ|θυμ)|don.?t know|not applicable|δ\/γ|δ\/α/i;
const SC_NEG = /καθολου|δυσαρεστ|απιθαν|σιγουρα οχι|διαφων|κακ|ποτε|ασημαντ|not at all|dissatisf|unlikely|disagree|never|poor|bad/;
const SC_POS = /παρα πολυ|^πολυ$|ικανοποιημ|πιθαν|σιγουρα ναι|συμφων|εξαιρετ|αριστ|παντα|σημαντικ|very|extremely|agree|likely|satisf|always|excellent/;
const scN = (x: string) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9α-ωσς]+/g, ' ').replace(/ς/g, 'σ').trim();
export function scaleOrder(labels: string[]): number[] {
  const idx = labels.map((_, k) => k).filter((k) => !SC_DK.test(labels[k]));
  if (idx.length < 2) return idx;
  const a = scN(labels[idx[0]]), b = scN(labels[idx[idx.length - 1]]);
  const na = parseFloat(a), nb = parseFloat(b);
  let desc = false;
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) desc = na > nb;
  else desc = SC_POS.test(a) && !SC_NEG.test(a) && SC_NEG.test(b);
  return desc ? idx.slice().reverse() : idx;
}
export function top2Of(dist: { label: string; pct: number }[]): number {
  const o = scaleOrder(dist.map((d) => d.label));
  if (o.length < 2) return 0;
  return Math.round((dist[o[o.length - 1]].pct + dist[o[o.length - 2]].pct) * 10) / 10;
}
export function bottom2Of(dist: { label: string; pct: number }[]): number {
  const o = scaleOrder(dist.map((d) => d.label));
  if (o.length < 2) return 0;
  return Math.round((dist[o[0]].pct + dist[o[1]].pct) * 10) / 10;
}


// Ναι/Όχι → ΠΑΝΤΑ δυαδική (αλλιώς το heatmap/δείκτες δείχνουν το «Όχι» σε κάποιες ερωτήσεις και το «Ναι» σε άλλες)
const YN_N = (x: string) => scN(x);
export function normalizeYesNo<T extends { type: string; options?: string[] }>(q: T): T {
  const o = (q.options ?? []).map(YN_N);
  if ((q.type === 'single' || q.type === 'likert' || q.type === 'binary') && o.length === 2 && /^(ναι|yes)$/.test(o[0]) && /^(οχι|no)$/.test(o[1])) return { ...q, type: 'binary', options: ['Ναι', 'Όχι'] };
  return q;
}
// Ειλικρίνεια: «μετρημένο» λέγεται ΜΟΝΟ ό,τι μετρήθηκε στο πάνελ. Σε εκτιμήσεις ο κώδικας το διορθώνει.
export function honestWhy(t: string, kind: string): string {
  let s = String(t ?? '');
  if (kind === 'measured') return s;
  s = s.replace(/μετρημένα δεδομένα του δείγματος/gi, 'το προφίλ του δείγματος')
    .replace(/μετρημένα δεδομένα/gi, 'στοιχεία του προφίλ')
    .replace(/μετρημένα ποσοστά/gi, 'εκτιμώμενα ποσοστά')
    .replace(/μετρημένων/gi, 'εκτιμώμενων').replace(/μετρημένα/gi, 'εκτιμώμενα').replace(/μετρημένο/gi, 'εκτιμώμενο').replace(/μετρημένη/gi, 'εκτιμώμενη')
    .replace(/μέτρηση/gi, 'εκτίμηση');
  return s;
}
