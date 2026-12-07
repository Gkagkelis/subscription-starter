// HYPERADAR 2027 — Φάση 3 · Τράπεζα τεκμηρίων (evidence pack)
// ΚΑΘΕ αριθμός που μπορεί να εμφανιστεί σε Insights / Advisor / Strategic Intelligence βγαίνει ΕΔΩ, από κώδικα,
// από τα αποθηκευμένα αποτελέσματα της έρευνας (studies.results = ό,τι είδε ο πελάτης). Το LLM δεν υπολογίζει τίποτα:
// διαλέγει, ερμηνεύει και παραπέμπει σε κωδικούς τεκμηρίων (F12, F40 …). Ο ελεγκτής (claims.ts) απορρίπτει ό,τι δεν ταιριάζει.
// Διαφορές ομάδων, πτώσεις χοάνης, κοινά μοτίβα και πιθανές αντιφάσεις υπολογίζονται επίσης εδώ (SPEC §20: «τα μαθηματικά από κώδικα»).
// Καμία κλήση AI, καμία εγγραφή — καθαρή συνάρτηση, ίδιο αποτέλεσμα κάθε φορά.

import { top2Of, bottom2Of } from './scale';
import { bucketRanges } from './microcore';

export type Basis = 'measured' | 'estimate_direct' | 'estimate_indirect' | 'estimate_model' | 'derived' | 'corporate' | 'meta';
export type Fact = {
  id: string;            // F1, F2 … (σε σύνθεση πολλών ερευνών: S2.F14)
  q?: string;            // Q1 … (θέση στο ερωτηματολόγιο)
  kind: 'option' | 'kpi' | 'group' | 'trend' | 'row' | 'theme' | 'numeric' | 'funnel' | 'gap' | 'ab' | 'meta' | 'pattern' | 'corporate';
  label: string;
  group?: string;
  value?: number;
  unit?: '%' | 'μ.' | 'n' | string; // μ. = ποσοστιαίες μονάδες (διαφορά)
  basis: Basis;
  text: string;          // αναγνώσιμη μορφή για το prompt και για «Πού βασίζεται αυτό;»
  weight: number;        // προτεραιότητα στο prompt (όχι στον ελεγκτή — αυτός βλέπει ΟΛΑ)
  study?: string;
  qtext?: string;        // διατύπωση της ερώτησης (για «Πού βασίζεται αυτό;» και αριθμούς της διατύπωσης, π.χ. «στα 450€»)
  set?: string;          // ομάδες της ίδιας ερώτησης/διάστασης (ηλικία ή φύλο) → έλεγχος «υψηλότερο/χαμηλότερο»
  rank?: 'max' | 'min' | 'mid';
};
export type Candidate = { kind: 'funnel_inversion' | 'interest_intent_gap' | 'qc_warning' | 'low_evidence'; q?: string[]; refs: string[]; text: string };
export type Pack = {
  study: { id?: string | null; title?: string | null; brief: string; goal?: string | null; type?: string | null; created_at?: string | null; engine_version?: string | null };
  questions: { q: string; id?: string; text: string; type: string; options?: string[]; basis: Basis | 'none'; section?: string | null }[];
  facts: Fact[];
  patterns: Fact[];
  candidates: Candidate[];
  has: { groups: boolean; sex: boolean; trend: boolean; funnel: boolean; ab: boolean; grid: boolean; open: boolean; numeric: boolean };
  method: Method;
};
export type Method = {
  profiles: number | null;
  questions: number;
  period: string | null;
  region: string | null;
  audience: string | null;
  counts: { measured: number; direct: number; indirect: number; model: number; none: number };
  sources: string[];       // κατηγορίες πηγών που ΠΡΑΓΜΑΤΙΚΑ χρησιμοποιήθηκαν (ορατές στον πελάτη — βλ. P-16)
  text: string[];          // μεθοδολογία σε απλά ελληνικά
  limits: string[];        // ουσιαστικοί περιορισμοί
  warnings: string[];      // προειδοποιήσεις αξιοπιστίας
  confidence: string | null;
};

const r1 = (x: number) => Math.round(x * 10) / 10;
export const fmt = (x: number) => String(r1(x)).replace('.', ',');

// ίδια λογική με ό,τι βλέπει ο πελάτης (scale.ts): το θετικό άκρο της κλίμακας, ό,τι σειρά κι αν έχουν οι επιλογές
const top2 = (d: { label: string; pct: number }[]) => (d.length >= 4 ? top2Of(d) : 0);
const bottom2 = (d: { label: string; pct: number }[]) => (d.length >= 4 ? bottom2Of(d) : 0);
function metric(type: string, dist: { label: string; pct: number }[], ref?: number): { label: string; value: number } | null {
  if (!dist?.length) return null;
  if (type === 'likert' && dist.length >= 4) return { label: 'θετικές απαντήσεις (δύο υψηλότερες βαθμίδες)', value: top2(dist) };
  if (type === 'binary') return { label: `«${dist[0].label}»`, value: r1(dist[0].pct) };
  const i = ref ?? dist.reduce((bi, d, k, a) => (d.pct > a[bi].pct ? k : bi), 0);
  return dist[i] ? { label: `«${dist[i].label}»`, value: r1(dist[i].pct) } : null;
}
const basisOf = (r: any): Basis | 'none' =>
  r.kind === 'measured' ? 'measured'
    : r.kind === 'estimate' ? (r.evidence === 'direct' ? 'estimate_direct' : r.evidence === 'indirect' ? 'estimate_indirect' : 'estimate_model')
      : 'none';
export const BASIS_LABEL: Record<Basis | 'none', string> = {
  measured: 'μετρημένο σε πάνελ πραγματικών ερευνών',
  estimate_direct: 'συνθετική εκτίμηση με άμεση τεκμηρίωση',
  estimate_indirect: 'συνθετική εκτίμηση με έμμεση τεκμηρίωση',
  estimate_model: 'συνθετική εκτίμηση του μοντέλου',
  derived: 'υπολογισμός από τα αποτελέσματα',
  corporate: 'δεδομένα της εταιρείας (δεν επαληθεύτηκαν από το Hyperadar)',
  meta: 'στοιχείο της έρευνας',
  none: 'χωρίς αξιόπιστη εκτίμηση'
};

export function buildPack(study: { id?: string | null; title?: string | null; brief?: string | null; goal?: string | null; research_type?: string | null; created_at?: string | null; engine_version?: string | null; results: any; qc?: any }, o: { prefix?: string; maxQ?: number } = {}): Pack {
  const res = study.results ?? {};
  const list: any[] = (Array.isArray(res.results) ? res.results : []).filter(Boolean).slice(0, o.maxQ ?? 200);
  const facts: Fact[] = [];
  const P = o.prefix ? `${o.prefix}.` : '';
  let k = 0;
  let curQText: string | undefined;
  const add = (f: Omit<Fact, 'id'>) => { const x = { ...f, id: `${P}F${++k}`, value: f.value == null ? undefined : r1(f.value), qtext: f.q ? curQText : undefined } as Fact; facts.push(x); return x; };
  const questions: Pack['questions'] = [];
  const groupTop: { q: string; group: string; ref: string }[] = [];
  const has = { groups: false, sex: false, trend: false, funnel: false, ab: false, grid: false, open: false, numeric: false };
  const sample = res.sample ?? {};

  // ── στοιχεία της έρευνας (μεθοδολογία) ──
  const n = Number(sample.n) || null;
  if (n) add({ kind: 'meta', label: 'συνθετικά προφίλ', value: n, unit: 'n', basis: 'meta', weight: 9, text: `Πλήθος συνθετικών προφίλ: ${n} (δεν είναι πραγματικοί ερωτώμενοι)` });
  add({ kind: 'meta', label: 'ερωτήσεις', value: list.length, unit: 'n', basis: 'meta', weight: 9, text: `Ερωτήσεις με αποτέλεσμα: ${list.length}` });
  // το αρχικό αίτημα ως τεκμήριο: οι αριθμοί του (π.χ. «στα 450€») επιτρέπονται ΜΟΝΟ με παραπομπή σε αυτό
  const brief0 = String(study.brief ?? res.brief ?? '').trim();
  if (brief0) add({ kind: 'meta', label: 'αρχικό αίτημα', basis: 'meta', weight: 9, text: `Αρχικό αίτημα του πελάτη: «${brief0.slice(0, 500)}»` });
  if (study.goal) add({ kind: 'meta', label: 'στόχος', basis: 'meta', weight: 8, text: `Στόχος της έρευνας: «${String(study.goal).slice(0, 300)}»` });

  list.forEach((r, i) => {
    const q = `Q${i + 1}`;
    const b = basisOf(r);
    questions.push({ q, id: r.id, text: String(r.text ?? '').slice(0, 300), type: String(r.type ?? ''), options: Array.isArray(r.options) ? r.options.slice(0, 20) : undefined, basis: b, section: r.section ?? null });
    if (b === 'none') return; // υπόθεση χωρίς αριθμούς → κανένα τεκμήριο
    const basis = b as Basis;
    curQText = String(r.text ?? '').slice(0, 300);
    const qt = q;   // η διατύπωση δίνεται ΜΙΑ φορά στη λίστα ερωτήσεων του prompt (λιγότερα tokens) — εδώ μόνο ο κωδικός
    const dist: { label: string; pct: number }[] | null = Array.isArray(r.distribution) ? r.distribution : null;
    if (dist && r.type !== 'numeric') {
      for (const d of dist.slice(0, 15)) add({ q, kind: 'option', label: d.label, value: d.pct, unit: '%', basis, weight: 5, text: `${qt} — «${d.label}»: ${fmt(d.pct)}%` });
      // Ζώνες τιμών/ποσοτήτων: τα αθροίσματα «έως Χ» / «από Χ και πάνω» τα υπολογίζει ο ΚΩΔΙΚΑΣ (D-035 Β) — ποτέ το μοντέλο
      const br = dist.length >= 3 && dist.length <= 8 ? bucketRanges(dist.map((d) => d.label)).ranges : [];
      if (br.length && br.every(Boolean) && br.every((x, i) => i === 0 || x![0] >= br[i - 1]![0])) {
        let acc = 0;
        for (let k = 0; k < dist.length - 1; k++) {
          acc = Math.round((acc + dist[k].pct) * 10) / 10;
          const hi = br[k]![1], lo = br[k + 1]![0];
          add({ q, kind: 'kpi', label: `έως ${fmt(hi)}`, value: acc, unit: '%', basis, weight: 4, text: `${qt} — σύνολο ζωνών έως ${fmt(hi)} (δηλ. κάτω από ${fmt(lo)}): ${fmt(acc)}% (άθροισμα από κώδικα)` });
          add({ q, kind: 'kpi', label: `από ${fmt(lo)} και πάνω`, value: Math.round((100 - acc) * 10) / 10, unit: '%', basis, weight: 3, text: `${qt} — σύνολο ζωνών από ${fmt(lo)} και πάνω: ${fmt(Math.round((100 - acc) * 10) / 10)}% (άθροισμα από κώδικα)` });
        }
      }
      if (r.type === 'likert' && dist.length >= 4) {
        add({ q, kind: 'kpi', label: 'θετικές (2 υψηλότερες βαθμίδες)', value: top2(dist), unit: '%', basis, weight: 8, text: `${qt} — θετικές απαντήσεις (δύο υψηλότερες βαθμίδες): ${fmt(top2(dist))}%` });
        add({ q, kind: 'kpi', label: 'αρνητικές (2 χαμηλότερες βαθμίδες)', value: bottom2(dist), unit: '%', basis, weight: 6, text: `${qt} — αρνητικές απαντήσεις (δύο χαμηλότερες βαθμίδες): ${fmt(bottom2(dist))}%` });
      }
    }
    // ομάδες ηλικίας / φύλου: ΕΝΑΣ συγκρίσιμος δείκτης ανά ομάδα (ίδια επιλογή αναφοράς με το σύνολο) + διαφορά από κώδικα
    const refIdx = dist && r.type === 'single' ? dist.reduce((bi, d, kk, a) => (d.pct > a[bi].pct ? kk : bi), 0) : undefined;
    for (const [field, kind] of [['by_age', 'ηλικία'], ['by_sex', 'φύλο']] as const) {
      const g = r[field];
      if (!g || typeof g !== 'object') continue;
      const vals: { group: string; m: { label: string; value: number }; f: Fact }[] = [];
      for (const [grp, gd] of Object.entries(g)) {
        const m = metric(r.type, gd as any, refIdx);
        if (!m) continue;
        const f = add({ q, kind: 'group', label: m.label, group: String(grp), value: m.value, unit: '%', basis, weight: 6, text: `${qt} — ${kind} ${grp}: ${m.label} ${fmt(m.value)}%` });
        vals.push({ group: String(grp), m, f });
      }
      if (vals.length >= 2) {
        if (field === 'by_age') has.groups = true; else has.sex = true;
        const hi = vals.reduce((a, x) => (x.m.value > a.m.value ? x : a)), lo = vals.reduce((a, x) => (x.m.value < a.m.value ? x : a));
        for (const v of vals) { v.f.set = `${q}:${field}`; v.f.rank = v.m.value >= hi.m.value ? 'max' : v.m.value <= lo.m.value ? 'min' : 'mid'; }
        const d = r1(hi.m.value - lo.m.value);
        if (d >= 5) {
          const f = add({ q, kind: 'gap', label: `διαφορά ${kind}`, group: `${hi.group} έναντι ${lo.group}`, value: d, unit: 'μ.', basis: 'derived', weight: 7,
            text: `${qt} — ${hi.m.label}: ${hi.group} ${fmt(hi.m.value)}% έναντι ${lo.group} ${fmt(lo.m.value)}% → διαφορά ${fmt(d)} ποσοστιαίες μονάδες (υπολογισμός από τα αποτελέσματα)` });
          if (field === 'by_age') groupTop.push({ q, group: hi.group, ref: f.id });
        }
      }
    }
    if (Array.isArray(r.trend) && r.trend.length >= 2) {
      has.trend = true;
      // ο δείκτης της χρονοσειράς = η ίδια τιμή με το «value» της μετρημένης ερώτησης → ονομάζουμε την επιλογή
      const tl = dist && r.value != null ? dist.find((d) => Math.abs(d.pct - Number(r.value)) < 0.06)?.label : null;
      for (const t of r.trend) add({ q, kind: 'trend', label: tl ? `«${tl}»` : 'χρονική σειρά', group: t.period, value: t.pct, unit: '%', basis: 'measured', weight: 5, text: `${qt} — ${tl ? `«${tl}» ` : ''}περίοδος ${t.period}: ${fmt(t.pct)}% (μετρημένο)` });
    }
    if (Array.isArray(r.grid)) {
      has.grid = true;
      for (const g of r.grid.slice(0, 20)) add({ q, kind: 'row', label: g.row, value: g.t2b, unit: '%', basis, weight: 6, text: `${qt} — «${g.row}»: θετικές ${fmt(g.t2b)}% (μέσος όρος κλίμακας ${String(g.mean).replace('.', ',')})` });
    }
    if (Array.isArray(r.shares)) for (const s of r.shares.slice(0, 20)) add({ q, kind: 'row', label: s.row, value: s.pct, unit: '%', basis, weight: 6, text: `${qt} — μερίδιο «${s.row}»: ${fmt(s.pct)}%` });
    if (Array.isArray(r.themes)) {
      has.open = true;
      for (const t of r.themes.slice(0, 7)) add({ q, kind: 'theme', label: t.theme, value: t.pct, unit: '%', basis, weight: 5, text: `${qt} — θέμα «${t.theme}»: το αναφέρει το ${fmt(t.pct)}%` });
      if (r.none_pct != null) add({ q, kind: 'theme', label: 'τίποτα / δεν ξέρω', value: r.none_pct, unit: '%', basis, weight: 3, text: `${qt} — τίποτα / δεν ξέρω: ${fmt(r.none_pct)}%` });
    }
    if (r.numeric && r.numeric.median != null) {
      has.numeric = true;
      const u = r.numeric.unit || '';
      add({ q, kind: 'numeric', label: 'διάμεση τιμή', value: r.numeric.median, unit: u, basis, weight: 7, text: `${qt} — διάμεση τιμή: ${String(r.numeric.median).replace('.', ',')} ${u}`.trim() });
      add({ q, kind: 'numeric', label: 'μεσαίο 50% (από)', value: r.numeric.p25, unit: u, basis, weight: 4, text: `${qt} — μεσαίο 50% από ${String(r.numeric.p25).replace('.', ',')} ${u}`.trim() });
      add({ q, kind: 'numeric', label: 'μεσαίο 50% (έως)', value: r.numeric.p75, unit: u, basis, weight: 4, text: `${qt} — μεσαίο 50% έως ${String(r.numeric.p75).replace('.', ',')} ${u}`.trim() });
    }
  });

  // ── χοάνη (από τα αποτελέσματα) + πτώσεις από κώδικα ──
  const candidates: Candidate[] = [];
  const funnel: any[] = Array.isArray(res.funnel) ? res.funnel : [];
  const qOf = (text: string) => questions.find((x) => x.text === String(text ?? '').slice(0, 300))?.q;
  if (funnel.length >= 2) {
    has.funnel = true;
    const ff = funnel.map((s) => add({ q: qOf(s.question), kind: 'funnel', label: s.stage, value: s.pct, unit: '%', basis: s.kind === 'measured' ? 'measured' : 'estimate_model', weight: 8, text: `Χοάνη — ${s.stage}: ${fmt(s.pct)}%${qOf(s.question) ? ` (${qOf(s.question)})` : ''}` }));
    for (let i = 1; i < funnel.length; i++) {
      const d = r1(funnel[i - 1].pct - funnel[i].pct);
      const f = add({ kind: 'gap', label: 'πτώση χοάνης', group: `${funnel[i - 1].stage} → ${funnel[i].stage}`, value: Math.abs(d), unit: 'μ.', basis: 'derived', weight: 7,
        text: `Χοάνη ${funnel[i - 1].stage} ${fmt(funnel[i - 1].pct)}% → ${funnel[i].stage} ${fmt(funnel[i].pct)}%: ${d >= 0 ? 'πτώση' : 'άνοδος'} ${fmt(Math.abs(d))} ποσοστιαίων μονάδων (υπολογισμός)` });
      if (d < -3) candidates.push({ kind: 'funnel_inversion', refs: [ff[i - 1].id, ff[i].id, f.id], text: `Το στάδιο «${funnel[i].stage}» είναι ΥΨΗΛΟΤΕΡΟ από το προηγούμενο «${funnel[i - 1].stage}» — λογικά δεν θα έπρεπε· πιθανή διαφορά στη διατύπωση ή στη βάση των ερωτήσεων.` });
      if (d >= 25 && /Ενδιαφέρον/.test(funnel[i - 1].stage)) candidates.push({ kind: 'interest_intent_gap', refs: [ff[i - 1].id, ff[i].id, f.id], text: `Μεγάλη απόσταση ανάμεσα σε ενδιαφέρον και πρόθεση — το ενδιαφέρον δεν μεταφράζεται αυτόματα σε πρόθεση.` });
    }
  }
  // ── A/B ──
  const ab = res.ab;
  if (ab && Array.isArray(ab.variants) && ab.variants.length >= 2) {
    has.ab = true;
    for (const v of ab.variants) {
      if (v.preference != null) add({ kind: 'ab', label: 'προτίμηση', group: v.name ?? v.key, value: v.preference, unit: '%', basis: 'estimate_model', weight: 8, text: `Εκδοχή «${v.name ?? v.key}» — προτίμηση ${fmt(v.preference)}%` });
      if (v.appeal_t2b != null) add({ kind: 'ab', label: 'ελκυστικότητα', group: v.name ?? v.key, value: v.appeal_t2b, unit: '%', basis: 'estimate_model', weight: 6, text: `Εκδοχή «${v.name ?? v.key}» — ελκυστική (2 υψηλότερες βαθμίδες) ${fmt(v.appeal_t2b)}%` });
      if (v.intent_t2b != null) add({ kind: 'ab', label: 'πρόθεση', group: v.name ?? v.key, value: v.intent_t2b, unit: '%', basis: 'estimate_model', weight: 6, text: `Εκδοχή «${v.name ?? v.key}» — πρόθεση (2 υψηλότερες βαθμίδες) ${fmt(v.intent_t2b)}%` });
    }
    if (ab.margin != null) add({ kind: 'ab', label: 'διαφορά εκδοχών', value: ab.margin, unit: 'μ.', basis: 'derived', weight: 8, text: `Διαφορά πρώτης-δεύτερης εκδοχής: ${fmt(ab.margin)} μονάδες — ετυμηγορία: ${ab.verdict_label ?? '—'}` });
  }
  // ── κοινά μοτίβα (συνδυαστική ανάλυση από κώδικα): ποια ηλικιακή ομάδα «κερδίζει» σε πολλές ερωτήσεις ──
  const patterns: Fact[] = [];
  const byGroup = new Map<string, { q: string; ref: string }[]>();
  for (const g of groupTop) byGroup.set(g.group, [...(byGroup.get(g.group) ?? []), { q: g.q, ref: g.ref }]);
  for (const [grp, xs] of Array.from(byGroup.entries())) if (xs.length >= 2) {
    const f = add({ kind: 'pattern', label: 'κοινό μοτίβο ηλικίας', group: grp, basis: 'derived', weight: 8,
      text: `Η ομάδα ${grp} έχει τον υψηλότερο δείκτη σε ${xs.length} ερωτήσεις (${xs.map((x) => x.q).join(', ')}) με διαφορά ≥5 μονάδες — βλ. ${xs.map((x) => x.ref).join(', ')}` });
    patterns.push(f);
  }
  // ── προειδοποιήσεις από τον (εσωτερικό) έλεγχο ποιότητας — μόνο η ουσία, χωρίς εσωτερικές λεπτομέρειες ──
  const qcItems: any[] = Array.isArray(study.qc?.items) ? study.qc.items : [];
  const flagged = new Set(qcItems.filter((x) => x && (x.sev === 'error' || x.sev === 'warn') && !x.fixed && x.q).map((x) => String(x.q)));
  for (const qq of questions) if (qq.id && flagged.has(qq.id)) candidates.push({ kind: 'qc_warning', q: [qq.q], refs: facts.filter((f) => f.q === qq.q).slice(0, 2).map((f) => f.id), text: `${qq.q}: ο έλεγχος ποιότητας σημείωσε ότι το αποτέλεσμα θέλει προσοχή στην ερμηνεία.` });

  const method = methodOf(res, questions, study);
  return { study: { id: study.id ?? null, title: study.title ?? null, brief: String(study.brief ?? res.brief ?? ''), goal: study.goal ?? null, type: study.research_type ?? null, created_at: study.created_at ?? null, engine_version: study.engine_version ?? null }, questions, facts, patterns, candidates, has, method };
}

// Μεθοδολογία, πηγές, περιορισμοί, προειδοποιήσεις — ΚΩΔΙΚΑΣ, πάντα ορατά στον πελάτη (απαίτηση ιδιοκτήτη 7/12)
export function methodOf(res: any, questions: Pack['questions'], study: any): Method {
  const s = res.sample ?? {};
  const c = { measured: 0, direct: 0, indirect: 0, model: 0, none: 0 };
  for (const q of questions) {
    if (q.basis === 'measured') c.measured++; else if (q.basis === 'estimate_direct') c.direct++; else if (q.basis === 'estimate_indirect') c.indirect++; else if (q.basis === 'estimate_model') c.model++; else c.none++;
  }
  const total = questions.length || 1;
  const sources: string[] = [];
  if (c.measured) sources.push('Πάνελ πραγματικών ερευνών κοινής γνώμης (ανώνυμα μικροδεδομένα) — μετρημένα αποτελέσματα');
  if (c.direct || c.indirect) sources.push('Δημοσιευμένα ευρήματα ερευνών και επίσημα στατιστικά, προσαρμοσμένα στο κοινό της έρευνας');
  if (res.market_ctx) sources.push('Επίσημα στοιχεία αγοράς (τιμές, δαπάνη νοικοκυριών, εισόδημα, λιανική)');
  if (c.model || c.direct || c.indirect) sources.push('Στατιστικό μοντέλο εκτίμησης του Hyperadar (συνθετικές εκτιμήσεις)');
  const period = s.as_of ? `όπως θα απαντούσε το κοινό την περίοδο ${s.as_of}` : Array.isArray(s.years) ? `ιστορικά δεδομένα ${s.years[0]}–${s.years[1]} και πρόσφατα στοιχεία` : null;
  const text = [
    `Συνθετική έρευνα: ${s.n ?? '—'} συνθετικά προφίλ που αναπαράγουν το κοινό-στόχο. Δεν πρόκειται για ισάριθμους πραγματικούς ανθρώπους που ρωτήθηκαν.`,
    `Κοινό: ${s.audience ? `${s.audience} · ` : ''}${s.region ?? 'Πανελλαδικά'} · ${s.sex ?? 'όλα τα φύλα'}${Array.isArray(s.ages) && s.ages.length ? ` · ηλικίες ${s.ages.join(', ')}` : ''}.`,
    `Τεκμηρίωση ανά ερώτηση: ${c.measured} μετρημένες, ${c.direct} με άμεση τεκμηρίωση, ${c.indirect} με έμμεση, ${c.model} μόνο από το μοντέλο${c.none ? `, ${c.none} χωρίς αξιόπιστη εκτίμηση` : ''}.`,
    'Οι αριθμοί των αναλύσεων υπολογίζονται από κώδικα πάνω στα αποτελέσματα· η AI ερμηνεύει και παραπέμπει σε συγκεκριμένες ερωτήσεις.'
  ];
  const limits = [
    'Τα αποτελέσματα είναι προσομοίωση και όχι μέτρηση της αγοράς· χρειάζονται επαλήθευση με πραγματικά δεδομένα πριν από σημαντικές αποφάσεις.',
    'Δεν εφαρμόζεται στατιστικό περιθώριο σφάλματος δειγματοληπτικής έρευνας — δεν υπάρχει έγκυρη μεθοδολογική βάση για συνθετικά προφίλ.'
  ];
  if (s.audience) limits.push('Τα επίσημα στατιστικά αφορούν τον γενικό πληθυσμό· για την υποομάδα χρησιμοποιήθηκαν μόνο ως πλαίσιο.');
  if (s.band_note) limits.push(String(s.band_note));
  const warnings: string[] = [];
  if (c.model / total > 0.5) warnings.push(`Πάνω από τις μισές ερωτήσεις (${c.model} από ${total}) στηρίζονται μόνο στο μοντέλο εκτίμησης: τα αποτελέσματα είναι κατευθυντικά.`);
  if (c.none) warnings.push(`${c.none} ερωτήσεις δεν έχουν αξιόπιστη εκτίμηση και δεν χρησιμοποιούνται στην ανάλυση.`);
  // Επίπεδο τεκμηρίωσης: υπολογίζεται ΕΔΩ από την τεκμηρίωση κάθε ερώτησης (ίδιος κανόνας με qc.confidenceOf) — όχι αντιγραφή
  // της ετικέτας της έρευνας (παλιότερες έρευνες έβγαζαν «Ισχυρή» με 93/100 μόνο-μοντέλο). Κρατάμε το αυστηρότερο από τα δύο.
  const sc = Math.min(95, Math.round(30 + ((c.measured * 7 + c.direct * 5 + c.indirect * 3.5 + c.model * 1.5) / total) * 10 + Math.min(6, 2 * (Array.isArray(res.published_count) ? 0 : Number(res.published_count) || 0))));
  const ours = sc >= 75 ? 'Ισχυρή' : sc >= 55 ? 'Καλή' : 'Κατευθυντική';
  const rank = (l: any) => ['Κατευθυντική', 'Καλή', 'Ισχυρή'].indexOf(l);
  const level = res.confidence_label && rank(res.confidence_label) >= 0 && rank(res.confidence_label) < rank(ours) ? res.confidence_label : ours;
  if (level === 'Κατευθυντική') warnings.push('Το συνολικό επίπεδο τεκμηρίωσης της έρευνας είναι «Κατευθυντικό».');
  return { profiles: Number(s.n) || null, questions: questions.length, period, region: s.region ?? null, audience: s.audience ?? null, counts: c, sources, text, limits, warnings, confidence: level };
}

// Το prompt δεν χωράει πάντα όλα τα τεκμήρια (100 ερωτήσεις × ομάδες): διαλέγουμε με προτεραιότητα, κρατώντας ΟΛΕΣ τις ερωτήσεις
// εκπροσωπημένες. Ο ελεγκτής δέχεται ΜΟΝΟ κωδικούς που είδε το μοντέλο (αυτό το υποσύνολο).
export function promptFacts(p: Pack, budget = 900): Fact[] {
  const all = [...p.facts];
  if (all.length <= budget) return all;
  const chosen = new Set<string>();
  // 1) οι καλύτεροι 2 ανά ερώτηση (δείκτης/μεγαλύτερη επιλογή)
  const byQ = new Map<string, Fact[]>();
  for (const f of all) if (f.q) byQ.set(f.q, [...(byQ.get(f.q) ?? []), f]);
  for (const fs of Array.from(byQ.values())) for (const f of [...fs].sort((a, b) => b.weight - a.weight || (b.value ?? 0) - (a.value ?? 0)).slice(0, 2)) chosen.add(f.id);
  // 2) μοτίβα, χοάνη, A/B, meta, διαφορές
  for (const f of all) if (['pattern', 'funnel', 'ab', 'meta', 'gap'].includes(f.kind)) chosen.add(f.id);
  // 3) γέμισμα με βάρος
  for (const f of [...all].sort((a, b) => b.weight - a.weight)) { if (chosen.size >= budget) break; chosen.add(f.id); }
  return all.filter((f) => chosen.has(f.id));
}

// ── Συγκρισιμότητα ερευνών (SPEC §19): περίοδος, διατύπωση, κοινό, μεθοδολογία, έκδοση μηχανής, περιορισμοί ──
export type Comparability = {
  pair: [string, string];
  same_wording: { a: string; b: string; text: string }[];   // ίδια ερώτηση και στις δύο (κανονικοποιημένη διατύπωση + επιλογές)
  checks: { period: boolean; audience: boolean; method: boolean; engine: boolean; options: boolean };
  verdict: 'comparable' | 'partly' | 'not_comparable';
  notes: string[];
};
const norm = (t: string) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(new RegExp(String.raw`[^\p{L}\p{N} ]`, 'gu'), ' ').replace(/\s+/g, ' ').trim();
export function comparability(a: { ref: string; pack: Pack; sample?: any }, b: { ref: string; pack: Pack; sample?: any }): Comparability {
  const sa = a.sample ?? {}, sb = b.sample ?? {};
  const same: Comparability['same_wording'] = [];
  let optsOk = true;
  for (const qa of a.pack.questions) {
    if (qa.basis === 'none') continue;   // υπόθεση χωρίς αριθμούς — τίποτα να συγκριθεί
    const qb = b.pack.questions.find((x) => x.basis !== 'none' && norm(x.text) === norm(qa.text) && x.type === qa.type);
    if (!qb) continue;
    const oa = (qa.options ?? []).map(norm).join('|'), ob = (qb.options ?? []).map(norm).join('|');
    if (oa !== ob) { optsOk = false; continue; }
    same.push({ a: qa.q, b: qb.q, text: qa.text.slice(0, 120) });
  }
  const audience = norm(sa.audience ?? '') === norm(sb.audience ?? '') && norm(sa.region ?? '') === norm(sb.region ?? '') && norm(sa.sex ?? '') === norm(sb.sex ?? '') && JSON.stringify(sa.ages ?? []) === JSON.stringify(sb.ages ?? []);
  const ma = a.pack.method.counts, mb = b.pack.method.counts;
  const shareA = ma.measured / Math.max(1, a.pack.questions.length), shareB = mb.measured / Math.max(1, b.pack.questions.length);
  const method = Math.abs(shareA - shareB) <= 0.25 && (a.pack.study.type === b.pack.study.type || !a.pack.study.type || !b.pack.study.type);
  const engine = (a.pack.study.engine_version ?? '') === (b.pack.study.engine_version ?? '');
  const period = (sa.as_of ?? null) === (sb.as_of ?? null);
  const notes: string[] = [];
  if (!same.length) notes.push('Δεν υπάρχουν ερωτήσεις με ίδια διατύπωση και ίδιες επιλογές — σύγκριση μόνο ποιοτική, όχι αριθμητική.');
  if (!audience) notes.push('Διαφορετικό κοινό (ομάδα, περιοχή, φύλο ή ηλικίες): οι διαφορές μπορεί να οφείλονται στο κοινό και όχι στην αγορά.');
  if (!method) notes.push('Διαφορετικό μείγμα μεθοδολογίας (μετρημένα/εκτιμήσεις) ή τύπος έρευνας.');
  if (!engine) notes.push('Διαφορετική έκδοση του μηχανισμού εκτίμησης: μέρος της διαφοράς μπορεί να είναι τεχνικό.');
  if (!period) notes.push('Διαφορετική περίοδος αναφοράς.');
  if (!optsOk) notes.push('Ορισμένες ερωτήσεις έχουν ίδια διατύπωση αλλά διαφορετικές επιλογές απαντήσεων — δεν συγκρίνονται αριθμητικά.');
  notes.push('Η διαφορά ανάμεσα σε δύο προσομοιώσεις ΔΕΝ αποδεικνύει πραγματική μεταβολή της αγοράς.');
  const verdict = same.length && audience && method && engine ? 'comparable' : same.length && (audience || method) ? 'partly' : 'not_comparable';
  return { pair: [a.ref, b.ref], same_wording: same, checks: { period, audience, method, engine, options: optsOk }, verdict, notes };
}
