// Hyperadar — Έλεγχος ποιότητας σε ΚΑΘΕ έρευνα (εσωτερικός· ο πελάτης βλέπει μόνο τα διορθωμένα αποτελέσματα)
// 1) Τεκμηρίωση: «τεκμηριωμένο» μόνο με πραγματικό στήριγμα στην ΙΔΙΑ ερώτηση· «έμμεσο» με συναφή στοιχεία· αλλιώς «κατευθυντικό»
// 2) Μαθηματικά (κώδικας, χωρίς AI): αθροίσματα 100, διάμεσος από την κατανομή, ομάδες που συμφωνούν με το σύνολο,
//    αποκλειόμενες επιλογές («Κανένα»), όριο επιλογών, οδηγίες που πέρασαν ως επιλογές
// 3) Συνέπεια ανάμεσα σε ερωτήσεις (1 κλήση): ανθρώπινη ασυνέπεια (μένει) ≠ υπερβολή μοντέλου (ήπια διόρθωση, με όρια)
// 4) Αναφορά ελέγχου → αποθήκευση (hyperadar_usage · result_type 'qc') → σελίδα διαχείρισης
import { llmJson } from './brain';
import { bucketRanges } from './microcore';
import { isInstructionOption, norm as normText } from './importer';
export { isInstructionOption };

export type Ev = 'direct' | 'indirect' | 'none';
export type QCItem = { sev: 'error' | 'warn' | 'info'; code: string; q?: string; msg: string; fixed?: boolean };
export type Check = { a: string; b: string; verdict: 'ok' | 'human' | 'model'; note: string; fix?: { id: string; options: number[]; from: number; to: number } | null; applied?: boolean };

const r1 = (v: number) => Math.round(v * 10) / 10;
const deacc = (s: string) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// ---------- 1) Τεκμηρίωση ----------
export const EV_LABEL: Record<Ev, string> = {
  direct: 'Μοντέλο Hyperadar · τεκμηριωμένο',
  indirect: 'Μοντέλο Hyperadar · έμμεσο',
  none: 'Μοντέλο Hyperadar · κατευθυντικό'
};
const NONE_WHY = 'Νέο ερώτημα χωρίς προηγούμενη μέτρηση: εκτίμηση του μοντέλου από το προφίλ του κοινού και το γενικό πλαίσιο της αγοράς.';
const CLAIMS = /δημοσιευμ|επισημ|στατιστικ|μετρημ|μετρησ|ερευν(α|ες|ων)\s+(της|για|στην|σε)/;

// Ποιες ερωτήσεις έχουν στήριγμα — από τη βιβλιοθήκη (ίδια ερώτηση με άλλη βάση → έμμεσο) και τη σκάλα αναζήτησης
// (ελληνικό δημοσιευμένο νούμερο με αυτούσιο απόσπασμα → τεκμηριωμένο· άλλες χώρες / μόνο κατεύθυνση → έμμεσο)
export function evidenceMap(qs: { id: string; text: string }[], lib: { covered?: string[] } | null, lad: { internal?: any[] } | null): Record<string, Ev> {
  const out: Record<string, Ev> = {};
  const up = (id: string, ev: Ev) => { if (!id) return; if (out[id] === 'direct') return; if (ev === 'direct' || !out[id]) out[id] = ev; };
  for (const id of lib?.covered ?? []) up(id, 'indirect');
  for (const x of lad?.internal ?? []) {
    const q = qs.find((y) => (x?.id && y.id === x.id) || y.text === x?.q);
    if (!q) continue;
    up(q.id, x?.strong ? 'direct' : 'indirect');
  }
  return out;
}
export function markDirect(r: any) {
  if (!r || r.kind !== 'estimate') return;
  r.evidence = 'direct'; r.source_label = EV_LABEL.direct; r.confidence = 'μέτρια';
}
// Εφαρμογή σε όλα τα αποτελέσματα (ό,τι «κούμπωσε» σε επίσημο/βιβλιοθήκη μένει τεκμηριωμένο)
export function applyEvidence(results: any[], map: Record<string, Ev>) {
  for (const r of results) {
    if (!r || r.kind !== 'estimate') continue;
    const ev: Ev = r.evidence === 'direct' ? 'direct' : map[r.id] ?? 'none';
    r.evidence = ev;
    r.source_label = EV_LABEL[ev];
    r.confidence = ev === 'none' ? 'χαμηλή' : 'μέτρια';
    if (ev === 'none' && (!r.rationale || CLAIMS.test(deacc(r.rationale)))) r.rationale = NONE_WHY;
  }
}

// ---------- 2) Μαθηματικά ----------
const EXCL = /^(κανεν|κανεισ|καμια|τιποτα|δεν\s+(θα|χρησιμοποι|εχω|αγοραζ|γνωριζ|ξερ|κανω)|none|nothing|ουδεν)/;
const isExclusive = (o: string) => EXCL.test(deacc(o).trim());

// Διάμεσος και τεταρτημόρια ΑΠΟ την κατανομή (μία πηγή αλήθειας)
export function numericFromBuckets(buckets: { label: string; pct: number }[]): { p25: number; median: number; p75: number } | null {
  if (!Array.isArray(buckets) || buckets.length < 2) return null;
  const { ranges } = bucketRanges(buckets.map((b) => b.label));
  const rs: [number, number][] = [];
  for (let k = 0; k < ranges.length; k++) {
    const r = ranges[k]; if (!r) return null;
    let [lo, hi] = r;
    if (lo === hi) {
      if (k === 0) lo = 0;                                         // «5 €» ως πρώτο διάστημα = έως 5
      else if (k === ranges.length - 1) hi = lo * 1.5;             // «30 €» ως τελευταίο = 30 και πάνω
    }
    if (k === 0 && /έως|εως|κάτω|κατω|λιγότερ|λιγοτερ|μέχρι|μεχρι|</i.test(buckets[0].label)) lo = 0;
    rs.push([lo, hi]);
  }
  for (let k = 1; k < rs.length; k++) if (rs[k][0] < rs[k - 1][0]) return null; // όχι σε σειρά → δεν εμπιστευόμαστε
  const tot = buckets.reduce((a, b) => a + Math.max(0, Number(b.pct) || 0), 0);
  if (!(tot > 0)) return null;
  const q = (p: number) => {
    let cum = 0;
    for (let k = 0; k < rs.length; k++) {
      const w = (Math.max(0, Number(buckets[k].pct) || 0) / tot) * 100;
      if (cum + w >= p && w > 0) { const f = (p - cum) / w; return rs[k][0] + f * (rs[k][1] - rs[k][0]); }
      cum += w;
    }
    return rs[rs.length - 1][1];
  };
  const rd = (x: number) => (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 100) / 100);
  return { p25: rd(q(25)), median: rd(q(50)), p75: rd(q(75)) };
}

// Βάρη ενηλίκων (κατά προσέγγιση) — για να συμφωνούν οι ομάδες με το σύνολο
const AGE_W: Record<string, number> = { '<25': 0.09, '25–39': 0.23, '40–54': 0.28, '55+': 0.4 };
const SEX_W: Record<string, number> = { 'Άνδρες': 0.48, 'Γυναίκες': 0.52 };
// Οι ομάδες (ηλικία/φύλο) προσαρμόζονται ώστε ο σταθμισμένος μέσος τους = σύνολο (οι διαφορές ανάμεσά τους μένουν)
export function harmonizeGroups(r: any): number {
  if (!r || r.kind !== 'estimate' || !Array.isArray(r.distribution)) return 0;
  const multi = r.type === 'multi';
  const tot = r.distribution.map((d: any) => Number(d.pct) || 0);
  let worst = 0;
  for (const [key, W] of [['by_age', AGE_W], ['by_sex', SEX_W]] as [string, Record<string, number>][]) {
    const g = r[key]; if (!g || typeof g !== 'object') continue;
    const labels = Object.keys(g).filter((l) => Array.isArray(g[l]) && g[l].length === tot.length);
    if (labels.length < 2) continue;
    const wsum = labels.reduce((a, l) => a + (W[l] ?? 1 / labels.length), 0);
    const w = labels.map((l) => (W[l] ?? 1 / labels.length) / wsum);
    const M = labels.map((l) => g[l].map((d: any) => Math.max(0.01, Number(d.pct) || 0)));
    for (let it = 0; it < 6; it++) {
      for (let k = 0; k < tot.length; k++) {
        const avg = M.reduce((a: number, row: number[], i: number) => a + w[i] * row[k], 0);
        if (it === 0) worst = Math.max(worst, Math.abs(avg - tot[k]));
        const f = avg > 0 ? tot[k] / avg : 1;
        for (const row of M) row[k] = row[k] * f;
      }
      if (!multi) for (const row of M) { const s = row.reduce((a: number, b: number) => a + b, 0) || 1; for (let k = 0; k < row.length; k++) row[k] = (row[k] / s) * 100; }
    }
    labels.forEach((l, i) => { g[l] = g[l].map((d: any, k: number) => ({ ...d, pct: r1(Math.min(multi ? 99.5 : 100, M[i][k])) })); });
  }
  return worst;
}

// Κώδικας: διορθώσεις που είναι μαθηματικά σίγουρες (καταγράφονται) + έλεγχοι
export function codeFixAndCheck(results: any[]): QCItem[] {
  const items: QCItem[] = [];
  const add = (sev: QCItem['sev'], code: string, q: string | undefined, msg: string, fixed?: boolean) => items.push({ sev, code, q, msg, fixed });
  const sigs = new Map<string, string>();
  results.forEach((r, i) => {
    if (!r) return;
    const Q = `Q${i + 1}`;
    const opts: string[] = Array.isArray(r.options) ? r.options : [];
    // οδηγίες που πέρασαν ως επιλογές
    const instr = opts.filter(isInstructionOption);
    if (instr.length) {
      if (r.kind === 'estimate' && Array.isArray(r.distribution) && r.type !== 'multi') {
        const keep = r.distribution.filter((d: any) => !isInstructionOption(d.label));
        const s = keep.reduce((a: number, d: any) => a + d.pct, 0) || 1;
        r.distribution = keep.map((d: any) => ({ ...d, pct: r1((d.pct / s) * 100) }));
        for (const key of ['by_age', 'by_sex']) if (r[key]) for (const l of Object.keys(r[key])) { const arr = r[key][l].filter((d: any) => !isInstructionOption(d.label)); const ss = arr.reduce((a: number, d: any) => a + d.pct, 0) || 1; r[key][l] = arr.map((d: any) => ({ ...d, pct: r1((d.pct / ss) * 100) })); }
      } else if (Array.isArray(r.distribution)) {
        r.distribution = r.distribution.filter((d: any) => !isInstructionOption(d.label));
      }
      r.options = opts.filter((o) => !isInstructionOption(o));
      add('error', 'instruction_option', Q, `Οδηγία πέρασε ως επιλογή απάντησης: «${instr.join(' · ').slice(0, 80)}» — αφαιρέθηκε`, true);
    }
    if (r.kind !== 'estimate' && r.kind !== 'measured') { if (r.kind === 'hypothesis') add('warn', 'no_estimate', Q, 'Χωρίς εκτίμηση (προτείνεται μέτρηση πεδίου)'); return; }
    const d: any[] = Array.isArray(r.distribution) ? r.distribution : [];
    // διπλές επιλογές
    const seen = new Set<string>();
    for (const o of (r.options ?? []) as string[]) { const k = normText(o); if (!k) continue; if (seen.has(k)) add('warn', 'dup_option', Q, `Διπλή επιλογή «${o}»`); seen.add(k); }
    if (['single', 'likert', 'binary'].includes(r.type) && d.length) {
      if (d.length !== (r.options ?? []).length && (r.options ?? []).length) add('error', 'opt_count', Q, `Πλήθος ποσοστών (${d.length}) ≠ πλήθος επιλογών (${r.options.length})`);
      const s = d.reduce((a, x) => a + (Number(x.pct) || 0), 0);
      if (Math.abs(s - 100) > 0.6) { const f = s > 0 ? 100 / s : 1; r.distribution = d.map((x) => ({ ...x, pct: r1((Number(x.pct) || 0) * f) })); add('error', 'sum100', Q, `Άθροισμα ${r1(s)}% → κανονικοποιήθηκε σε 100`, true); }
      const vals = r.distribution.map((x: any) => x.pct);
      if (vals.length >= 4 && Math.max(...vals) - Math.min(...vals) < 4) add('warn', 'flat', Q, 'Σχεδόν ομοιόμορφη κατανομή — πιθανή αδυναμία εκτίμησης');
      if (r.type !== 'binary' && vals.length >= 3 && Math.max(...vals) > 92) add('warn', 'extreme', Q, `Μία επιλογή παίρνει ${Math.max(...vals)}%`);
    }
    if (r.type === 'multi' && d.length) {
      const ex = d.map((x, k) => (isExclusive(x.label) ? k : -1)).filter((k) => k >= 0);
      for (const k of ex) {
        const cap = Math.max(0.3, 100 - d[k].pct + 1);
        const over = d.filter((x, j) => j !== k && !isExclusive(x.label) && x.pct > cap);
        if (over.length) {
          r.distribution = d.map((x, j) => (j !== k && !isExclusive(x.label) && x.pct > cap ? { ...x, pct: r1(cap) } : x));
          add('error', 'multi_exclusive', Q, `«${d[k].label}» ${d[k].pct}% αλλά ${over.length} επιλογές πάνω από ${r1(cap)}% (όποιος λέει «${d[k].label}» δεν διαλέγει άλλο) — περιορίστηκαν`, true);
        }
      }
      const avg = r.distribution.reduce((a: number, x: any) => a + x.pct, 0) / 100;
      const mc = Number(r.max_choices) || 0;
      if (mc > 0 && avg > mc + 0.05) add('error', 'multi_max', Q, `Μέσος αριθμός επιλογών ${r1(avg)} > όριο ${mc}`);
      else if (!mc && r.distribution.length >= 5 && avg > r.distribution.length * 0.7) add('warn', 'multi_broad', Q, `Ο μέσος ερωτώμενος διαλέγει ${r1(avg)} από ${r.distribution.length} — πολύ πλατύ`);
      if (r.distribution.some((x: any) => x.pct > 100 || x.pct < 0)) add('error', 'multi_range', Q, 'Ποσοστό εκτός 0–100');
    }
    if (r.type === 'grid' && Array.isArray(r.grid)) {
      for (const g of r.grid) { const s = g.dist.reduce((a: number, x: any) => a + x.pct, 0); if (Math.abs(s - 100) > 0.6) add('error', 'grid_sum', Q, `Γραμμή «${g.row}»: άθροισμα ${r1(s)}%`); }
    }
    if (r.type === 'sum' && Array.isArray(r.shares)) {
      const s = r.shares.reduce((a: number, x: any) => a + x.pct, 0);
      if (Math.abs(s - 100) > 0.6) { r.shares = r.shares.map((x: any) => ({ ...x, pct: r1((x.pct / (s || 1)) * 100) })); add('error', 'sum_shares', Q, `Μοιρασιά ${r1(s)}% → 100`, true); }
    }
    if (r.type === 'numeric' && r.numeric) {
      const n = r.numeric;
      const fromB = r.distribution ? numericFromBuckets(r.distribution) : null;
      if (fromB && (Math.abs(fromB.median - n.median) > Math.max(0.5, Math.abs(n.median) * 0.03) || Math.abs(fromB.p25 - n.p25) > Math.max(0.5, Math.abs(n.p25) * 0.05) || Math.abs(fromB.p75 - n.p75) > Math.max(0.5, Math.abs(n.p75) * 0.05))) {
        add('error', 'numeric_median', Q, `Διάμεσος ${n.median} ≠ ${fromB.median} από την κατανομή — υπολογίστηκε από την κατανομή`, true);
        r.numeric = { ...n, ...fromB };
        r.kpi = { ...(r.kpi ?? {}), label: 'Διάμεση τιμή', value: fromB.median, unit: n.unit, note: `μεσαίο 50%: ${fromB.p25}–${fromB.p75} ${n.unit ?? ''}` };
      } else if (!fromB && r.distribution) add('warn', 'numeric_buckets', Q, 'Τα διαστήματα δεν διαβάζονται — η διάμεσος δεν επαληθεύτηκε από την κατανομή');
      const m = r.numeric;
      if (!(m.p25 <= m.median && m.median <= m.p75)) add('error', 'numeric_order', Q, `p25 ${m.p25} / διάμεσος ${m.median} / p75 ${m.p75} εκτός σειράς`);
      if (Array.isArray(r.distribution)) { const s = r.distribution.reduce((a: number, x: any) => a + x.pct, 0); if (Math.abs(s - 100) > 0.6) add('error', 'numeric_sum', Q, `Διαστήματα: άθροισμα ${r1(s)}%`); }
    }
    // ομάδες (ηλικία/φύλο) που δεν «βγάζουν» το σύνολο → προσαρμογή
    const gap = r.kind === 'estimate' ? harmonizeGroups(r) : 0;
    if (gap > 6) add('info', 'groups_total', Q, `Οι ομάδες απείχαν έως ${r1(gap)} μον. από το σύνολο — ευθυγραμμίστηκαν`, true);
    // ίδιες ακριβώς κατανομές σε διαφορετικές ερωτήσεις
    if (Array.isArray(r.distribution) && r.distribution.length >= 3) {
      const sig = r.distribution.map((x: any) => x.pct).join(',');
      if (sigs.has(sig)) add('warn', 'identical', Q, `Ίδια ακριβώς κατανομή με την ${sigs.get(sig)}`); else sigs.set(sig, Q);
    }
  });
  return items;
}

// ---------- 3) Συνέπεια ανάμεσα σε ερωτήσεις ----------
const CONSIST_SYSTEM = `Είσαι ελεγκτής ποιότητας ερευνών αγοράς. Σου δίνονται ΟΛΑ τα αποτελέσματα μιας ΣΥΝΘΕΤΙΚΗΣ έρευνας (ποσοστά ανά επιλογή, διάμεσοι για αριθμούς).
Βρες τα ζεύγη ερωτήσεων που μετρούν ΣΥΝΔΕΔΕΜΕΝΑ πράγματα — π.χ. πρόθεση αγοράς σε μια τιμή ↔ διαθέσιμος προϋπολογισμός· «θα το δοκίμαζα» ↔ «το χρειάζομαι»· «πολύ φθηνό» ↔ «καλή ευκαιρία» ↔ «ακριβό» ↔ «πολύ ακριβό»· χρήση ↔ συχνότητα· γνώση ↔ προτίμηση· πρόθεση για φθηνότερο ↔ ακριβότερο πακέτο.
Για κάθε ζεύγος κρίνε:
- "ok": συνεπές.
- "human": απόκλιση που εμφανίζεται ΚΑΙ σε πραγματικές έρευνες — π.χ. η δηλωμένη πρόθεση αγοράς είναι συνήθως 1,5–3 φορές πάνω από όσους έχουν πράγματι τον προϋπολογισμό ή θα αγοράσουν· οι άνθρωποι λένε ότι κάτι είναι σημαντικό αλλά δεν πληρώνουν γι' αυτό. ΔΕΝ διορθώνεται.
- "model": απόκλιση πέρα από ό,τι εξηγεί η ανθρώπινη συμπεριφορά — π.χ. πρόθεση 5+ φορές πάνω από όσους έχουν τον προϋπολογισμό· ακριβότερο πακέτο με ίδια ή μεγαλύτερη πρόθεση από φθηνότερο ίδιου είδους· διάμεσος «πολύ φθηνό» ≥ διάμεσος «καλή ευκαιρία»· «καθημερινά» > «το έχω χρησιμοποιήσει». Δώσε ΗΠΙΑ διόρθωση σε ΜΙΑ ερώτηση: ποιες επιλογές της (δείκτες από 0, π.χ. τα δύο θετικά άκρα μιας κλίμακας) και ποιο νέο ΣΥΝΟΛΙΚΟ ποσοστό να έχουν, ώστε η απόσταση να πέσει στα ανθρώπινα όρια (π.χ. ~2–3 φορές) — ΟΧΙ να εξαφανιστεί.
Κανόνες διόρθωσης: ΠΟΤΕ σε ερώτηση με "locked": true (πραγματική μέτρηση). Διόρθωσε την ερώτηση που είναι πιο πιθανό να υπερεκτιμήθηκε (συνήθως η δηλωμένη πρόθεση, όχι ο προϋπολογισμός). Διορθώσεις ΜΟΝΟ σε ερωτήσεις τύπου single/likert/binary· για multi/numeric βάλε fix null (μόνο σημείωση).
Έως 10 έλεγχοι, οι πιο σημαντικοί. "note": μία απλή πρόταση στα ελληνικά με τους αριθμούς.
ΜΟΝΟ JSON: {"checks": [{"a": "Q19", "b": "Q25", "verdict": "ok" | "human" | "model", "note": "...", "fix": {"q": "Q21", "options": [3, 4], "pct": 6.5} ή null}]}`;

function summaryLine(r: any, i: number) {
  const Q = `Q${i + 1}`;
  const base = { q: Q, text: String(r.text ?? '').slice(0, 220), type: r.type, locked: r.kind === 'measured' || r.evidence === 'direct' };
  if (r.type === 'numeric' && r.numeric) return { ...base, numeric: `διάμεσος ${r.numeric.median} ${r.numeric.unit ?? ''}, μεσαίο 50% ${r.numeric.p25}–${r.numeric.p75}` };
  if (Array.isArray(r.distribution)) return { ...base, options: r.distribution.map((d: any, k: number) => `${k}: ${String(d.label).slice(0, 70)} = ${d.pct}%`) };
  if (Array.isArray(r.grid)) return { ...base, rows: r.grid.slice(0, 12).map((g: any) => `${String(g.row).slice(0, 60)}: top-2 ${g.t2b}%`) };
  if (Array.isArray(r.shares)) return { ...base, shares: r.shares.map((s: any) => `${String(s.row).slice(0, 60)} ${s.pct}%`) };
  return null;
}

// Ήπια διόρθωση: οι επιλογές πάνε στο νέο σύνολο (όριο: έως −50% / +50% σχετικά, έως 20 μονάδες), οι υπόλοιπες αναλογικά
function applyFix(r: any, options: number[], target: number): { from: number; to: number } | null {
  if (!r || r.kind !== 'estimate' || r.evidence === 'direct' || !['single', 'likert', 'binary'].includes(r.type) || !Array.isArray(r.distribution)) return null;
  const d = r.distribution; const set = options.filter((k) => k >= 0 && k < d.length);
  if (!set.length || set.length >= d.length) return null;
  const cur = set.reduce((a, k) => a + d[k].pct, 0);
  if (!(cur > 0)) return null;
  let t = Math.max(cur * 0.5, Math.min(cur * 1.5, target));
  t = Math.max(cur - 20, Math.min(cur + 20, t));
  t = Math.max(0.5, Math.min(99, t));
  if (Math.abs(t - cur) < 1) return null;
  const scale = (arr: any[], tt: number, cc: number) => {
    const rest = arr.reduce((a: number, x: any, k: number) => a + (set.indexOf(k) >= 0 ? 0 : x.pct), 0) || 1;
    const fIn = cc > 0 ? tt / cc : 1, fOut = (100 - tt) / rest;
    return arr.map((x: any, k: number) => ({ ...x, pct: r1(x.pct * (set.indexOf(k) >= 0 ? fIn : fOut)) }));
  };
  const ratio = t / cur;
  r.distribution = scale(d, t, cur);
  for (const key of ['by_age', 'by_sex']) {
    const g = r[key]; if (!g) continue;
    for (const l of Object.keys(g)) { const c = set.reduce((a, k) => a + (g[l][k]?.pct ?? 0), 0); if (c > 0) g[l] = scale(g[l], Math.min(99, c * ratio), c); }
  }
  harmonizeGroups(r);
  return { from: r1(cur), to: r1(t) };
}

export async function consistencyCheck(results: any[], brief: string, model: string, timeoutMs = 30000): Promise<Check[]> {
  const lines = results.map((r, i) => (r ? summaryLine(r, i) : null)).filter(Boolean);
  if (lines.length < 2) return [];
  const j = await llmJson(CONSIST_SYSTEM, JSON.stringify({ topic: brief.slice(0, 600), results: lines }), 2500, timeoutMs, 0, model).catch(() => null);
  const out: Check[] = [];
  const idx = (q: any) => { const m = /^Q(\d{1,3})$/.exec(String(q ?? '').trim()); return m ? Number(m[1]) - 1 : -1; };
  for (const c of (Array.isArray(j?.checks) ? j.checks : []).slice(0, 10)) {
    const verdict = ['ok', 'human', 'model'].includes(c?.verdict) ? c.verdict : null;
    if (!verdict) continue;
    const item: Check = { a: String(c.a ?? ''), b: String(c.b ?? ''), verdict, note: String(c.note ?? '').slice(0, 300), fix: null };
    if (verdict === 'model' && c.fix && Array.isArray(c.fix.options)) {
      const i = idx(c.fix.q); const r = results[i];
      const res = i >= 0 ? applyFix(r, c.fix.options.map(Number), Number(c.fix.pct)) : null;
      if (res) { item.fix = { id: `Q${i + 1}`, options: c.fix.options.map(Number), ...res }; item.applied = true; r.qc_adjusted = true; }
    }
    out.push(item);
  }
  return out;
}

// ---------- 4) Αναφορά ----------
export type QCReport = {
  at: string; kind: 'deep' | 'basic'; brief: string; n: number | null; questions: number; ms: number;
  evidence: { measured: number; direct: number; indirect: number; none: number; hypothesis: number };
  items: QCItem[]; checks: Check[]; import?: any; sample?: any;
  score: { errors: number; warns: number; fixed: number; model_gaps: number; human_gaps: number };
};
export async function runQC(results: any[], o: { kind: 'deep' | 'basic'; brief: string; n?: number | null; sample?: any; import_check?: any; model: string; budgetMs?: number }): Promise<QCReport> {
  const t0 = Date.now();
  const items = codeFixAndCheck(results);
  const budget = o.budgetMs ?? 30000;
  const checks = budget > 8000 ? await consistencyCheck(results, o.brief, o.model, Math.min(35000, budget - 2000)).catch(() => [] as Check[]) : [];
  if (budget <= 8000) items.push({ sev: 'warn', code: 'consistency_skipped', msg: 'Ο έλεγχος συνέπειας παραλείφθηκε (χρόνος)' });
  // εισαγωγή ερωτηματολογίου
  const ic = o.import_check;
  if (ic && typeof ic === 'object') {
    if (Array.isArray(ic.missing) && ic.missing.length) items.push({ sev: 'error', code: 'import_missing', msg: `Ερωτήσεις του κειμένου που δεν πέρασαν: ${ic.missing.slice(0, 10).join(', ')}` });
    const n = Array.isArray(ic.issues) ? ic.issues.length : 0;
    if (n) items.push({ sev: 'info', code: 'import_fixes', msg: `Εισαγωγή: ${n} διορθώσεις από το πρωτότυπο (${(ic.issues as any[]).slice(0, 4).map((x) => x.note).join(' · ').slice(0, 160)})` });
  }
  // δείγμα
  if (o.sample && /μοντελοποιημένο προφίλ/.test(String(o.sample.region_note ?? '')) && /ελλαδ|greece|πανελλ/.test(deacc(o.sample.region ?? ''))) items.push({ sev: 'warn', code: 'region_country', msg: `Περιοχή «${o.sample.region}» διαβάστηκε ως πόλη/περιοχή αντί για πανελλαδικό δείγμα` });
  const ev = { measured: 0, direct: 0, indirect: 0, none: 0, hypothesis: 0 };
  for (const r of results) { if (!r) continue; if (r.kind === 'measured') ev.measured++; else if (r.kind === 'hypothesis') ev.hypothesis++; else if (r.kind === 'estimate') ev[(r.evidence as Ev) ?? 'none']++; }
  for (const c of checks) if (c.verdict === 'model') items.push({ sev: c.applied ? 'warn' : 'error', code: 'consistency', q: `${c.a}↔${c.b}`, msg: c.note + (c.fix ? ` → ${c.fix.id}: ${c.fix.from}% → ${c.fix.to}%` : ' (χωρίς αυτόματη διόρθωση)'), fixed: Boolean(c.applied) });
  const score = {
    errors: items.filter((x) => x.sev === 'error' && !x.fixed).length, warns: items.filter((x) => x.sev === 'warn').length, fixed: items.filter((x) => x.fixed).length,
    model_gaps: checks.filter((c) => c.verdict === 'model').length, human_gaps: checks.filter((c) => c.verdict === 'human').length
  };
  return { at: new Date().toISOString(), kind: o.kind, brief: o.brief.slice(0, 300), n: o.n ?? null, questions: results.filter(Boolean).length, ms: Date.now() - t0, evidence: ev, items, checks, import: ic ?? undefined, sample: o.sample ? { region: o.sample.region, audience: o.sample.audience ?? o.sample.qualifier ?? null } : undefined, score };
}

export async function saveQC(userId: string | null, rep: QCReport, tag = 'qc') {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  await fetch(`${url}/rest/v1/hyperadar_usage`, {
    method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: userId, var: `${rep.score.errors}e${rep.score.warns}w`, result_type: tag, question: JSON.stringify(rep).slice(0, 60000), model: rep.kind })
  }).catch(() => {});
}
export async function listQC(tag = 'qc', limit = 60) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return [];
  const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=id,user_id,question,created_at&result_type=eq.${tag}&order=created_at.desc&limit=${limit}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
  const rows = r.ok ? await r.json() : [];
  return (rows as any[]).map((x) => { try { return { id: x.id, user_id: x.user_id, at: x.created_at, ...JSON.parse(x.question) }; } catch { return null; } }).filter(Boolean);
}
