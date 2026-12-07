// Hyperadar — συνθετικά δεδομένα ανά ερωτώμενο (server): προφίλ από το πάνελ + 1 κλήση «πώς δένουν οι ερωτήσεις» + κατανομή
// Χρησιμοποιείται από: CSV ανά ερωτώμενο + SPSS, ομάδες (segments), διασταυρώσεις, Personas.
import { llmJson } from './brain';
import { panelDemo } from './engine';
import { allocate, bucketRanges, hashStr, isPricePerception, rng, type MQ, type QStruct, type QLink } from './microcore';
import { bandsToGroups, resolveRegionFull, AGE_GROUP_LABELS, type Sample } from './survey';
import { fx } from './models';

const STRUCT_SYSTEM = `Είσαι στατιστικός ερευνών αγοράς. Σου δίνεται το θέμα και οι ερωτήσεις μιας έρευνας με τις επιλογές τους. Θέλουμε να φτιάξουμε ΣΥΝΕΠΗ συνθετικά δεδομένα ανά ερωτώμενο: κάθε άτομο έχει 4 κρυφά χαρακτηριστικά (τιμές από -∞ έως +∞):
F0 = θετική στάση / ενδιαφέρον για το θέμα ή το προϊόν της έρευνας
F1 = οικονομική άνεση (υψηλό) — αντίθετο της ευαισθησίας στην τιμή (χαμηλό)
F2 = χρήση / εμπλοκή με την κατηγορία (πόσο συχνά αγοράζει/χρησιμοποιεί)
F3 = νεωτερισμός / διάθεση να δοκιμάσει καινούργια πράγματα
Για ΚΑΘΕ ερώτηση δώσε:
- "dir": "last" αν η ΤΕΛΕΥΤΑΙΑ επιλογή είναι το «ψηλό/θετικό/συχνό» άκρο μιας διατεταγμένης κλίμακας, "first" αν είναι η ΠΡΩΤΗ (π.χ. «Καθημερινά … Ποτέ» → first· «Ναι/Όχι» → first), "none" αν οι επιλογές ΔΕΝ είναι διατεταγμένες (μάρκες, κανάλια, λόγοι)
- για διατεταγμένες: "load": [F0,F1,F2,F3] — πόσο κάθε χαρακτηριστικό σπρώχνει προς το ψηλό άκρο (−0.8 … 0.8· 0 αν δεν σχετίζεται)
- για μη διατεταγμένες: "opt": [[F0,F1,F2,F3] για ΚΑΘΕ επιλογή, ίδια σειρά] — ποιοι διαλέγουν την κάθε επιλογή (π.χ. ακριβότερη μάρκα: F1 θετικό· φθηνότερη: F1 αρνητικό· «καινούργιο» κανάλι: F3 θετικό)
- "usage": true αν η ερώτηση αφορά ΜΟΝΟ όσους ήδη αγοράζουν/χρησιμοποιούν — π.χ. «από πού αγοράζετε συνήθως», «πόσο ικανοποιημένοι είστε από τη μάρκα σας», «θα προτείνατε τη μάρκα που αγοράζετε», «πόσα ξοδεύετε τον μήνα σε…»· false για ερωτήσεις που αφορούν όλους — π.χ. «θα δοκιμάζατε ένα νέο προϊόν», «πόσο σημαντικά είναι…», τιμές που θα πλήρωναν
- "tilt": {"age": [...], "sex": [...]} — για ΚΑΘΕ επιλογή (για πίνακα: για ΚΑΘΕ γραμμή, προς το θετικό/ψηλό άκρο) ένας αριθμός −2…+2: age + = πιο συχνό στους ΜΕΓΑΛΥΤΕΡΟΥΣ, − = στους ΝΕΟΤΕΡΟΥΣ· sex + = πιο συχνό στους ΑΝΔΡΕΣ, − = στις ΓΥΝΑΙΚΕΣ· 0 = καμία διαφορά. Βάλε ρεαλιστικές διαφορές όπου υπάρχουν στην Ελλάδα (π.χ. fast fashion/online/εφαρμογές: νεότεροι· λαϊκές/τοπικά καταστήματα/τηλεόραση: μεγαλύτεροι· καλλυντικά: γυναίκες· αυτοκίνητα/αθλητικά στοιχήματα: άνδρες).
Ρεαλισμός: μέτριες τιμές (0.2–0.6) για καθαρές σχέσεις, 0 όπου δεν υπάρχει σχέση. Οι πιθανότητες αγοράς/σύστασης δένουν με F0 και F2· οι ερωτήσεις τιμής με F1.
ΠΡΟΣΟΧΗ στην οικονομική άνεση (F1): εκπτώσεις, προσφορές, φθηνότερα προϊόντα, ιδιωτική ετικέτα, λαϊκές, outlet, μεταχειρισμένα για οικονομία, «η τιμή είναι σημαντική» → F1 ΑΡΝΗΤΙΚΟ (τα κάνουν περισσότερο οι λιγότερο εύποροι)· premium, ακριβά, επώνυμα, ταξίδια εξωτερικού → F1 θετικό.
Απάντησε ΜΟΝΟ με JSON: {"q": {"<id>": {"dir": "...", "load": [...], "opt": [[...]], "usage": false, "tilt": {"age": [...], "sex": [...]}}}}`;

// λογικές συνδέσεις ανάμεσα σε ερωτήσεις (μία κλήση για ΟΛΟ το ερωτηματολόγιο)
const LINKS_SYSTEM = `Σου δίνονται οι ερωτήσεις μιας έρευνας (με αριθμημένες επιλογές). Βρες τις ΙΣΧΥΡΕΣ λογικές συνδέσεις ανάμεσα σε απαντήσεις ΔΙΑΦΟΡΕΤΙΚΩΝ ερωτήσεων: όποιος δίνει την απάντηση Α στη μία, σχεδόν σίγουρα δίνει την απάντηση Β στην άλλη.
Παραδείγματα: «Πού ψωνίζετε: καταστήματα μεταχειρισμένων» → «Αγοράσατε μεταχειρισμένα το 2025: Ναι»· «Μάρκα που οδηγείτε: Toyota» → «Ικανοποίηση από τη μάρκα σας»: όχι σύνδεση (δεν είναι λογική συνεπαγωγή)· «Έχετε παιδιά: Όχι» → «Αγοράζετε παιδικά ρούχα: Ποτέ».
ΜΟΝΟ πραγματικές συνεπαγωγές (όχι απλές τάσεις), έως 12. Οι αριθμοί επιλογών ξεκινούν από 1.
ΜΟΝΟ JSON: {"links": [{"from": "<id>", "opt": αριθμός, "to": "<id>", "to_opt": αριθμός}]}`;

type InQ = { id: string; text: string; type: string; options?: string[]; distribution?: { label: string; pct: number }[] | null;
  by_age?: Record<string, { label: string; pct: number }[]> | null; by_sex?: Record<string, { label: string; pct: number }[]> | null;
  grid?: { row: string; dist: { label: string; pct: number }[] }[] | null; themes?: { theme: string; pct: number }[] | null; kind?: string; max_choices?: number | null;
  numeric?: { median?: number; p25?: number; p75?: number; unit?: string } | null; shares?: { row: string; pct: number; zero?: number }[] | null };

const AGE_CODE: Record<string, number> = Object.fromEntries(Object.entries(AGE_GROUP_LABELS).map(([k, v]) => [v, Number(k)]));
const AGE_RANGE: Record<number, [number, number]> = { 1: [18, 24], 2: [25, 39], 3: [40, 54], 4: [55, 79] };
const BAND_LIMITS: Record<string, [number, number]> = { 'u18': [18, 18], '18-24': [18, 24], '25-34': [25, 34], '35-44': [35, 44], '45-54': [45, 54], '55-64': [55, 64], '65plus': [65, 80] };

export function toMQ(r: InQ): MQ | null {
  const vec = (d?: { label: string; pct: number }[] | null) => (d ? d.map((x) => Number(x.pct) || 0) : null);
  if (r.kind === 'hypothesis') return null;
  if (r.type === 'grid' && r.grid?.length) {
    const opts = r.grid[0].dist.map((d) => d.label);
    return { id: r.id, text: r.text, type: 'grid', options: opts, dist: vec(r.grid[0].dist)!, rows: r.grid.map((g) => ({ row: g.row, dist: vec(g.dist)! })) };
  }
  if (r.type === 'sum' && Array.isArray(r.shares) && r.shares.length >= 2) {
    const sh = r.shares;
    return { id: r.id, text: r.text, type: 'sum', options: sh.map((x) => x.row), dist: sh.map((x) => Number(x.pct) || 0), zero: sh.map((x) => Number(x.zero) || 0) };
  }
  if (r.type === 'open' && r.themes?.length) return { id: r.id, text: r.text, type: 'open', options: r.themes.map((t) => t.theme), dist: r.themes.map((t) => t.pct), multi: true };
  const d = vec(r.distribution); if (!d || d.length < 2) return null;
  const byAge: Record<number, number[]> = {}; for (const [k, v] of Object.entries(r.by_age ?? {})) if (AGE_CODE[k] && v?.length === d.length) byAge[AGE_CODE[k]] = vec(v)!;
  const bySex: Record<number, number[]> = {}; for (const [k, v] of Object.entries(r.by_sex ?? {})) { const c = k.startsWith('Άνδρ') ? 1 : k.startsWith('Γυν') ? 2 : 0; if (c && v?.length === d.length) bySex[c] = vec(v)!; }
  return { id: r.id, text: r.text, type: r.type, options: (r.distribution ?? []).map((x) => x.label), dist: d, byAge, bySex, multi: r.type === 'multi' };
}

export async function buildMicrodata(input: { brief: string; results: InQ[]; sample: Sample; n: number; analysisN?: number }) {
  const qs = input.results.map(toMQ).filter(Boolean) as MQ[];
  if (!qs.length) return null;
  const seed = hashStr(input.brief + '|' + qs.map((q) => q.id + q.dist.join(',')).join(';'));
  // 1) πώς δένουν οι ερωτήσεις (μία κλήση)
  // μεγάλα ερωτηματολόγια (Βαθιά έρευνα, έως 50): κομμάτια των ~10 ερωτήσεων παράλληλα, ώστε να χωράει στον χρόνο
  const groups: MQ[][] = [];
  for (let i = 0; i < qs.length; i += 10) groups.push(qs.slice(i, i + 10));
  const parts = await Promise.all(groups.map((g) => llmJson(STRUCT_SYSTEM,
    JSON.stringify({ topic: input.brief, questions: g.map((q) => ({ id: q.id, text: q.text, type: q.type, options: q.rows ? q.options.concat(['(γραμμές: ' + q.rows.map((r) => r.row).slice(0, 12).join(' | ') + ')']) : q.options.slice(0, 15) })) }),
    2600, 32000, 0, fx('profile', process.env.HYPERADAR_ESTIMATE_MODEL || 'gpt-4.1-mini')).catch(() => null)));
  const j: any = { q: {} };
  for (const p of parts) if (p?.q && typeof p.q === 'object') Object.assign(j.q, p.q);
  // συνδέσεις ανάμεσα σε ερωτήσεις (παράλληλα θα μπορούσε, αλλά είναι μικρή κλήση)
  const lj: any = qs.length >= 2 ? await llmJson(LINKS_SYSTEM, JSON.stringify({ questions: qs.filter((q) => !q.rows).map((q) => ({ id: q.id, text: q.text.slice(0, 160), options: q.options.slice(0, 15).map((o, k) => `${k + 1}. ${o}`) })) }),
    900, 20000, 0, fx('profile', process.env.HYPERADAR_ESTIMATE_MODEL || 'gpt-4.1-mini')).catch(() => null) : null;
  const byId = new Map(qs.map((q) => [q.id, q]));
  const links: QLink[] = (Array.isArray(lj?.links) ? lj.links : []).slice(0, 12).map((l: any) => ({ from: String(l?.from ?? ''), fo: Math.round(Number(l?.opt)), to: String(l?.to ?? ''), to_opt: Math.round(Number(l?.to_opt)) }))
    .filter((l: QLink) => byId.has(l.from) && byId.has(l.to) && l.from !== l.to && l.fo >= 1 && l.fo <= byId.get(l.from)!.options.length && l.to_opt >= 1 && l.to_opt <= byId.get(l.to)!.options.length);
  const struct: Record<string, QStruct> = {};
  for (const q of qs) {
    const x = j?.q?.[q.id];
    if (!x) continue;
    struct[q.id] = { dir: ['first', 'last', 'none'].includes(x.dir) ? x.dir : undefined, load: Array.isArray(x.load) ? x.load.map(Number) : undefined,
      opt: Array.isArray(x.opt) && x.opt.length === q.options.length ? x.opt.map((o: any) => (Array.isArray(o) ? o.map(Number) : [0, 0, 0, 0])) : undefined, usage: typeof x.usage === 'boolean' ? x.usage : undefined,
      tilt: x.tilt && typeof x.tilt === 'object' ? { age: Array.isArray(x.tilt.age) ? x.tilt.age.map(Number) : undefined, sex: Array.isArray(x.tilt.sex) ? x.tilt.sex.map(Number) : undefined } : undefined };
  }
  // 2) προφίλ από το πάνελ (ίδια φίλτρα με το δείγμα)
  const ageGroups = bandsToGroups(input.sample.bands as any);
  const rr = await resolveRegionFull(input.sample);
  const P = panelDemo(input.sample.years ?? [2015, 2025]);
  const inSet = (a: number[] | undefined, v: number) => !a || !a.length || a.includes(v);
  const pool = P.idx.filter((i) => inSet(ageGroups, P.age[i]) && inSet(input.sample.sex, P.sex[i]) && inSet(rr.urban, P.urban[i]));
  if (pool.length < 50) return null;
  const lim = (input.sample.bands ?? []).map((b: string) => BAND_LIMITS[b]).filter(Boolean);
  const donorCache = new Map<string, number[]>();
  const donorsBy = (arr: Float64Array | number[], g: number) => {
    const key = (arr === P.hh ? 'hh' : 'ur') + g; const c = donorCache.get(key); if (c) return c;
    const out: number[] = []; for (const i of pool) { const x = Number((arr as any)[i]); if (!Number.isNaN(x) && Number((P.age as any)[i]) === g) out.push(x); }
    donorCache.set(key, out); return out;
  };
  const draw = (m: number, s: number) => {
    const r = rng(s); const ids: number[] = [];
    const sh = pool.slice(); for (let i = sh.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [sh[i], sh[k]] = [sh[k], sh[i]]; }
    for (let i = 0; i < m; i++) ids.push(sh[i % sh.length]);
    const v = (a: Float64Array | number[], i: number) => { const x = (a as any)[i]; return Number.isNaN(x) ? NaN : Number(x); };
    // κενά του πάνελ (περιοχή, μέλη νοικοκυριού): συμπλήρωση από ανθρώπους της ΙΔΙΑΣ ηλικιακής ομάδας (όχι «0»/κενό στο αρχείο)
    const impute = (arr: Float64Array | number[], i: number) => {
      const x = v(arr, i); if (!Number.isNaN(x)) return x;
      const g = v(P.age, i); const donors = donorsBy(arr, g); return donors.length ? donors[Math.floor(r() * donors.length)] : NaN;
    };
    const prof = { age: ids.map((i) => v(P.age, i)), sex: ids.map((i) => v(P.sex, i)), urban: ids.map((i) => impute(P.urban, i)), edu: ids.map((i) => v(P.edu, i)), cls: ids.map((i) => v(P.cls, i)) };
    // ακριβής ηλικία (συνθετική) μέσα στην ομάδα και στις ζώνες του δείγματος· στους 55+ με τη ρεαλιστική κατανομή του πληθυσμού (και 80+)
    const ages = prof.age.map((g) => {
      let [lo, hi] = g === 4 ? [55, 95] : AGE_RANGE[g] ?? [18, 79];
      if (lim.length) { const L = Math.min(...lim.map((x) => x[0])), H = Math.max(...lim.map((x) => (x[1] >= 79 ? 95 : x[1]))); lo = Math.max(lo, L); hi = Math.min(hi, H); if (lo > hi) [lo, hi] = g === 4 ? [55, 95] : AGE_RANGE[g]; }
      if (g !== 4) return lo + Math.floor(r() * (hi - lo + 1));
      const w = (a: number) => (a < 65 ? 1 : a < 75 ? 0.88 : a < 80 ? 0.66 : a < 85 ? 0.46 : a < 90 ? 0.24 : 0.07);
      let tot = 0; for (let a = lo; a <= hi; a++) tot += w(a);
      let u = r() * tot; for (let a = lo; a <= hi; a++) { u -= w(a); if (u <= 0) return a; }
      return hi;
    });
    const a = allocate(qs, prof, struct, s, links);
    return { prof, ages, hh: ids.map((i) => impute(P.hh, i)), ...a };
  };
  const n = Math.max(50, Math.min(input.n || 1000, 5000));
  const exp = draw(n, seed);
  // συνθετική αριθμητική τιμή μέσα στο διάστημα που απάντησε ο καθένας (μόνο για το αρχείο)
  const numvals: Record<string, (number | null)[]> = {};
  const units: Record<string, string> = {};
  const rv = rng(seed ^ 0x2545f491);
  const frac = exp.rows.map(() => rv()); // κοινό «σημείο μέσα στο διάστημα» ανά άτομο για τις ερωτήσεις τιμής
  const rangesOf: Record<string, ([number, number] | null)[]> = {};
  for (const q of qs) {
    if (q.type !== 'numeric' || q.multi || q.rows) continue;
    const { ranges, dec } = bucketRanges(q.options);
    if (ranges.filter(Boolean).length < 2) continue;
    const c = exp.cols.indexOf(q.id); if (c < 0) continue;
    rangesOf[q.id] = ranges;
    const pp = isPricePerception(q);
    numvals[q.id] = exp.rows.map((row, i) => {
      const k = row[c]; const R = k > 0 ? ranges[k - 1] : null; if (!R) return null;
      const x = R[0] + (pp ? frac[i] : rv()) * (R[1] - R[0]);
      return dec ? Math.round(x * 10) / 10 : Math.round(x);
    });
    const u = input.results.find((r) => r.id === q.id)?.numeric?.unit; if (u) units[q.id] = String(u).slice(0, 12);
  }
  // Van Westendorp: σε κάθε άτομο, πολύ φθηνό ≤ φθηνό ≤ ακριβό ≤ πολύ ακριβό (σειρά = μέσος όρος κάθε ερώτησης)
  const pq = qs.filter((q) => isPricePerception(q) && numvals[q.id]);
  if (pq.length >= 2) {
    const mean = (id: string) => { const v = numvals[id].filter((x): x is number => x != null); return v.reduce((a, b) => a + b, 0) / Math.max(1, v.length); };
    const ord = pq.map((q) => q.id).sort((a, b) => mean(a) - mean(b));
    // μόνο μέσα στο ίδιο διάστημα (ο κωδικός δεν αλλάζει → τα σύνολα μένουν ακριβή)
    for (let i = 0; i < exp.rows.length; i++) {
      let prev = -Infinity;
      for (const id of ord) {
        const v = numvals[id][i]; if (v == null) continue;
        const c = exp.cols.indexOf(id); const R = rangesOf[id][exp.rows[i][c] - 1];
        if (v < prev && R && prev <= R[1]) numvals[id][i] = prev;
        prev = Math.max(prev, numvals[id][i] as number);
      }
    }
  }
  const ana = draw(Math.max(n, input.analysisN ?? 4000), seed ^ 0x51ed27);
  const meta = qs.map((q) => ({ id: q.id, text: q.text, type: q.type, options: q.options, rows: q.type === 'sum' ? q.options : q.rows?.map((r) => r.row) ?? null, multi: Boolean(q.multi), unit: q.type === 'sum' ? '%' : units[q.id] ?? null, has_val: Boolean(numvals[q.id]), dir: q.type === 'numeric' && numvals[q.id] ? 'last' : struct[q.id]?.dir ?? (q.type === 'likert' ? 'last' : q.type === 'binary' ? 'first' : 'none') }));
  const pack = (x: typeof exp) => ({ cols: x.cols, rows: x.rows, prof: x.prof.age.map((_, i) => [x.prof.age[i], x.prof.sex[i], x.prof.urban[i], x.prof.edu[i], x.prof.cls[i], x.ages[i], x.hh[i]].map((v) => (Number.isNaN(v) ? 0 : v))) });
  return { meta, links: links.length, structured: Object.keys(struct).length, export: { ...pack(exp), nums: numvals }, analysis: pack(ana), non_user_share: Math.round(exp.nonUserShare * 1000) / 10 };
}
