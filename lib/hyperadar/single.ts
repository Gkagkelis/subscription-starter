// HYPERADAR 2027 — Φάση 4 · ΜΙΑ ΠΗΓΗ ΑΛΗΘΕΙΑΣ (D-035 Γ)
// Τα αποτελέσματα που βλέπει ο πελάτης (σύνολα, ανά ηλικία/φύλο, κύριος δείκτης) ΞΑΝΑΫΠΟΛΟΓΙΖΟΝΤΑΙ από τα αποθηκευμένα
// τελικά δεδομένα ανά προφίλ της ίδιας εκτέλεσης. Έτσι σύνολα, διασταυρώσεις, PDF, CSV, SPSS και Intelligence δείχνουν
// ΑΚΡΙΒΩΣ τους ίδιους αριθμούς (απόκλιση 0,00). Χωρίς στάθμιση: κάθε προφίλ μετρά 1 (δηλώνεται στη μεθοδολογία).
//
// Κωδικοποίηση (microcore.allocate): μονή επιλογή / κλίμακα / ναι-όχι / αριθμητική σε ζώνες → κωδικός 1..k (0 = εκτός βάσης)
//   πολλαπλή / ανοιχτή → bitmask επιλογών · πίνακας → στήλη ανά γραμμή «id_r» με κωδικό · «μοίρασε 100%» → στήλη ανά στοιχείο με μερίδιο
// prof[i] = [ηλικιακή ομάδα 1–4, φύλο 1/2, αστικότητα, εκπαίδευση, τάξη, ηλικία, μέλη νοικοκυριού]

import { kpiFor, AGE_GROUP_LABELS, SEX_GROUP_LABELS } from './survey';
import { top2Of, scaleOrder } from './scale';

export type MicroPack = { cols: string[]; rows: number[][]; prof: number[][]; nums?: Record<string, (number | null)[]> };
export const WEIGHTING = 'none';
const r1 = (x: number) => Math.round(x * 10) / 10;
type D = { label: string; pct: number }[];

function distOf(codes: number[], labels: string[], who?: (i: number) => boolean): { dist: D; base: number } {
  const cnt = new Array(labels.length).fill(0); let base = 0;
  codes.forEach((c, i) => { if (c > 0 && c <= labels.length && (!who || who(i))) { cnt[c - 1]++; base++; } });
  return { dist: labels.map((label, k) => ({ label, pct: base ? r1((cnt[k] / base) * 100) : 0 })), base };
}
function multiOf(codes: number[], labels: string[], useBase: boolean, who?: (i: number) => boolean): { dist: D; base: number } {
  const cnt = new Array(labels.length).fill(0); let base = 0;
  codes.forEach((c, i) => {
    if (who && !who(i)) return;
    if (useBase && !c) return;
    base++;
    for (let j = 0; j < labels.length; j++) if (c & (1 << j)) cnt[j]++;
  });
  return { dist: labels.map((label, k) => ({ label, pct: base ? r1((cnt[k] / base) * 100) : 0 })), base };
}

// Ξαναϋπολογίζει ΤΑ ΑΠΟΤΕΛΕΣΜΑΤΑ από τα δεδομένα ανά προφίλ. Ό,τι δεν μπορεί να ξαναϋπολογιστεί με τον ΙΔΙΟ ορισμό μένει ως έχει
// και καταγράφεται στο report (καμία σιωπηλή αλλαγή ορισμού).
export function fromMicrodata(results: any[], m: MicroPack): { results: any[]; report: { recomputed: number; skipped: string[]; max_shift: number; n: number; weighting: string } } {
  const col = new Map(m.cols.map((c, i) => [c, i]));
  const column = (id: string) => { const c = col.get(id); return c == null ? null : m.rows.map((row) => Number(row[c]) || 0); };
  const ageOf = (i: number) => Number(m.prof[i]?.[0]) || 0, sexOf = (i: number) => Number(m.prof[i]?.[1]) || 0;
  let recomputed = 0, maxShift = 0; const skipped: string[] = [];
  const shift = (a: D | undefined | null, b: D) => { if (a) for (let k = 0; k < Math.min(a.length, b.length); k++) maxShift = Math.max(maxShift, Math.abs((Number(a[k].pct) || 0) - b[k].pct)); };
  const crosstabs = (r: any, codes: number[], labels: string[], multi: boolean) => {
    if (r.by_age) {
      const out: Record<string, D> = {};
      for (const [code, lab] of Object.entries(AGE_GROUP_LABELS)) if (r.by_age[lab]) {
        const x = multi ? multiOf(codes, labels, Boolean(r.base), (i) => ageOf(i) === Number(code)) : distOf(codes, labels, (i) => ageOf(i) === Number(code));
        if (x.base) out[lab] = x.dist;
      }
      r.by_age = Object.keys(out).length ? out : r.by_age;
    }
    if (r.by_sex) {
      const out: Record<string, D> = {};
      for (const [code, lab] of Object.entries(SEX_GROUP_LABELS)) if (r.by_sex[lab]) {
        const x = multi ? multiOf(codes, labels, Boolean(r.base), (i) => sexOf(i) === Number(code)) : distOf(codes, labels, (i) => sexOf(i) === Number(code));
        if (x.base) out[lab] = x.dist;
      }
      r.by_sex = Object.keys(out).length ? out : r.by_sex;
    }
  };
  const out = results.map((r0) => {
    const r = JSON.parse(JSON.stringify(r0));
    if (!r || r.kind === 'hypothesis') return r;
    try {
      if (r.type === 'grid' && Array.isArray(r.grid)) {
        const labels = r.grid[0]?.dist?.map((d: any) => d.label) ?? [];
        const ord = scaleOrder(labels);
        let all = true;
        r.grid = r.grid.map((g: any, gi: number) => {
          const codes = column(`${r.id}_${gi + 1}`); // ίδια σειρά με το microdata (toMQ: γραμμές του grid)
          if (!codes) { all = false; return g; }
          const { dist } = distOf(codes, labels); shift(g.dist, dist);
          const sub = ord.reduce((a: number, k: number) => a + dist[k].pct, 0) || 1;
          const mean = Math.round((ord.reduce((a: number, k: number, rk: number) => a + dist[k].pct * (rk + 1), 0) / sub) * 100) / 100;
          return { ...g, dist, t2b: top2Of(dist), mean };
        });
        if (!all) { skipped.push(r.id + ':grid_cols'); return r; }
        const best = [...r.grid].sort((a: any, b: any) => b.t2b - a.t2b)[0];
        r.kpi = { label: 'Υψηλότερο', value: best.t2b, note: best.row };
        r.summary = `top-2-box ανά γραμμή: ${[...r.grid].sort((a: any, b: any) => b.t2b - a.t2b).map((g: any) => `${g.row} ${g.t2b}% (μ.ό. ${g.mean})`).join(', ')}`;
      } else if (r.type === 'sum' && Array.isArray(r.shares)) {
        const cols = r.shares.map((_: any, j: number) => column(`${r.id}_${j + 1}`));
        if (cols.some((c: any) => !c)) { skipped.push(r.id + ':sum_cols'); return r; }
        const n = cols[0].length || 1;
        r.shares = r.shares.map((s: any, j: number) => {
          const v = cols[j] as number[]; const pct = r1(v.reduce((a, b) => a + b, 0) / n); const zero = r1((v.filter((x) => !x).length / n) * 100);
          maxShift = Math.max(maxShift, Math.abs((Number(s.pct) || 0) - pct)); return { ...s, pct, zero };
        });
        const top = [...r.shares].sort((a: any, b: any) => b.pct - a.pct)[0];
        r.kpi = { label: 'Μεγαλύτερο μερίδιο', value: top.pct, note: top.row };
        r.summary = `μοιρασιά 100%: ${r.shares.map((x: any) => `${x.row} ${x.pct}% (0% δίνει το ${x.zero}%)`).join(', ')}`;
      } else if (r.type === 'open' && Array.isArray(r.themes)) {
        const codes = column(r.id); if (!codes) { skipped.push(r.id + ':no_col'); return r; }
        const labels = r.themes.map((t: any) => t.theme);
        const { dist } = multiOf(codes, labels, Boolean(r.base));
        r.themes = r.themes.map((t: any, k: number) => { maxShift = Math.max(maxShift, Math.abs((Number(t.pct) || 0) - dist[k].pct)); return { ...t, pct: dist[k].pct }; }).sort((a: any, b: any) => b.pct - a.pct);
        r.kpi = { label: 'Κυρίαρχο θέμα', value: r.themes[0].pct, note: r.themes[0].theme };
        if (r.summary) r.summary = `ανοιχτή — θέματα: ${r.themes.map((t: any) => `${t.theme} ${t.pct}%`).join(', ')}; τίποτα/δεν ξέρω ${r.none_pct ?? 0}%`;
      } else if (Array.isArray(r.distribution) && r.distribution.length >= 2) {
        const codes = column(r.id); if (!codes) { skipped.push(r.id + ':no_col'); return r; }
        const labels = r.distribution.map((d: any) => d.label);
        const multi = r.type === 'multi';
        const { dist, base } = multi ? multiOf(codes, labels, Boolean(r.base)) : distOf(codes, labels);
        if (!base) { skipped.push(r.id + ':empty'); return r; }
        shift(r.distribution, dist);
        r.distribution = dist;
        crosstabs(r, codes, labels, multi);
        if (multi) {
          const top = [...dist].sort((a, b) => b.pct - a.pct)[0];
          r.kpi = { label: 'Συχνότερη απάντηση', value: top.pct, note: top.label };
          if (r.multi_avg != null) r.multi_avg = r1(dist.reduce((a, b) => a + b.pct, 0) / 100);
          if (r.summary) r.summary = `πολλαπλές: ${[...dist].sort((a, b) => b.pct - a.pct).slice(0, 6).map((d) => `${d.label} ${d.pct}%`).join(', ')}`;
        } else if (r.type === 'numeric' && r.numeric) {
          const top = [...dist].sort((a, b) => b.pct - a.pct)[0];
          // ο διάμεσος/μεσαίο 50% μένουν (ζώνες → ίδια διάμεσος ζώνη)· ο πελάτης βλέπει την κατανομή από τα ίδια δεδομένα
          if (!r.kpi) r.kpi = { label: 'Συχνότερη ζώνη', value: top.pct, note: top.label };
        } else if (['single', 'likert', 'binary'].includes(r.type)) {
          r.kpi = kpiFor(r.type, dist);
        }
        r.n = base;
      } else { skipped.push(r.id + ':shape'); return r; }
      recomputed++;
      r.single_source = true;
      return r;
    } catch { skipped.push(r.id + ':error'); return r0; }
  });
  return { results: out, report: { recomputed, skipped, max_shift: r1(maxShift * 10) / 10, n: m.rows.length, weighting: WEIGHTING } };
}

// Έλεγχος αποδοχής Γ1: κάθε αριθμός των αποτελεσμάτων = ό,τι βγαίνει από τα δεδομένα ανά προφίλ (απόκλιση 0,00)
export function singleSourceGaps(results: any[], m: MicroPack): { id: string; diff: number }[] {
  const again = fromMicrodata(results, m).results;
  const gaps: { id: string; diff: number }[] = [];
  results.forEach((r, i) => {
    const a = JSON.stringify(numbersOf(r)), b = JSON.stringify(numbersOf(again[i]));
    if (a !== b) {
      const x = numbersOf(r), y = numbersOf(again[i]);
      let d = 0; for (let k = 0; k < Math.max(x.length, y.length); k++) d = Math.max(d, Math.abs((x[k] ?? 0) - (y[k] ?? 0)));
      gaps.push({ id: r?.id, diff: r1(d) });
    }
  });
  return gaps;
}
function numbersOf(r: any): number[] {
  if (!r) return [];
  const out: number[] = [];
  for (const d of r.distribution ?? []) out.push(Number(d.pct));
  for (const g of r.grid ?? []) for (const d of g.dist ?? []) out.push(Number(d.pct));
  for (const s of r.shares ?? []) out.push(Number(s.pct), Number(s.zero));
  for (const t of r.themes ?? []) out.push(Number(t.pct));
  for (const k of Object.keys(r.by_age ?? {}).sort()) for (const d of r.by_age[k]) out.push(Number(d.pct));
  for (const k of Object.keys(r.by_sex ?? {}).sort()) for (const d of r.by_sex[k]) out.push(Number(d.pct));
  return out;
}
