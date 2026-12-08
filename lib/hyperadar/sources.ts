// HYPERADAR 2027 — Φάση 4 · Επώνυμες πηγές με έλεγχο αδειών (D-034 / P-16)
// Κανόνες: (1) εμφανίζεται ΜΟΝΟ πηγή που χρησιμοποιήθηκε πραγματικά στη συγκεκριμένη έρευνα · (2) επώνυμα ΜΟΝΟ αν η άδεια
// το επιτρέπει (αλλιώς κατηγορία χωρίς όνομα) · (3) ο ρόλος δηλώνεται: «άμεση μέτρηση» / «σημείο αναφοράς» / «πλαίσιο» —
// μια γενική πηγή ΠΟΤΕ ως άμεση τεκμηρίωση συγκεκριμένου ποσοστού · (4) όπου η άδεια ζητά, δήλωση προσαρμογής + αποποίηση.
// Καθαρός κώδικας — ίδιος σε server/τεστ. Οι τίτλοι πινάκων Eurostat έρχονται από τα ΙΔΙΑ τα δεδομένα της Eurostat (όχι από μνήμη).

export type LicenceStatus = 'allowed' | 'allowed_attribution' | 'to_verify' | 'internal_only' | 'blocked';
export type Role = 'direct' | 'benchmark' | 'context';
export type Registry = Record<string, { org: string; licence: string; status: LicenceStatus; url?: string; notice?: string; category: string }>;

export const REGISTRY: Registry = {
  eurostat: {
    org: 'Eurostat — Ευρωπαϊκή Στατιστική Υπηρεσία', status: 'allowed_attribution', category: 'Επίσημα στατιστικά',
    licence: 'Επαναχρησιμοποίηση, και εμπορική, με αναφορά της πηγής (πολιτική Eurostat · Απόφαση 2011/833/ΕΕ)',
    notice: 'Τα στοιχεία μεταφράστηκαν και προσαρμόστηκαν στο δείγμα της έρευνας από το Hyperadar. Η Eurostat δεν φέρει ευθύνη για αυτή την προσαρμογή.'
  },
  // Η άδεια εμπορικής χρήσης ΚΑΘΕ επιμέρους πηγής της ιστορικής βάσης επιβεβαιώνεται από τον ιδιοκτήτη πριν εμφανιστεί επώνυμα
  panel: { org: 'Viewscope', status: 'to_verify', category: 'Ιστορική βάση πραγματικών ερευνών (74.503 ερωτηθέντες, 2000–2025)', licence: 'Προς επιβεβαίωση (D-034)' },
  web: { org: '', status: 'internal_only', category: 'Δημοσιευμένα στοιχεία τρίτων', licence: 'Ανά εκδότη — ονομαστικά μόνο μετά από έλεγχο άδειας (λίστα admin, Φάση 7)' },
  library: { org: '', status: 'internal_only', category: 'Βιβλιοθήκη δημοσιευμένων ευρημάτων', licence: 'Ανά εκδότη — ονομαστικά μόνο μετά από έλεγχο άδειας' },
  model: { org: 'Hyperadar', status: 'allowed', category: 'Μοντέλο εκτίμησης Hyperadar', licence: '—' }
};
export const ROLE_LABEL: Record<Role, string> = {
  direct: 'Άμεση μέτρηση της ίδιας ερώτησης',
  benchmark: 'Σημείο αναφοράς για τις εκτιμήσεις — όχι άμεση μέτρηση συγκεκριμένου ποσοστού',
  context: 'Πλαίσιο αγοράς'
};
const DS_FIX: Record<string, string> = { hbs: 'hbs_str_t211' };
export const datasetOf = (seriesId: string) => { const ds = String(seriesId).split(':')[0]; return DS_FIX[ds] ?? ds; };
export const eurostatLink = (ds: string) => `https://ec.europa.eu/eurostat/databrowser/view/${encodeURIComponent(ds)}/default/table`;

export type OfficialMeta = { id: string; ds?: string; topic?: string; label?: string; year?: string | null; src?: 'el' | 'mix' | 'est' };
export type NamedSource = { org: string; title: string; year: string | null; url: string; dataset: string; used_for: string; role: Role; role_label: string; licence: string; notice?: string };
export type SourceCategory = { label: string; questions: string[]; named: boolean };
export type SourceList = { named: NamedSource[]; categories: SourceCategory[]; rule: string };

// results: τα αποτελέσματα όπως τα βλέπει ο πελάτης (kind / evidence ανά ερώτηση) · official: ΜΟΝΟ οι σειρές που χρησιμοποιήθηκαν
export function clientSources(results: any[], official: OfficialMeta[], reg: Registry = REGISTRY): SourceList {
  const qn = (i: number) => `Q${i + 1}`;
  const by = (pred: (r: any) => boolean) => results.map((r, i) => (r && pred(r) ? qn(i) : null)).filter(Boolean) as string[];
  const measured = by((r) => r.kind === 'measured');
  const evid = by((r) => r.kind !== 'measured' && r.kind !== 'hypothesis' && ['direct', 'indirect'].includes(String(r.evidence)));
  const model = by((r) => r.kind === 'estimate' && !['direct', 'indirect'].includes(String(r.evidence)));
  const hyp = by((r) => r.kind === 'hypothesis');
  const named: NamedSource[] = [];
  const eu = reg.eurostat;
  if (eu && (eu.status === 'allowed' || eu.status === 'allowed_attribution')) {
    const seen = new Set<string>();
    for (const s of official) {
      const ds = s.ds ? (DS_FIX[s.ds] ?? s.ds) : datasetOf(s.id);
      if (!ds || seen.has(ds + (s.year ?? ''))) continue; seen.add(ds + (s.year ?? ''));
      const title = [s.topic, s.label].filter(Boolean).join(' — ').replace(/\s+/g, ' ').trim().slice(0, 200) || `Πίνακας ${ds}`;
      named.push({ org: eu.org, title, year: s.year ?? null, url: eurostatLink(ds), dataset: ds,
        used_for: s.src === 'est' ? 'Εκτίμηση για την Ελλάδα από χώρες με παρόμοιο προφίλ — χρησιμοποιήθηκε ως σημείο αναφοράς' : 'Ελληνικά στοιχεία, προσαρμοσμένα στο κοινό της έρευνας — χρησιμοποιήθηκαν ως σημείο αναφοράς',
        role: 'benchmark', role_label: ROLE_LABEL.benchmark, licence: eu.licence, notice: eu.notice });
    }
  }
  const categories: SourceCategory[] = [];
  const pn = reg.panel;
  if (measured.length) categories.push({ label: pn.status === 'allowed' || pn.status === 'allowed_attribution' ? `${pn.org} — ${pn.category}` : pn.category, questions: measured, named: pn.status === 'allowed' || pn.status === 'allowed_attribution' });
  if (evid.length) categories.push({ label: named.length ? 'Επίσημα στατιστικά / δημοσιευμένα στοιχεία (σημεία αναφοράς)' : reg.web.category, questions: evid, named: false });
  if (model.length) categories.push({ label: reg.model.category, questions: model, named: false });
  if (hyp.length) categories.push({ label: 'Χωρίς επαρκή στοιχεία — προτείνεται μέτρηση πεδίου (χωρίς αριθμούς)', questions: hyp, named: false });
  return { named, categories, rule: 'Εμφανίζονται μόνο πηγές που χρησιμοποιήθηκαν σε αυτή την έρευνα. Επώνυμα, μόνο όπου η άδεια χρήσης το επιτρέπει.' };
}
