// Hyperadar — Σύντηξη με επίσημα στατιστικά (Eurostat, Ελλάδα).
// 1) refreshOfficial(): ο server κατεβάζει πίνακες της Eurostat για την Ελλάδα, τους «κανονικοποιεί»
//    σε σειρές (ποσοστό + περιθώρια ανά ηλικία/φύλο/μόρφωση/περιοχή) και τους αποθηκεύει μόνιμα
//    στη βάση (hyperadar_usage, result_type='official_series').
// 2) fuseSeries(): «ταίριασμα περιθωρίων» (raking) πάνω στους πραγματικούς ερωτώμενους του πάνελ —
//    κάθε ερωτώμενος παίρνει πιθανότητα που συμφωνεί με ΟΛΑ τα επίσημα περιθώρια, άρα βγαίνει
//    εκτίμηση για οποιοδήποτε δείγμα (π.χ. γυναίκες 25–39 σε μεγάλες πόλεις).
// 3) officialAnchors(): διαλέγει τις σχετικές σειρές για μια έρευνα και τις δίνει ως anchors.
// Η Eurostat επιτρέπει επαναχρησιμοποίηση των δεδομένων της (και εμπορικά) με αναφορά της πηγής.

import { llmJson } from './brain';
import { panelDemo } from './engine';
import { fx } from './models';

const EUROSTAT = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/';
type Dim = 'age' | 'sex' | 'edu' | 'urban';
type Margins = Partial<Record<Dim, Record<string, number>>>;
export type OfficialSeries = {
  id: string; ds: string; topic: string; label: string;
  unit: 'pct' | 'budget'; year: string; total: number; m: Margins; extra?: Record<string, number>;
  eu?: number;                    // μέσος όρος ΕΕ (για σύγκριση)
  nb?: Record<string, number>;    // σύνολο στις όμοιες χώρες (για «γέφυρα» όταν ένα εύρημα έρχεται από άλλη χώρα)
  src?: 'el' | 'mix' | 'est';     // el: ελληνικό · mix: ελληνικό σύνολο + «σχήμα» από όμοιες χώρες · est: εκτίμηση από όμοιες χώρες (λείπει η Ελλάδα)
};

// Χώρες με παρόμοιο προφίλ (ψηφιακές συνήθειες + δομή δαπάνης· ανάλυση 6/12) — τα βάρη υπολογίζονται σε κάθε ανανέωση
export const NEIGHBOURS = ['PT', 'HR', 'SI', 'CY', 'IT', 'ES'];
const EU = 'EU27_2020';
const LGT = (p: number) => { const q = Math.min(0.995, Math.max(0.005, p)); return Math.log(q / (1 - q)); };
const SIG = (z: number) => 1 / (1 + Math.exp(-z));

// ---------- Πίνακες ----------
const ISOC = ['isoc_ec_ib20', 'isoc_ec_ibgs', 'isoc_ci_ac_i', 'isoc_ci_ifp_iu', 'isoc_ci_ifp_fu', 'isoc_iiot_use', 'isoc_cisci_prv20', 'isoc_sk_dskl_i21', 'isoc_ec_ibos'];
const ISOC_IND = ['IND_TOTAL', 'Y16_24', 'Y25_34', 'Y35_44', 'Y45_54', 'Y55_64', 'Y65_74', 'M_Y16_74', 'F_Y16_74', 'I0_2', 'I3_4', 'I5_8',
  'IND_DEG1', 'IND_DEG2', 'IND_DEG3', 'HHI_Q1', 'HHI_Q2', 'HHI_Q3', 'HHI_Q4', 'STUD', 'UNE', 'RETIR', 'SAL_SELF_FAM'];
const DEMO_TABLES = ['hlth_ehis_sk1e', 'hlth_ehis_bm1e', 'hlth_ehis_pe9e', 'hlth_ehis_al1e', 'hlth_ehis_fv3e', 'ilc_scp03', 'ilc_scp06',
  'tour_dem_toage', 'ilc_mdes02', 'ilc_mdes03', 'ilc_mdes04', 'ilc_mdes05', 'ilc_lvho02'];
const HBS = { total: 'hbs_str_t211', age: 'hbs_str_t225', urban: 'hbs_str_t226', income: 'hbs_str_t223' };

type JStat = { id: string[]; size: number[]; value: Record<string, number>; label: string; dimension: Record<string, { category: { index: Record<string, number>; label: Record<string, string> } }> };

export async function fetchTable(code: string, extra = '', periods = 1, geos: string[] = ['EL']): Promise<JStat | null> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 40000);
  try {
    const r = await fetch(`${EUROSTAT}${code}?${geos.map((g) => 'geo=' + g).join('&')}&lang=EN&lastTimePeriod=${periods}${extra}`, { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    return j?.value && j?.id ? j : null;
  } catch { return null; } finally { clearTimeout(t); }
}

// Πίνακας JSON-stat → λίστα εγγραφών {dim: code, ..., v}
export function cells(j: JStat) {
  const ids = j.id, sz = j.size;
  const codes = ids.map((d) => { const ix = j.dimension[d].category.index; return Object.keys(ix).sort((a, b) => ix[a] - ix[b]); });
  const out: Record<string, any>[] = [];
  for (const [flat, v] of Object.entries(j.value)) {
    if (v == null || Number.isNaN(Number(v))) continue;
    let f = Number(flat); const rec: Record<string, any> = { v: Number(v) };
    for (let i = ids.length - 1; i >= 0; i--) { rec[ids[i]] = codes[i][f % sz[i]]; f = Math.floor(f / sz[i]); }
    out.push(rec);
  }
  return out;
}
export const lab = (j: JStat, dim: string, code: string) => j.dimension[dim]?.category.label[code] ?? code;

// ---------- Ηλικίες: ζώνες της πηγής → οι 4 ομάδες του πάνελ ----------
const GROUPS: Record<string, [number, number]> = { '1': [15, 24], '2': [25, 39], '3': [40, 54], '4': [55, 85] };
function band(code: string): [number, number] | null {
  let m = code.match(/^Y(\d+)[-_](\d+)(LO|ME|HI)?$/); if (m && !m[3]) return [+m[1], +m[2]];
  m = code.match(/^Y_GE(\d+)$/); if (m) return [+m[1], 85];
  m = code.match(/^Y_LT(\d+)$/); if (m) return [15, +m[1] - 1];
  return null;
}
function ageMargins(rows: { code: string; v: number }[]): Record<string, number> | undefined {
  const bands = rows.map((r) => ({ b: band(r.code), v: r.v })).filter((x) => x.b) as { b: [number, number]; v: number }[];
  // Ελάχιστες ζώνες (όσες δεν περιέχουν άλλη διαθέσιμη ζώνη) — όχι συγκεντρωτικές τύπου 25–64
  const min = bands.filter((x) => !bands.some((y) => y !== x && y.b[0] >= x.b[0] && y.b[1] <= x.b[1] && (y.b[0] !== x.b[0] || y.b[1] !== x.b[1])));
  if (min.length < 2) return undefined;
  const out: Record<string, number> = {};
  for (const [g, [lo, hi]] of Object.entries(GROUPS)) {
    let w = 0, s = 0;
    for (const x of min) { const ov = Math.min(hi, x.b[1]) - Math.max(lo, x.b[0]) + 1; if (ov > 0) { w += ov; s += ov * x.v; } }
    if (w > 0) out[g] = Math.round((s / w) * 100) / 100;
  }
  return Object.keys(out).length >= 2 ? out : undefined;
}
const pick = (o: Record<string, number>, map: Record<string, string>) => {
  const r: Record<string, number> = {};
  for (const [src, dst] of Object.entries(map)) if (o[src] != null) r[dst] = o[src];
  return Object.keys(r).length >= 2 ? r : undefined;
};
const TOTAL_AGE = ['TOTAL', 'Y_GE16', 'Y_GE15', 'Y16-74', 'Y_GE18'];

// ---------- Κανονικοποίηση ----------
type IsocT = Record<string, Record<string, Record<string, Record<string, number>>>>; // geo → δείκτης → έτος → ind_type → τιμή
function isocTable(j: JStat): IsocT {
  const cs = cells(j); const unitPick = cs.some((c) => c.unit === 'PC_IND') ? 'PC_IND' : null;
  const T: IsocT = {};
  for (const c of cs) { if (unitPick && c.unit !== unitPick) continue; (((T[c.geo] ??= {})[c.indic_is] ??= {})[c.time] ??= {})[c.ind_type] = c.v; }
  return T;
}
// ανά δείκτη: η πιο πρόσφατη χρονιά που έχει τιμή για το σύνολο (οι θεματικές ενότητες εναλλάσσονται ανά έτος)
function latestOf(T: IsocT, geo: string, ind: string): { year: string; o: Record<string, number> } | null {
  const perYear = T[geo]?.[ind]; if (!perYear) return null;
  const years = Object.keys(perYear).filter((y) => perYear[y].IND_TOTAL != null).sort();
  return years.length ? { year: years[years.length - 1], o: perYear[years[years.length - 1]] } : null;
}
// Ομοιότητα κάθε χώρας με την Ελλάδα στους κοινούς δείκτες (logit-απόσταση) → βάρος
export function neighbourWeights(tables: IsocT[]): Record<string, number> {
  const w: Record<string, number> = {};
  for (const g of NEIGHBOURS) {
    let n = 0, ss = 0;
    for (const T of tables) for (const ind of Object.keys(T.EL ?? {})) {
      const a = latestOf(T, 'EL', ind), b = latestOf(T, g, ind);
      if (a && b) { const d = LGT(a.o.IND_TOTAL / 100) - LGT(b.o.IND_TOTAL / 100); ss += d * d; n++; }
    }
    w[g] = n >= 5 ? 1 / (0.15 + Math.sqrt(ss / n)) : 1;
  }
  return w;
}
const wmean = (xs: { v: number; w: number }[]) => { const sw = xs.reduce((a, b) => a + b.w, 0); return sw ? xs.reduce((a, b) => a + b.v * b.w, 0) / sw : NaN; };

// Ελληνικό ΣΥΝΟΛΟ πάντα· ό,τι σπάσιμο λείπει → «σχήμα» από όμοιες χώρες (απόκλιση από το δικό τους σύνολο, σε logit).
// Αν λείπει εντελώς η Ελλάδα → εκτίμηση από όμοιες χώρες, ΜΟΝΟ αν συμφωνούν αρκετά μεταξύ τους.
function normIsoc(code: string, j: JStat, w: Record<string, number>): OfficialSeries[] {
  const T = isocTable(j);
  const inds = new Set<string>();
  for (const g of ['EL', ...NEIGHBOURS]) for (const ind of Object.keys(T[g] ?? {})) inds.add(ind);
  const out: OfficialSeries[] = [];
  // ΕΛΕΓΧΟΣ ΜΕΤΑΦΟΡΑΣ ΑΝΑΛΟΓΙΩΝ: για κάθε σπάσιμο (ηλικία/φύλο/μόρφωση/…) μετράμε, εκεί όπου η Ελλάδα ΕΧΕΙ δικό της νούμερο,
  // πόσο καλά το «σχήμα» των όμοιων χωρών προβλέπει το ελληνικό. Συντελεστής k: 1 = μεταφέρεται ολόκληρο, 0,5 = μισό, ≤0,3 = μόνο κατεύθυνση.
  const calib: Record<string, number> = {};
  for (const key of ISOC_IND) {
    if (key === 'IND_TOTAL') continue;
    let gn = 0, nn = 0, pairs = 0, agree = 0;
    Array.from(inds).forEach((ind) => {
      const el = latestOf(T, 'EL', ind);
      if (!el || el.o[key] == null || el.o.IND_TOTAL == null) return;
      const nb = NEIGHBOURS.map((g) => latestOf(T, g, ind)).filter((x) => x && x.o[key] != null && x.o.IND_TOTAL != null) as { o: Record<string, number> }[];
      if (nb.length < 2) return;
      const g = LGT(el.o[key] / 100) - LGT(el.o.IND_TOTAL / 100);
      const n = nb.reduce((a, x) => a + LGT(x.o[key] / 100) - LGT(x.o.IND_TOTAL / 100), 0) / nb.length;
      gn += g * n; nn += n * n; pairs++; if (Math.sign(g) === Math.sign(n) || Math.abs(g) < 0.05) agree++;
    });
    calib[key] = pairs < 3 || nn <= 0 ? 0.5 // κανένα ελληνικό σημείο επαλήθευσης → μόνο κατεύθυνση με μισό μέγεθος
      : agree / pairs < 0.6 ? 0.25          // η Ελλάδα συχνά διαφωνεί σε κατεύθυνση → σχεδόν τίποτα
      : Math.min(1.1, Math.max(0.3, gn / nn));
  }
  Array.from(inds).forEach((ind) => {
    const el = latestOf(T, 'EL', ind);
    const eu = latestOf(T, EU, ind);
    const nbs = NEIGHBOURS.map((g) => ({ g, x: latestOf(T, g, ind) })).filter((n) => n.x && (!el || Math.abs(+n.x.year - +el.year) <= 3)) as { g: string; x: { year: string; o: Record<string, number> } }[];
    let year: string, o: Record<string, number>, src: 'el' | 'mix' | 'est' = 'el';
    if (el) { year = el.year; o = { ...el.o }; }
    else {
      if (nbs.length < 3) return;
      const vals = nbs.map((n) => n.x.o.IND_TOTAL);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
      if (sd > Math.max(4, 0.3 * mean)) return; // οι χώρες διαφωνούν πολύ → καλύτερα τίποτα
      const est = SIG(wmean(nbs.map((n) => ({ v: LGT(n.x.o.IND_TOTAL / 100), w: w[n.g] ?? 1 }))));
      year = nbs.map((n) => n.x.year).sort().pop() as string; o = { IND_TOTAL: Math.round(est * 1000) / 10 }; src = 'est';
    }
    const z0 = LGT(o.IND_TOTAL / 100);
    for (const key of ISOC_IND) {
      if (key === 'IND_TOTAL' || o[key] != null) continue;
      const offs = nbs.filter((n) => n.x.o[key] != null && n.x.o.IND_TOTAL != null).map((n) => ({ v: LGT(n.x.o[key] / 100) - LGT(n.x.o.IND_TOTAL / 100), w: w[n.g] ?? 1 }));
      if (offs.length >= 2) { o[key] = Math.round(SIG(z0 + (calib[key] ?? 0.5) * wmean(offs)) * 1000) / 10; if (src === 'el') src = 'mix'; }
    }
    const m: Margins = {
      age: ageMargins(Object.entries(o).map(([k2, v]) => ({ code: k2, v }))),
      sex: pick(o, { M_Y16_74: '1', F_Y16_74: '2' }),
      edu: pick(o, { I0_2: '1', I3_4: '2', I5_8: '3' }),
      urban: pick(o, { IND_DEG1: '1', IND_DEG2: '2', IND_DEG3: '3' })
    };
    const extra = pick(o, { HHI_Q1: 'εισόδημα: χαμηλότερο 25%', HHI_Q2: 'εισόδημα: 2ο τέταρτο', HHI_Q3: 'εισόδημα: 3ο τέταρτο', HHI_Q4: 'εισόδημα: υψηλότερο 25%', STUD: 'φοιτητές', UNE: 'άνεργοι', RETIR: 'συνταξιούχοι', SAL_SELF_FAM: 'εργαζόμενοι' });
    out.push({ id: `${code}:${ind}`, ds: code, topic: j.label, label: lab(j, 'indic_is', ind), unit: 'pct', year, total: o.IND_TOTAL, m, extra,
      eu: eu ? eu.o.IND_TOTAL : undefined, src,
      nb: nbs.reduce((acc, n) => { if (n.x.o.IND_TOTAL != null) acc[n.g] = n.x.o.IND_TOTAL; return acc; }, {} as Record<string, number>) });
  });
  return out;
}

const DEMO_DIMS: Record<string, Dim> = { age: 'age', sex: 'sex', isced11: 'edu', deg_urb: 'urban' };
const SKIP = new Set(['freq', 'geo', 'time', 'unit']);
const TOT: Record<Dim, string[]> = { age: TOTAL_AGE, sex: ['T'], edu: ['TOTAL'], urban: ['TOTAL'] };
const CAT_MAP: Record<Dim, Record<string, string>> = {
  age: {}, sex: { M: '1', F: '2' }, edu: { 'ED0-2': '1', 'ED3_4': '2', 'ED5-8': '3' }, urban: { DEG1: '1', DEG2: '2', DEG3: '3' }
};
const GROUPING = new Set(['hhcomp', 'rskpovth', 'quant_inc', 'incgrp', 'hhtyp']);
function normDemo(code: string, j: JStat, geo = 'EL'): OfficialSeries[] {
  const cs0 = cells(j).filter((c) => !c.geo || c.geo === geo);
  const units = Object.keys(j.dimension.unit?.category.index ?? {});
  const unit = ['PC', 'PC_POP', 'PC_IND', 'PC_HH'].find((u) => units.includes(u)) ?? units[0];
  const cs = unit ? cs0.filter((c) => c.unit === unit) : cs0;
  const year = Object.keys(j.dimension.time.category.index).pop() as string;
  const have = (d: string) => Object.keys(j.dimension[d].category.index);
  const demo = j.id.filter((d) => DEMO_DIMS[d]);
  const grp = j.id.filter((d) => GROUPING.has(d));
  const catDims = j.id.filter((d) => !SKIP.has(d) && !DEMO_DIMS[d] && !GROUPING.has(d));
  const tots: Record<string, string | null> = {};
  for (const d of demo) tots[d] = TOT[DEMO_DIMS[d]].find((t) => have(d).includes(t)) ?? null;
  for (const d of grp) tots[d] = ['TOTAL', 'T'].find((t) => have(d).includes(t)) ?? null;
  const catTot = (d: string) => ['TOTAL', 'T'].find((t) => have(d).includes(t)) ?? null;
  const groups: Record<string, Record<string, any>[]> = {};
  for (const c of cs) { const key = catDims.map((d) => c[d]).join('|'); (groups[key] ??= []).push(c); }
  const atTot = (r: Record<string, any>, except?: string) => [...demo, ...grp].every((d) => d === except || !tots[d] || r[d] === tots[d]);
  const out: OfficialSeries[] = [];
  for (const [key, rows] of Object.entries(groups)) {
    const parts = key.split('|');
    const t = rows.find((r) => atTot(r));
    if (!t) continue;
    const m: Margins = {};
    for (const d of demo) {
      const dim = DEMO_DIMS[d]; const rs = rows.filter((r) => atTot(r, d) && r[d] !== tots[d]);
      if (dim === 'age') m.age = ageMargins(rs.map((r) => ({ code: r.age, v: r.v })));
      else m[dim] = pick(Object.fromEntries(rs.map((r) => [r[d], r.v])), CAT_MAP[dim]);
    }
    const extra: Record<string, number> = {};
    for (const d of grp) for (const r of rows.filter((x) => atTot(x, d) && x[d] !== tots[d]).slice(0, 8)) extra[lab(j, d, r[d]).slice(0, 60)] = r.v;
    const labelParts = catDims.map((d, i) => (parts[i] === catTot(d) ? null : lab(j, d, parts[i]))).filter(Boolean) as string[];
    out.push({ id: `${code}:${parts.join('.') || 'all'}`, ds: code, topic: j.label, label: labelParts.join(' · ') || j.label, unit: 'pct', year, total: t.v, m,
      extra: Object.keys(extra).length ? extra : undefined });
  }
  return out.slice(0, 160);
}

async function hbsSeries(): Promise<OfficialSeries[]> {
  const [t, a, u, inc] = await Promise.all([fetchTable(HBS.total), fetchTable(HBS.age), fetchTable(HBS.urban), fetchTable(HBS.income)]);
  if (!t) return [];
  const year = Object.keys(t.dimension.time.category.index)[0];
  const ok = (c: string) => /^CP\d{2,3}$/.test(c);
  const tot: Record<string, number> = {}; for (const c of cells(t)) if (ok(c.coicop)) tot[c.coicop] = c.v / 10;
  const ages: Record<string, { code: string; v: number }[]> = {};
  if (a) for (const c of cells(a)) if (ok(c.coicop) && c.age !== 'TOTAL') (ages[c.coicop] ??= []).push({ code: c.age, v: c.v / 10 });
  const urb: Record<string, Record<string, number>> = {};
  if (u) for (const c of cells(u)) if (ok(c.coicop)) (urb[c.coicop] ??= {})[c.deg_urb] = c.v / 10;
  const q: Record<string, Record<string, number>> = {};
  if (inc) for (const c of cells(inc)) if (ok(c.coicop)) (q[c.coicop] ??= {})[c.quant_inc] = c.v / 10;
  return Object.entries(tot).map(([cp, v]) => ({
    id: `hbs:${cp}`, ds: 'hbs', topic: 'Structure of household consumption expenditure (share of household budget)', label: lab(t, 'coicop', cp),
    unit: 'budget' as const, year, total: Math.round(v * 100) / 100,
    m: { age: ageMargins(ages[cp] ?? []), urban: pick(urb[cp] ?? {}, { DEG1: '1', DEG2: '2', DEG3: '3' }) },
    extra: pick(q[cp] ?? {}, { QU1: 'εισόδημα: χαμηλότερο 20%', QU3: 'εισόδημα: μεσαίο 20%', QU5: 'εισόδημα: υψηλότερο 20%' })
  }));
}

export async function refreshOfficial() {
  const indq = '&unit=PC_IND&' + ISOC_IND.map((k) => 'ind_type=' + k).join('&');
  // Ελλάδα + ΕΕ + όμοιες χώρες (για σύγκριση και για «σχήμα» όπου λείπει το ελληνικό σπάσιμο)
  const raw = await Promise.all(ISOC.map(async (c) => [c, await fetchTable(c, indq, 3, ['EL', EU, ...NEIGHBOURS])] as const));
  const w = neighbourWeights(raw.filter(([, j]) => j).map(([, j]) => isocTable(j as JStat)));
  const isoc = raw.map(([c, j]) => [c, j ? normIsoc(c, j, w) : null] as const);
  const demo = await Promise.all(DEMO_TABLES.map(async (c) => {
    const j = await fetchTable(c, '', 1, ['EL', EU]);
    if (!j) return [c, null] as const;
    const el = normDemo(c, j, 'EL'); const euS = normDemo(c, j, EU);
    const euBy: Record<string, number> = {}; for (const x of euS) euBy[x.id] = x.total;
    return [c, el.map((x) => ({ ...x, eu: euBy[x.id], src: 'el' as const }))] as const;
  }));
  const hbs = await hbsSeries();
  const all: OfficialSeries[] = [];
  const report: [string, number | string][] = [];
  for (const [c, s] of [...isoc, ...demo]) { report.push([c, s ? s.length : 'σφάλμα']); if (s) all.push(...s); }
  report.push(['hbs (δαπάνες νοικοκυριών)', hbs.length]); all.push(...hbs);
  // Μόνο σειρές με λογικές τιμές
  const clean = all.filter((s) => Number.isFinite(s.total) && s.total >= 0 && s.total <= 100);
  report.push(['όμοιες χώρες (βάρος)', NEIGHBOURS.map((g) => `${g} ${Math.round((w[g] ?? 0) * 100) / 100}`).join(' · ')]);
  report.push(['πηγή σειρών', `ελληνικές ${clean.filter((x) => x.src === 'el').length} · ελληνικές με σχήμα από όμοιες χώρες ${clean.filter((x) => x.src === 'mix').length} · εκτίμηση από όμοιες χώρες ${clean.filter((x) => x.src === 'est').length}`]);
  return { series: clean, report, fetched_at: new Date().toISOString(), weights: w };
}

// ---------- Αποθήκευση / φόρτωση ----------
const SB = () => ({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY });
let _cache: { at: number; data: { series: OfficialSeries[]; fetched_at: string } | null } | null = null;

export async function saveOfficial(data: { series: OfficialSeries[]; fetched_at: string; report?: any }) {
  const { url, key } = SB(); if (!url || !key) return false;
  const h = { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  const r = await fetch(`${url}/rest/v1/hyperadar_usage`, { method: 'POST', headers: { ...h, Prefer: 'return=minimal' },
    body: JSON.stringify({ var: 'eurostat', result_type: 'official_series', model: 'eurostat', question: JSON.stringify(data) }) });
  if (!r.ok) return false;
  // κράτα τις 3 πιο πρόσφατες εκδόσεις (ιστορικό), σβήσε τις παλαιότερες
  const list = await fetch(`${url}/rest/v1/hyperadar_usage?select=id&result_type=eq.official_series&order=created_at.desc`, { headers: h, cache: 'no-store' }).then((x) => x.json()).catch(() => []);
  const old = (Array.isArray(list) ? list : []).slice(3).map((x: any) => x.id);
  if (old.length) await fetch(`${url}/rest/v1/hyperadar_usage?id=in.(${old.join(',')})`, { method: 'DELETE', headers: h }).catch(() => {});
  _cache = { at: Date.now(), data };
  return true;
}

export async function loadOfficial(): Promise<{ series: OfficialSeries[]; fetched_at: string } | null> {
  if (_cache && Date.now() - _cache.at < 6 * 3600e3) return _cache.data;
  const { url, key } = SB(); if (!url || !key) return null;
  try {
    const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=question&result_type=eq.official_series&order=created_at.desc&limit=1`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
    const rows = await r.json();
    const data = rows?.[0]?.question ? JSON.parse(rows[0].question) : null;
    _cache = { at: Date.now(), data };
    return data;
  } catch { return _cache?.data ?? null; }
}

// ---------- Σύντηξη: raking πάνω στο πάνελ ----------
const L = (p: number) => { const q = Math.min(0.998, Math.max(0.002, p)); return Math.log(q / (1 - q)); };
const S = (z: number) => 1 / (1 + Math.exp(-z));
export type FuseFilter = { age?: number[]; sex?: number[]; edu?: number[]; urban?: number[]; years?: [number, number] };

export function fuseSeries(s: OfficialSeries, f: FuseFilter) {
  const P = panelDemo(f.years ?? [2015, 2025]);
  const col: Record<Dim, Float64Array> = { age: P.age, sex: P.sex, edu: P.edu, urban: P.urban };
  const dims = (Object.keys(s.m) as Dim[]).filter((d) => s.m[d] && Object.keys(s.m[d]!).length >= 2);
  const z0 = L(s.total / 100);
  const off: Record<Dim, Record<string, number>> = { age: {}, sex: {}, edu: {}, urban: {} };
  const zOf = (i: number) => { let z = z0; for (const d of dims) { const v = col[d][i]; if (!Number.isNaN(v)) z += off[d][String(v)] ?? 0; } return z; };
  for (let it = 0; it < 12; it++) {
    for (const d of dims) {
      const tgt = s.m[d]!;
      const sum: Record<string, number> = {}, cnt: Record<string, number> = {};
      for (const i of P.idx) { const v = col[d][i]; if (Number.isNaN(v)) continue; const k = String(v); if (tgt[k] == null) continue; sum[k] = (sum[k] ?? 0) + S(zOf(i)); cnt[k] = (cnt[k] ?? 0) + 1; }
      for (const k of Object.keys(tgt)) if (cnt[k]) off[d][k] = (off[d][k] ?? 0) + L(tgt[k] / 100) - L(sum[k] / cnt[k]);
    }
  }
  const inSet = (a: number[] | undefined, v: number) => !a || !a.length || a.includes(v);
  let n = 0, sum = 0; const byAge: Record<string, { n: number; s: number }> = {};
  for (const i of P.idx) {
    if (!inSet(f.age, P.age[i]) || !inSet(f.sex, P.sex[i]) || !inSet(f.edu, P.edu[i]) || !inSet(f.urban, P.urban[i])) continue;
    const p = S(zOf(i)); n++; sum += p;
    const g = String(P.age[i]); (byAge[g] ??= { n: 0, s: 0 }); byAge[g].n++; byAge[g].s += p;
  }
  const r1 = (x: number) => Math.round(x * 1000) / 10;
  return {
    sample: n ? r1(sum / n) : null, n,
    by_age: Object.fromEntries(Object.entries(byAge).filter(([, v]) => v.n >= 30).map(([g, v]) => [g, r1(v.s / v.n)]))
  };
}

// ---------- Επιλογή σχετικών σειρών για μια έρευνα ----------
const PICK_SYSTEM = `Είσαι ερευνητής αγοράς. Σου δίνεται το θέμα μιας έρευνας για την Ελλάδα, οι ερωτήσεις της και ένας κατάλογος ΕΠΙΣΗΜΩΝ στατιστικών για την Ελλάδα (ids με περιγραφή στα αγγλικά).
Διάλεξε έως 8 ids που μετρούν ΤΗΝ ΙΔΙΑ ή πολύ κοντινή συμπεριφορά/κατάσταση με κάποια ερώτηση (π.χ. online αγορές και τι αγοράζουν, χρήση διαδικτύου/κοινωνικών δικτύων/τράπεζας, έξυπνες συσκευές, δαπάνες νοικοκυριού ανά κατηγορία, κάπνισμα, αλκοόλ, άσκηση, βάρος, διακοπές/τουρισμός, πολιτισμός/θέαμα, οικονομική δυσκολία, στέγαση).
ΜΗΝ διαλέγεις κάτι απλώς «σχετικό με το θέμα». Αν δεν ταιριάζει τίποτα, δώσε κενή λίστα.
Αν δίνεται ΚΟΙΝΟ ΕΡΕΥΝΑΣ (υποομάδα, π.χ. «όσοι κάνουν online αγορές», «χρήστες ίντερνετ»): δώσε ΚΑΙ "audience_id" = το id της σειράς που δείχνει τι ποσοστό του πληθυσμού ΑΝΗΚΕΙ σε αυτό το κοινό (π.χ. online αγορά τους τελευταίους 12 μήνες), αλλιώς null.
JSON: {"ids": ["..."], "audience_id": "..." | null}`;

const AGE_L: Record<string, string> = { '1': '<25', '2': '25–39', '3': '40–54', '4': '55+' };

export async function officialAnchors(brief: string, questions: { text: string }[], f: FuseFilter, opt: { audience?: string | null } = {}): Promise<{ lines: string[]; used: string[] }> {
  const data = await loadOfficial();
  if (!data?.series?.length) return { lines: [], used: [] };
  const catalog = data.series.map((s) => `${s.id} | ${s.topic.replace(/\s*\(.*?\)\s*/g, ' ').trim()}: ${s.label}`).join('\n');
  const j = await llmJson(PICK_SYSTEM, `ΘΕΜΑ: ${brief}${opt.audience ? `\nΚΟΙΝΟ ΕΡΕΥΝΑΣ: ${opt.audience}` : ''}\n\nΕΡΩΤΗΣΕΙΣ:\n${questions.slice(0, 50).map((q, i) => `${i + 1}. ${q.text}`).join('\n')}\n\nΚΑΤΑΛΟΓΟΣ:\n${catalog}`, 300, 20000, 0, fx('estimate', process.env.HYPERADAR_ESTIMATE_MODEL || 'gpt-4.1-mini'));
  const ids: string[] = Array.isArray(j?.ids) ? j.ids.map(String).slice(0, 8) : [];
  const byId = new Map(data.series.map((s) => [s.id, s]));
  const lines: string[] = []; const used: string[] = [];
  // ΜΕΤΑΤΡΟΠΗ ΜΕ ΚΩΔΙΚΑ (όχι από το AI):
  //  · χρόνος: σειρές «τελευταίους 3 μήνες» → εύρος για 12 μήνες. Κάτω όριο = η σχέση 3μ→12μ των online αγορών γενικά (συχνή συμπεριφορά),
  //    άνω όριο = σπάνια/εποχική συμπεριφορά (1−(1−p)^2,5). Το «γενικά / ποτέ» είναι στο πάνω άκρο ή και πάνω από αυτό.
  //  · κοινό: αν η έρευνα αφορά υποομάδα (π.χ. online αγοραστές) και βρέθηκε η σειρά «πόσοι ανήκουν στο κοινό» → διαίρεση με το μερίδιο.
  const L3 = byId.get('isoc_ec_ib20:I_BUY3'), L12 = byId.get('isoc_ec_ib20:I_BLT12');
  const tShift = L3 && L12 && L3.total > 0 && L12.total > L3.total ? LGT(L12.total / 100) - LGT(L3.total / 100) : 0.2;
  const audS = opt.audience && j?.audience_id ? byId.get(String(j.audience_id)) : undefined;
  const audShare = audS && audS.unit === 'pct' && audS.total > 5 && audS.total < 100 ? audS.total / 100 : null;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const convert = (s: OfficialSeries): string => {
    if (s.unit !== 'pct' || !(s.total > 0 && s.total < 100) || (audS && s.id === audS.id)) return '';
    const p = s.total / 100;
    const three = /\(3 months\)|last 3 months|3 months/i.test(s.topic + ' ' + s.label);
    const lo12 = three ? SIG(LGT(p) + tShift) : p, hi12 = three ? 1 - Math.pow(1 - p, 2.5) : p;
    const parts: string[] = [];
    if (three) parts.push(`σε 12 μήνες ≈ ${r1(lo12 * 100)}–${r1(Math.max(lo12, hi12) * 100)}% (μετατροπή από 3 μήνες· «γενικά/ποτέ» = στο πάνω άκρο ή πάνω)`);
    if (audShare) {
      const a = (x: number) => r1(Math.min(98, (x / audShare) * 100));
      parts.push(`ΜΕΣΑ ΣΤΟ ΚΟΙΝΟ «${opt.audience}» (≈${r1(audShare * 100)}% του πληθυσμού), αν η συμπεριφορά προϋποθέτει να ανήκει κανείς σε αυτό: ${three ? `${a(lo12)}–${a(Math.max(lo12, hi12))}% σε 12 μήνες` : `≈ ${a(p)}%`}`);
    }
    return parts.length ? ` · ΜΕΤΑΤΡΟΠΗ (υπολογισμός κώδικα): ${parts.join(' · ')}` : '';
  };
  for (const id of ids) {
    const s = byId.get(id); if (!s) continue;
    const fu = fuseSeries(s, f);
    const unit = s.unit === 'budget' ? '% του οικογενειακού προϋπολογισμού' : '% των ατόμων';
    const ages = Object.entries(fu.by_age).map(([g, v]) => `${AGE_L[g]} ${v}%`).join(', ');
    const extra = s.extra ? Object.entries(s.extra).map(([k, v]) => `${k} ${v}%`).join(', ') : '';
    const tag = s.src === 'est' ? `[ΕΚΤΙΜΗΣΗ ΓΙΑ ΤΗΝ ΕΛΛΑΔΑ από ευρωπαϊκά στατιστικά χωρών με παρόμοιο προφίλ ${s.year}]` : `[ΕΠΙΣΗΜΟ ΣΤΑΤΙΣΤΙΚΟ ΕΛΛΑΔΑΣ ${s.year}]`;
    lines.push(`${tag} ${s.topic.replace(/\s*\(.*?\)\s*/g, ' ').trim()} — ${s.label}: σύνολο χώρας ${s.total}${s.unit === 'budget' ? '' : '%'} (${unit})`
      + (fu.sample != null ? ` · προσαρμοσμένο στο δείγμα αυτής της έρευνας: ${fu.sample}%` : '')
      + (ages ? ` · ανά ηλικία στο δείγμα: ${ages}` : '') + (extra ? ` · ${extra}` : '') + (s.eu != null ? ` · μέσος όρος ΕΕ ${s.eu}%` : '') + convert(s));
    used.push(id);
  }
  return { lines, used };
}
