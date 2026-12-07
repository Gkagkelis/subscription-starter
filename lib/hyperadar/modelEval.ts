// HYPERADAR 2027 — Φάση 4 · Αξιολόγηση μοντέλων ανά λειτουργία: ποιότητα · κόστος · ταχύτητα (D-037)
// Βαθμολογεί ΚΑΤΑΓΕΓΡΑΜΜΕΝΕΣ απαντήσεις (ίδιες ερωτήσεις, διαφορετικά μοντέλα). Καθαρός κώδικας — ΚΑΜΙΑ κλήση AI εδώ.
// Οι πραγματικές απαντήσεις του διαδόχου συλλέγονται μόνο με εγκεκριμένο προϋπολογισμό (scripts/model-eval.ts --live).

import { MODEL_INFO } from './models';
import { checkClaims, factIndex } from './claims';
import type { Fact } from './evidence';

export type Sample = { fn: string; model: string; case: string; ms: number; tokens: { in: number; cached?: number; out: number }; output: any; facts?: Fact[] };
export type Score = { valid: boolean; quality: number; notes: string[] };

const isNum = (x: any) => typeof x === 'number' && Number.isFinite(x);
// Εκτιμήσεις: έγκυρο JSON, κατανομές που αθροίζουν 100, όχι «τεμπέλικες» στρογγυλές τιμές, διαφορετικά σχήματα ανά ερώτηση
function scoreEstimate(out: any): Score {
  const notes: string[] = [];
  const est = Array.isArray(out?.estimates) ? out.estimates : null;
  if (!est?.length) return { valid: false, quality: 0, notes: ['χωρίς εκτιμήσεις'] };
  let good = 0; const shapes = new Set<string>();
  for (const e of est) {
    const v: number[] = Array.isArray(e?.pct) ? e.pct : Array.isArray(e?.dist) ? e.dist : [];
    if (v.length < 2 || !v.every(isNum)) { notes.push(`${e?.id}: χωρίς αριθμούς`); continue; }
    const sum = v.reduce((a, b) => a + b, 0);
    const lazy = v.filter((x) => Math.abs(x - Math.round(x / 5) * 5) < 0.05).length / v.length;
    if (Math.abs(sum - 100) > 1.5 && !e?.multi) { notes.push(`${e?.id}: άθροισμα ${sum}`); continue; }
    if (lazy > 0.6) { notes.push(`${e?.id}: στρογγυλές τιμές`); continue; }
    shapes.add(v.map((x) => Math.round(x)).join(',')); good++;
  }
  const dup = est.length - shapes.size;
  if (dup > 0) notes.push(`${dup} ίδια σχήματα`);
  return { valid: true, quality: Math.max(0, (good - dup * 0.5) / est.length), notes };
}
// Κείμενα Intelligence: ποσοστό ισχυρισμών που περνούν ΟΛΟΥΣ τους ελέγχους (αριθμοί + σημασιολογία)
function scoreClaims(out: any, facts: Fact[]): Score {
  const items: any[] = [];
  const walk = (x: any) => { if (!x) return; if (Array.isArray(x)) x.forEach(walk); else if (typeof x === 'object') { if (typeof x.t === 'string') items.push({ text: x.t, refs: x.r ?? [] }); else Object.values(x).forEach(walk); } };
  walk(out);
  if (!items.length) return { valid: false, quality: 0, notes: ['χωρίς προτάσεις'] };
  const c = checkClaims(items.map((i) => ({ ...i, type: 'finding' })), factIndex(facts));
  return { valid: true, quality: c.kept.length / items.length, notes: c.dropped.slice(0, 3).map((d) => d.issues.join('+')) };
}
export function scoreSample(s: Sample): Score {
  if (s.output == null) return { valid: false, quality: 0, notes: ['καμία απάντηση'] };
  return ['insights', 'advisor', 'chat', 'strategic'].includes(s.fn) ? scoreClaims(s.output, s.facts ?? []) : scoreEstimate(s.output);
}
export function costOf(s: Sample): number | null {
  const p = MODEL_INFO[s.model]?.price; if (!p) return null;
  const cached = s.tokens.cached ?? 0;
  return ((s.tokens.in - cached) * p.in + cached * p.cached + s.tokens.out * p.out) / 1e6;
}
const pct = (v: number[], q: number) => { if (!v.length) return 0; const a = [...v].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(q * a.length))]; };

// Σύνοψη ανά λειτουργία & μοντέλο + πρόταση: το φθηνότερο που κρατά την ποιότητα (≥ σημερινό − ανοχή) ΚΑΙ δεν αποσύρεται
export function evaluate(samples: Sample[], o: { baseline: Record<string, string>; tolerance?: number; now?: string }) {
  const tol = o.tolerance ?? 0.03; const now = new Date(o.now ?? Date.now()).getTime();
  const groups = new Map<string, Sample[]>();
  for (const s of samples) { const k = `${s.fn}|${s.model}`; groups.set(k, [...(groups.get(k) ?? []), s]); }
  const rows = Array.from(groups.entries()).map(([k, ss]) => {
    const [fn, model] = k.split('|');
    const sc = ss.map(scoreSample); const costs = ss.map(costOf);
    const info = MODEL_INFO[model];
    return { fn, model, n: ss.length, valid: sc.filter((x) => x.valid).length / ss.length, quality: Math.round((sc.reduce((a, x) => a + x.quality, 0) / ss.length) * 1000) / 1000,
      usd_per_call: costs.every((c) => c != null) ? Math.round(((costs as number[]).reduce((a, b) => a + b, 0) / ss.length) * 1e6) / 1e6 : null,
      p50_ms: pct(ss.map((s) => s.ms), 0.5), p95_ms: pct(ss.map((s) => s.ms), 0.95),
      retiring: Boolean(info?.shutdown && new Date(info.shutdown).getTime() <= now + 90 * 864e5), price_verified: /επίσημη/.test(info?.price_source ?? '') };
  });
  const pick: Record<string, { model: string | null; why: string }> = {};
  for (const fn of Array.from(new Set(rows.map((r) => r.fn)))) {
    const base = rows.find((r) => r.fn === fn && r.model === o.baseline[fn]);
    const ok = rows.filter((r) => r.fn === fn && !r.retiring && r.valid >= 0.98 && (!base || r.quality >= base.quality - tol))
      .sort((a, b) => (a.usd_per_call ?? 9) - (b.usd_per_call ?? 9) || a.p95_ms - b.p95_ms);
    pick[fn] = ok.length ? { model: ok[0].model, why: `ποιότητα ${ok[0].quality} (σημερινό ${base?.quality ?? '—'}) · $${ok[0].usd_per_call ?? '?'} / κλήση · p95 ${ok[0].p95_ms} ms${ok[0].price_verified ? '' : ' · τιμή προς επιβεβαίωση'}` }
      : { model: null, why: 'κανένας υποψήφιος δεν κράτησε την ποιότητα — χρειάζεται προσαρμογή οδηγιών ή άλλο μοντέλο' };
  }
  return { rows, pick };
}
