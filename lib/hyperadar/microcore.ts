// Hyperadar — Συνθετικά δεδομένα ανά ερωτώμενο (πυρήνας, χωρίς εξαρτήσεις: τρέχει παντού)
// Παίρνει τα ΗΔΗ εκτιμημένα αποτελέσματα (σύνολο, ανά ηλικία, ανά φύλο) και τα «μοιράζει» σε πραγματικά προφίλ:
//  1) τα σύνολα βγαίνουν ΑΚΡΙΒΩΣ όπως στην έρευνα (με στρογγυλοποίηση σε 1 άτομο), ηλικία/φύλο όσο πιο κοντά γίνεται·
//  2) κάθε άτομο είναι συνεπές: κοινοί «λανθάνοντες» παράγοντες (στάση, οικονομική άνεση, χρήση κατηγορίας, νεωτερισμός)
//     που επηρεάζουν όλες τις απαντήσεις του, με φορτίσεις από το μοντέλο·
//  3) «μη χρήστης» αποφασίζεται μία φορά (φωλιασμένα σύνολα): όποιος λέει «Ποτέ» δεν δηλώνει μάρκα/κανάλι.

export type MQ = {
  id: string; text: string; type: string; options: string[];
  dist: number[];                                   // σύνολο (ποσοστά ή κλάσματα)
  byAge?: Record<number, number[]>;                 // ομάδα ηλικίας 1–4 → κατανομή
  bySex?: Record<number, number[]>;                 // 1 άνδρες, 2 γυναίκες → κατανομή
  rows?: { row: string; dist: number[] }[];         // πίνακας (grid): κάθε γραμμή = κλίμακα
  multi?: boolean;                                  // πολλαπλές απαντήσεις (ποσοστά που δεν αθροίζουν 100)
  zero?: number[];                                  // «μοίρασε 100%»: % που δίνουν 0 σε κάθε στοιχείο
};
export type QStruct = { dir?: 'first' | 'last' | 'none'; load?: number[]; opt?: number[][]; usage?: boolean;
  // κλίση ανά επιλογή (ή ανά γραμμή πίνακα) όταν η εκτίμηση δεν έδωσε ανά ηλικία/φύλο: −2…+2 (age: + μεγαλύτεροι · sex: + άνδρες)
  tilt?: { age?: number[]; sex?: number[] } };
// λογική σύνδεση ανάμεσα σε ερωτήσεις: όποιος διάλεξε from.opt (1=πρώτη) τείνει στο to.opt — π.χ. «ψωνίζω σε μεταχειρισμένα» → «αγόρασα μεταχειρισμένα: Ναι»
export type QLink = { from: string; fo: number; to: string; to_opt: number };
export type Profiles = { age: number[]; sex: number[]; urban: number[]; edu: number[]; cls: number[] };

const K = 4; // παράγοντες: 0 στάση/ενδιαφέρον · 1 οικονομική άνεση · 2 χρήση κατηγορίας · 3 νεωτερισμός

export const NONUSER_RE = /(^|[\s(«])(ποτέ|ποτε)($|[\s.,)»])|δεν\s+(το\s+|τα\s+)?(αγοράζ|αγοραζ|καταναλών|καταναλων|χρησιμοποι|πίνω|πινω|ψωνίζ|ψωνιζ|τρώω|τρωω|οδηγ|έχω|εχω)|^\s*κανέν|^\s*κανεν|^\s*καμία\b|^\s*καμια\b/i;
export const USAGE_Q_RE = /αγοράζ|αγοραζ|καταναλών|καταναλων|χρησιμοποι|πίνετε|πινετε|κανάλι|καναλι|μάρκα|μαρκα|συχνότ|συχνοτ|ψωνίζ|ψωνιζ|οδηγ/i;

// ---------- τυχαίοι αριθμοί με σπόρο ----------
export function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function gauss(r: () => number) { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
export function hashStr(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

const norm = (v: number[]) => { const x = v.map((a) => Math.max(0, Number(a) || 0)); const s = x.reduce((a, b) => a + b, 0); return s > 0 ? x.map((a) => a / s) : x.map(() => 1 / x.length); };

// Ακέραιες μονάδες με «μεγαλύτερο υπόλοιπο»: άθροισμα ακριβώς total
export function lrRound(w: number[], total: number): number[] {
  const s = w.reduce((a, b) => a + b, 0) || 1;
  const raw = w.map((x) => (x / s) * total);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const ord = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < ord.length && left > 0; k++, left--) out[ord[k][1]]++;
  return out;
}

// ---------- στόχοι ανά κελί (ηλικία × φύλο) ----------
// IPF: σύνολο, ανά ηλικία, ανά φύλο → πίνακας κελί × απάντηση· μετά ακέραιοι με ΑΚΡΙΒΗ σύνολα στήλης.
function cellTargets(cells: { key: string; a: number; s: number; n: number }[], P: number[], byAge?: Record<number, number[]>, bySex?: Record<number, number[]>) {
  const m = P.length, N = cells.reduce((a, c) => a + c.n, 0);
  let T = cells.map((c) => P.map((p) => p * c.n));
  const proj = (sel: (c: { a: number; s: number }) => boolean, tgt: number[]) => {
    const idx = cells.map((c, i) => (sel(c) ? i : -1)).filter((i) => i >= 0);
    const nn = idx.reduce((a, i) => a + cells[i].n, 0); if (!nn) return;
    for (let j = 0; j < m; j++) {
      const cur = idx.reduce((a, i) => a + T[i][j], 0); const want = tgt[j] * nn;
      if (cur > 0) for (const i of idx) T[i][j] *= want / cur;
    }
  };
  const rowFix = () => { T = T.map((r, i) => { const s = r.reduce((a, b) => a + b, 0); return s > 0 ? r.map((x) => (x / s) * cells[i].n) : P.map((p) => p * cells[i].n); }); };
  for (let it = 0; it < 40; it++) {
    if (byAge) for (const g of Object.keys(byAge)) proj((c) => c.a === +g, norm(byAge[+g]));
    if (bySex) for (const g of Object.keys(bySex)) proj((c) => c.s === +g, norm(bySex[+g]));
    proj(() => true, P);
    rowFix();
  }
  // ακέραιοι: κάθε κελί σωστό πλήθος, και ΣΥΝΟΛΟ στήλης ακριβώς όπως η έρευνα
  const C = T.map((r, i) => lrRound(r, cells[i].n));
  const target = lrRound(P, N);
  for (let guard = 0; guard < 10 * N; guard++) {
    const col = Array.from({ length: m }, (_, j) => C.reduce((a, r) => a + r[j], 0));
    const over = col.findIndex((v, j) => v > target[j]); const under = col.findIndex((v, j) => v < target[j]);
    if (over < 0 || under < 0) break;
    // κελί όπου η μετακίνηση «πονάει» λιγότερο
    let best = -1, bestScore = -Infinity;
    for (let i = 0; i < C.length; i++) if (C[i][over] > 0) { const sc = (C[i][over] - T[i][over]) - (C[i][under] - T[i][under]); if (sc > bestScore) { bestScore = sc; best = i; } }
    if (best < 0) break;
    C[best][over]--; C[best][under]++;
  }
  return C;
}

// ---------- κλίσεις (όταν λείπουν στοιχεία ανά ηλικία/φύλο) ----------
const AGE_C: Record<number, number> = { 1: -1.5, 2: -0.5, 3: 0.5, 4: 1.5 };
const SEX_C: Record<number, number> = { 1: 1, 2: -1 };
const tclip = (t?: number) => Math.max(-2, Math.min(2, Number(t) || 0));
// μία κατανομή (άθροισμα 1) → ανά ομάδα, με πολλαπλασιαστές ανά επιλογή· η IPF κρατά ΑΚΡΙΒΕΣ το σύνολο
function tiltDist(P: number[], tilt: number[] | undefined, centers: Record<number, number>, k: number): Record<number, number[]> | undefined {
  if (!tilt || !tilt.some((t) => tclip(t) !== 0)) return undefined;
  const out: Record<number, number[]> = {};
  for (const g of Object.keys(centers)) out[+g] = norm(P.map((p, j) => p * Math.exp(k * tclip(tilt[j]) * centers[+g])));
  return out;
}
// διατεταγμένη κλίμακα (γραμμή πίνακα): κλίση προς το «ψηλό» άκρο
function tiltScale(P: number[], t: number | undefined, centers: Record<number, number>, k: number): Record<number, number[]> | undefined {
  const tt = tclip(t); if (!tt) return undefined;
  const m = P.length, mid = (m - 1) / 2 || 1;
  const out: Record<number, number[]> = {};
  for (const g of Object.keys(centers)) out[+g] = norm(P.map((p, j) => p * Math.exp(k * tt * centers[+g] * ((j - mid) / mid))));
  return out;
}

// ---------- παράγοντες ανά άτομο ----------
export function latents(p: Profiles, seed: number): number[][] {
  const r = rng(seed); const n = p.age.length;
  const std = (a: number[]) => { const v = a.filter((x) => !Number.isNaN(x)); const mu = v.reduce((x, y) => x + y, 0) / (v.length || 1); const sd = Math.sqrt(v.reduce((x, y) => x + (y - mu) ** 2, 0) / (v.length || 1)) || 1; return a.map((x) => (Number.isNaN(x) ? 0 : (x - mu) / sd)); };
  const cls = std(p.cls), edu = std(p.edu);
  const Z: number[][] = [];
  for (let i = 0; i < n; i++) {
    const z = Array.from({ length: K }, () => gauss(r));
    z[1] = 0.5 * cls[i] + 0.3 * edu[i] + Math.sqrt(1 - 0.25 - 0.09) * z[1]; // οικονομική άνεση ~ τάξη, μόρφωση
    Z.push(z);
  }
  return Z;
}

const dot = (a: number[] | undefined, b: number[]) => (a ? a.reduce((s, x, k) => s + (Number(x) || 0) * (b[k] ?? 0), 0) : 0);
const clampLoad = (l?: number[]) => {
  if (!l) return [0, 0, 0, 0];
  const v = l.slice(0, K).map((x) => Math.max(-0.85, Math.min(0.85, Number(x) || 0)));
  while (v.length < K) v.push(0);
  const ss = v.reduce((a, b) => a + b * b, 0);
  return ss > 0.8 ? v.map((x) => x * Math.sqrt(0.8 / ss)) : v;
};

export type Micro = { cols: string[]; rows: number[][]; missing: number };

// ---------- αντίληψη τιμής ----------
export const PRICE_PERC_RE = /φθην|ακριβ|οικονομικ|τόσο\s+χαμηλ|τοσο\s+χαμηλ|too\s+cheap|expensive|bargain/i;
export const isPricePerception = (q: { type: string; text: string; rows?: unknown; multi?: boolean }) => q.type === 'numeric' && !q.rows && !q.multi && PRICE_PERC_RE.test(q.text);

// ---------- ερωτήσεις στάσης ----------
const ATTITUDE_RE = /ικανοποι|συστ[ήη]|προτε[ίι]ν|πιθαν|εμπιστ|αγοράσ|αγορασ|αλλάξ|αλλαξ|διαφορετικ|αξιολογ|γνώμη|γνωμη/i;
const ATT_SS = 0.74;

// ---------- «πίστη» σε ίδια ετικέτα ----------
const LOYAL = 1.1;
const SWITCH_RE = /αλλάξ|αλλαξ|αλλάζ|αλλαζ|αλλαγ|διαφορετικ|αντί\s|εναλλακτικ|άλλη μάρκα|αλλη μαρκα/i;
const GENERIC_RE = /^(άλλ|αλλ|καν|δεν|δε|ούτε|ουτε|όλ|ολ|κάτι|κατι|ναι|όχι|οχι|πολύ|πολυ|λίγο|λιγο|μέτρι|μετρι|καθόλου|καθολου)/;
export function labelKey(o: string): string {
  const t = String(o || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const w = t.split(/[^a-z0-9α-ωσς]+/).filter(Boolean);
  if (!w.length || w[0].length < 3 || GENERIC_RE.test(w[0])) return '';
  return w.join(' ');
}
// ίδια ετικέτα, ή μία λέξη-όνομα που ξεκινά την άλλη («toyota» ↔ «toyota yaris»)
const sameKey = (a: string, b: string) => a === b || (a.indexOf(' ') < 0 && b.indexOf(a + ' ') === 0) || (b.indexOf(' ') < 0 && a.indexOf(b + ' ') === 0);

// ---------- κύρια συνάρτηση ----------
// Επιστρέφει για κάθε άτομο: [ερώτηση → κωδικός 1..m (0 = δεν απαντά/δεν αφορά)]· multi → bitmask· grid → μία στήλη ανά γραμμή.
export function allocate(qs: MQ[], prof: Profiles, struct: Record<string, QStruct>, seed: number, links: QLink[] = []) {
  const n = prof.age.length;
  const Z = latents(prof, seed);
  const r = rng(seed ^ 0x9e3779b9);
  // κελιά
  const cellOf: number[] = []; const cellMap: Record<string, number> = {}; const cells: { key: string; a: number; s: number; n: number; idx: number[] }[] = [];
  for (let i = 0; i < n; i++) {
    const key = `${prof.age[i]}|${prof.sex[i]}`;
    if (cellMap[key] == null) { cellMap[key] = cells.length; cells.push({ key, a: prof.age[i], s: prof.sex[i], n: 0, idx: [] }); }
    const c = cellMap[key]; cellOf.push(c); cells[c].n++; cells[c].idx.push(i);
  }
  // «μη χρήστης»: φωλιασμένα σύνολα — οι πιο «αποστασιοποιημένοι» από την κατηγορία (χαμηλός παράγοντας χρήσης)
  const useRank = cells.map((c) => c.idx.slice().sort((x, y) => Z[x][2] - Z[y][2]));
  const nuMax = cells.map(() => 0);
  const nuIdx = (q: MQ) => (q.type === 'sum' ? [] : q.options.map((o, j) => (NONUSER_RE.test(o) ? j : -1)).filter((j) => j >= 0));
  const prepared = qs.map((q) => {
    const P = norm(q.dist);
    const nu = q.multi ? [] : nuIdx(q);
    let C: number[][] | null = null;
    if (!q.rows && !q.multi && q.type !== 'sum') {
      const tl = struct[q.id]?.tilt;
      const bA = q.byAge && Object.keys(q.byAge).length ? q.byAge : tiltDist(P, tl?.age, AGE_C, 0.22);
      const bS = q.bySex && Object.keys(q.bySex).length ? q.bySex : tiltDist(P, tl?.sex, SEX_C, 0.3);
      C = cellTargets(cells, P, bA, bS);
      if (nu.length) cells.forEach((_, c) => { nuMax[c] = Math.max(nuMax[c], nu.reduce((a, j) => a + C![c][j], 0)); });
    }
    return { q, P, nu, C };
  });
  const nonUser = new Uint8Array(n);
  cells.forEach((_, c) => { for (let k = 0; k < nuMax[c]; k++) nonUser[useRank[c][k]] = 1; });

  const cols: string[] = []; const ans: number[][] = []; let missing = 0;
  // «πίστη»: ίδια ετικέτα σε διαφορετικές ονομαστικές ερωτήσεις (π.χ. μάρκα τώρα ↔ μάρκα πριν)
  const picked: string[][] = Array.from({ length: n }, () => []);
  // ερωτήσεις αντίληψης τιμής (Van Westendorp κ.λπ.): ΙΔΙΑ σειρά ατόμων σε όλες → κάθε ερωτώμενος δίνει συνεπή όρια
  const rp = rng(seed ^ 0x7f4a7c15);
  const priceScore = Array.from({ length: n }, (_, i) => 0.5 * Z[i][1] + 0.25 * Z[i][0] + 0.8 * gauss(rp));
  // λογικές συνδέσεις ανάμεσα σε ερωτήσεις (πάντα από την προηγούμενη προς την επόμενη)
  const pos: Record<string, number> = {}; qs.forEach((q, k) => { pos[q.id] = k; });
  const L = links.filter((l) => pos[l.from] != null && pos[l.to] != null && l.from !== l.to && l.fo >= 1 && l.to_opt >= 1)
    .map((l) => (pos[l.from] < pos[l.to] ? l : { from: l.to, fo: l.to_opt, to: l.from, to_opt: l.fo }));
  const chosen: Record<string, { out: number[]; multi: boolean }> = {};
  const LINKB = 1.6;
  const linkBonus = (qid: string, i: number, j: number) => {
    let b = 0;
    for (const l of L) if (l.to === qid && l.to_opt - 1 === j) {
      const ch = chosen[l.from]; if (!ch) continue;
      const v = ch.out[i];
      if (ch.multi ? (v & (1 << (l.fo - 1))) !== 0 : v === l.fo) b += LINKB;
    }
    return b;
  };
  const hasLinks = (qid: string) => L.some((l) => l.to === qid && chosen[l.from]);
  for (const { q, P, nu, C } of prepared) {
    const st = struct[q.id] ?? {};
    let load = clampLoad(st.load);
    // ερωτήσεις στάσης (ικανοποίηση, σύσταση, πρόθεση, εμπιστοσύνη): πιο σφιχτή σχέση με τον κοινό παράγοντα —
    // στην πράξη συσχετίζονται έντονα (π.χ. δυσαρεστημένος → σπάνια «πολύ πιθανό να τη συστήσω»)
    if (ATTITUDE_RE.test(q.text)) {
      const ss = load.reduce((a, b) => a + b * b, 0);
      if (ss > 0.01 && ss < ATT_SS) load = load.map((x) => x * Math.sqrt(ATT_SS / ss));
    }
    const noiseSd = Math.sqrt(Math.max(0.2, 1 - load.reduce((a, b) => a + b * b, 0)));
    // ερώτηση μόνο για όσους αγοράζουν/χρησιμοποιούν: εμπιστευόμαστε τη «δομή»· αλλιώς κανόνας κειμένου (όχι για προθέσεις «θα…/πιθανό»)
    const usageOnly = !nu.length && !q.rows && (st.usage != null ? st.usage : USAGE_Q_RE.test(q.text) && !/πιθαν|θα\s/i.test(q.text));
    if (q.type === 'sum') {
      // «μοίρασε 100%»: κάθε άτομο μοιράζει ακριβώς 100 στα στοιχεία· μέσοι όροι = εκτίμηση, μηδενικά = «zero»
      const m = q.options.length; const target = norm(q.dist);
      const util = (i: number, j: number) => dot(clampLoad(st.opt?.[j]), Z[i]) + 0.3 * tclip(st.tilt?.age?.[j]) * (AGE_C[prof.age[i]] ?? 0) + 0.3 * tclip(st.tilt?.sex?.[j]) * (SEX_C[prof.sex[i]] ?? 0) + 0.6 * gauss(r) + linkBonus(q.id, i, j);
      const U = Array.from({ length: n }, (_, i) => q.options.map((_, j) => util(i, j)));
      const zeroSet = Array.from({ length: n }, () => new Array(m).fill(false));
      q.options.forEach((_, j) => {
        const z = Math.round(Math.min(0.95, Math.max(0, (q.zero?.[j] ?? 0) / 100)) * n);
        const ord = Array.from({ length: n }, (_, i) => i).sort((a, b) => U[a][j] - U[b][j]);
        for (let k = 0; k < z; k++) zeroSet[ord[k]][j] = true;
      });
      for (let i = 0; i < n; i++) if (zeroSet[i].every(Boolean)) { let b = 0; for (let j = 1; j < m; j++) if (U[i][j] > U[i][b]) b = j; zeroSet[i][b] = false; }
      let W = U.map((u, i) => u.map((x, j) => (zeroSet[i][j] ? 0 : Math.exp(0.9 * x))));
      const rowN = () => { W = W.map((w) => { const sm = w.reduce((a, b) => a + b, 0) || 1; return w.map((x) => x / sm); }); };
      rowN();
      for (let it = 0; it < 40; it++) {
        for (let j = 0; j < m; j++) { const mean = W.reduce((a, w) => a + w[j], 0) / n; if (mean > 0) { const f = target[j] / mean; for (const w of W) w[j] *= f; } }
        rowN();
      }
      for (let j = 0; j < m; j++) cols.push(`${q.id}_${j + 1}`);
      const outs = q.options.map(() => new Array(n).fill(0));
      for (let i = 0; i < n; i++) { const v = lrRound(W[i], 100); v.forEach((x, j) => { outs[j][i] = x; }); }
      outs.forEach((o) => ans.push(o));
      continue;
    }
    if (q.rows) {
      // πίνακας: κάθε γραμμή είναι διατεταγμένη κλίμακα με την ίδια «κατεύθυνση»
      q.rows.forEach((row, ri) => {
        const Pr = norm(row.dist); const out = new Array(n).fill(0);
        const sg = st.dir === 'first' ? -1 : 1;
        const ta = st.tilt?.age?.[ri], ts = st.tilt?.sex?.[ri];
        const Cr = cellTargets(cells, Pr, tiltScale(Pr, ta != null ? sg * ta : undefined, AGE_C, 0.25), tiltScale(Pr, ts != null ? sg * ts : undefined, SEX_C, 0.3));
        const order = st.dir === 'first' ? Pr.map((_, j) => Pr.length - 1 - j) : Pr.map((_, j) => j);
        cells.forEach((cell, c) => {
          const u = cell.idx.map((i) => ({ i, u: dot(load, Z[i]) + noiseSd * gauss(r) })).sort((a, b) => a.u - b.u);
          let p = 0; for (const j of order) for (let k = 0; k < Cr[c][j]; k++) out[u[p++].i] = j + 1;
        });
        cols.push(`${q.id}_${ri + 1}`); ans.push(out);
      });
      continue;
    }
    if (q.multi) {
      // πολλαπλές: κάθε επιλογή ανεξάρτητη (ποσοστό ανά κελί), οι «μη χρήστες» μόνο την επιλογή «κανένα»
      const raw = q.dist.map((x) => Math.max(0, Math.min(1, (Number(x) || 0) > 1 ? (Number(x) || 0) / 100 : Number(x) || 0)));
      const nuJ = nuIdx(q);
      const out = new Array(n).fill(0);
      const ljs = q.options.map((_, j) => clampLoad(st.opt?.[j] ?? load));
      const isElig = (i: number, j: number) => (nuJ.includes(j) ? true : !(nonUser[i] && (nuJ.length || usageOnly)));
      // κλίση ανά ηλικία/φύλο (πολλαπλασιαστής ανά κελί, με μέσο όρο 1 → το σύνολο μένει ίδιο)
      const mult = q.options.map((_, j) => {
        const ta = tclip(st.tilt?.age?.[j]), ts = tclip(st.tilt?.sex?.[j]);
        const m = cells.map((cell) => Math.exp(0.22 * ta * (AGE_C[cell.a] ?? 0) + 0.3 * ts * (SEX_C[cell.s] ?? 0)));
        const avg = cells.reduce((a, cell, c) => a + m[c] * cell.n, 0) / Math.max(1, n);
        return m.map((x) => x / (avg || 1));
      });
      q.options.forEach((_, j) => {
        const isNu = nuJ.includes(j);
        cells.forEach((cell, c) => {
          const elig = cell.idx.filter((i) => isElig(i, j));
          const cnt = Math.min(cell.n, Math.round(Math.min(1, raw[j] * mult[j][c]) * cell.n));
          const pool = isNu ? cell.idx.slice().sort((x, y) => Z[x][2] - Z[y][2]) : elig.map((i) => ({ i, u: dot(ljs[j], Z[i]) + 0.9 * gauss(r) + linkBonus(q.id, i, j) })).sort((a, b) => b.u - a.u).map((x) => x.i);
          for (let k = 0; k < Math.min(cnt, pool.length); k++) out[pool[k]] |= 1 << j;
        });
      });
      // όποιος αφορά η ερώτηση διαλέγει ΤΟΥΛΑΧΙΣΤΟΝ μία επιλογή (αν δεν υπάρχει «κανένα»)· τα σύνολα μένουν ίδια (μεταφορά από όποιον έχει 2+)
      const rawSum = raw.reduce((a, b) => a + b, 0);
      if (!nuJ.length && rawSum >= 1.05) {
        const pc = (v: number) => { let c = 0; while (v) { c += v & 1; v >>>= 1; } return c; };
        cells.forEach((cell) => {
          for (const i of cell.idx) {
            if (out[i] !== 0 || (nonUser[i] && usageOnly)) continue;
            const ranked = q.options.map((_, j) => ({ j, u: dot(ljs[j], Z[i]) + linkBonus(q.id, i, j) })).sort((a, b) => b.u - a.u);
            let placed = false;
            for (const { j } of ranked) {
              let donor = -1, du = Infinity;
              for (const d of cell.idx) if (d !== i && (out[d] & (1 << j)) && pc(out[d]) >= 2) { const u = dot(ljs[j], Z[d]); if (u < du) { du = u; donor = d; } }
              if (donor >= 0) { out[donor] &= ~(1 << j); out[i] |= 1 << j; placed = true; break; }
            }
            if (!placed) out[i] |= 1 << ranked[0].j;
          }
        });
      }
      chosen[q.id] = { out, multi: true };
      cols.push(q.id); ans.push(out);
      continue;
    }
    const out = new Array(n).fill(0);
    // αριθμητικές με διαστήματα: η σειρά των επιλογών ΕΙΝΑΙ η σειρά της τιμής (μικρό → μεγάλο)
    const dir = q.type === 'numeric' && bucketRanges(q.options).ranges.filter(Boolean).length >= 2 ? 'last' : st.dir ?? (q.type === 'likert' || q.type === 'numeric' ? 'last' : q.type === 'binary' ? 'first' : 'none');
    cells.forEach((cell, c) => {
      const counts = C![c].slice();
      let pool = cell.idx.slice();
      // 1) μη χρήστες → επιλογή «Ποτέ/Δεν αγοράζω» (οι πιο αποστασιοποιημένοι, ίδιοι σε όλες τις ερωτήσεις)
      if (nu.length) {
        const k = nu.reduce((a, j) => a + counts[j], 0);
        const nus = useRank[c].slice(0, k);
        let p = 0;
        for (const j of nu) for (let t = 0; t < counts[j]; t++) out[nus[p++]] = j + 1;
        const set = new Set(nus); pool = pool.filter((i) => !set.has(i));
        nu.forEach((j) => { counts[j] = 0; });
      } else if (usageOnly) {
        // ερώτηση μόνο για χρήστες (π.χ. κανάλι αγοράς) → οι μη χρήστες «δεν αφορά», οι υπόλοιποι μοιράζονται την κατανομή
        const users = pool.filter((i) => !nonUser[i]);
        missing += pool.length - users.length;
        pool = users;
        const re = lrRound(P.map((p, j) => (counts[j] > 0 || p > 0 ? counts[j] : 0)), users.length);
        for (let j = 0; j < re.length; j++) counts[j] = re[j];
      }
      if (dir === 'none') {
        const lj = P.map((_, j) => clampLoad(st.opt?.[j]));
        const keys = q.options.map((o, j) => (nu.includes(j) ? '' : labelKey(o)));
        const sign = SWITCH_RE.test(q.text) ? -LOYAL : LOYAL;
        const pairs: { i: number; j: number; u: number }[] = [];
        for (const i of pool) for (let j = 0; j < P.length; j++) if (counts[j] > 0) {
          const bonus = keys[j] && picked[i].some((k) => sameKey(k, keys[j])) ? sign : 0;
          pairs.push({ i, j, u: dot(lj[j], Z[i]) + 0.9 * gauss(r) + bonus + linkBonus(q.id, i, j) });
        }
        pairs.sort((a, b) => b.u - a.u);
        const done = new Set<number>();
        for (const pr of pairs) { if (done.has(pr.i) || counts[pr.j] <= 0) continue; out[pr.i] = pr.j + 1; counts[pr.j]--; done.add(pr.i); }
        // ό,τι περίσσεψε (σπάνιο): στην επιλογή με χώρο
        for (const i of pool) if (!done.has(i)) { const j = counts.findIndex((x) => x > 0); if (j >= 0) { out[i] = j + 1; counts[j]--; } }
      } else {
        const order = (dir === 'first' ? P.map((_, j) => P.length - 1 - j) : P.map((_, j) => j)).filter((j) => !nu.includes(j));
        const pp = isPricePerception(q);
        // σύνδεση προς επιλογή στο «πάνω» μισό της κλίμακας → ώθηση προς τα πάνω· στο «κάτω» → προς τα κάτω
        const half = (j: number) => { const p = order.indexOf(j); return p < 0 ? 0 : p >= (order.length - 1) / 2 ? 1 : -1; };
        const lb = (i: number) => (hasLinks(q.id) ? P.reduce((a, _, j) => a + (linkBonus(q.id, i, j) ? half(j) * LINKB : 0), 0) : 0);
        const u = pool.map((i) => ({ i, u: pp ? priceScore[i] : dot(load, Z[i]) + noiseSd * gauss(r) + lb(i) })).sort((a, b) => a.u - b.u);
        let p = 0; for (const j of order) for (let k = 0; k < counts[j] && p < u.length; k++) out[u[p++].i] = j + 1;
      }
    });
    if (dir === 'none') for (let i = 0; i < n; i++) if (out[i] > 0) { const k = labelKey(q.options[out[i] - 1]); if (k && !nu.includes(out[i] - 1)) picked[i].push(k); }
    chosen[q.id] = { out, multi: false };
    cols.push(q.id); ans.push(out);
  }
  const rows: number[][] = [];
  for (let i = 0; i < n; i++) rows.push(ans.map((a) => a[i]));
  return { cols, rows, missing, nonUserShare: nonUser.reduce((a: number, b) => a + b, 0) / n };
}

// ---------- αριθμητικές: από το διάστημα (π.χ. «3–5 €», «έως 3 €», «πάνω από 10 €») σε συνθετικό αριθμό ----------
function nums(label: string): { v: number[]; dec: boolean } {
  const raw = String(label).match(/\d+(?:[.,]\d+)*/g) ?? [];
  let dec = false;
  const v = raw.map((t) => {
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''));       // 1.000 → 1000
    if (/^\d+,\d+$/.test(t)) { dec = true; return Number(t.replace(',', '.')); }   // 2,5 → 2.5
    if (/^\d+\.\d{1,2}$/.test(t)) { dec = true; return Number(t); }
    return Number(t.replace(/[.,]/g, ''));
  }).filter((x) => Number.isFinite(x));
  return { v, dec };
}
export function bucketRanges(labels: string[]): { ranges: ([number, number] | null)[]; dec: boolean } {
  let dec = false;
  const ranges = labels.map((l) => {
    const { v, dec: d } = nums(l); if (d) dec = true;
    if (v.length >= 2) return [Math.min(v[0], v[1]), Math.max(v[0], v[1])] as [number, number];
    if (v.length === 1) {
      const x = v[0];
      if (/έως|εως|κάτω|κατω|λιγότερ|λιγοτερ|μέχρι|μεχρι|<|up to|under|less/i.test(l)) return [x * 0.4, x] as [number, number];
      if (/πάνω|πανω|περισσότερ|περισσοτερ|άνω|ανω|>|\+|over|more|above/i.test(l)) return [x, x * 1.5] as [number, number];
      return [x, x] as [number, number];
    }
    return null;
  });
  // μικρά ποσά σε € (π.χ. τιμή προϊόντος) → με δεκαδικό, όχι στρογγυλά ευρώ
  const top = Math.max(0, ...ranges.map((r) => (r ? r[1] : 0)));
  if (labels.some((l) => /€|ευρώ|ευρω|eur/i.test(l)) && top > 0 && top < 50) dec = true;
  return { ranges, dec };
}

