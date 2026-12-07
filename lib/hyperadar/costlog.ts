// HYPERADAR 2027 — Μόνιμη καταγραφή κόστους AI (απόφαση T-009 · SPEC §29 · έγκριση ιδιοκτήτη 7/12 για ενεργοποίηση μετά το backup)
// Παίρνει τις γραμμές του ΥΠΑΡΧΟΝΤΟΣ μετρητή (meter.ts: η χρήση που επιστρέφει ο ίδιος ο πάροχος σε κάθε απάντηση)
// και τις αποθηκεύει τιμολογημένες. ΚΑΜΙΑ πρόσθετη κλήση AI. Αν η εγγραφή αποτύχει, η έρευνα του πελάτη ΔΕΝ επηρεάζεται.
// Ο πελάτης ΔΕΝ βλέπει ποτέ κόστος (πίνακας/σύνοψη χωρίς πρόσβαση για anon/authenticated).
//
// «Μετρημένο» vs «εκτίμηση»:
//   basis = measured_usage → tokens/αναζητήσεις/εικόνες όπως τα μέτρησε ο πάροχος × ΕΠΙΣΗΜΟΣ τιμοκατάλογος (πηγές παρακάτω)
//   basis = estimated      → άγνωστο μοντέλο ή ελλιπής χρήση (σημαδεύεται, δεν γίνεται σιωπηλά 0)

import type { MeterRow } from './meter';
import type { Db } from './ledger';

// ── Επίσημος τιμοκατάλογος OpenAI (επαληθεύτηκε 7/12/2026 από developers.openai.com) ──
//   gpt-4.1:       https://developers.openai.com/api/docs/models/gpt-4.1        $2 / $0.50 cached / $8 ανά 1M
//   gpt-4.1-mini:  https://developers.openai.com/api/docs/models/gpt-4.1-mini   $0.40 / $0.10 / $1.60   (η OpenAI τα σημειώνει «Deprecated»)
//   gpt-4o-mini:   ίδια σελίδα, «Quick comparison»                               $0.15 / $0.075 / $0.60
//   web search:    https://developers.openai.com/api/docs/pricing  $10.00 / 1k κλήσεις + search content tokens στην τιμή του μοντέλου·
//                  για gpt-4o-mini / gpt-4.1-mini: σταθερό μπλοκ 8.000 input tokens ανά κλήση (θεωρούνται μέσα στα input tokens της απάντησης)
//                  web_search_preview (εφεδρικό εργαλείο): $25.00 / 1k κλήσεις, content tokens δωρεάν
//   gpt-image-1:   https://developers.openai.com/api/docs/models/gpt-image-1   ανά εικόνα: low 1024² $0.011 · medium 1024² $0.042 (μετρημένο 6/12: ~$0.044)
export const PRICE_REF = 'openai-official-2026-12-07';
export const PROVIDER = 'openai';
export const PRICES: Record<string, { in: number; cached: number; out: number }> = {
  'gpt-4.1-nano': { in: 0.10, cached: 0.025, out: 0.40 },
  'gpt-4.1-mini': { in: 0.40, cached: 0.10, out: 1.60 },
  'gpt-4.1': { in: 2.00, cached: 0.50, out: 8.00 },
  'gpt-4o-mini': { in: 0.15, cached: 0.075, out: 0.60 },
  'gpt-4o': { in: 2.50, cached: 1.25, out: 10.00 }
};
export const PER_WEB_SEARCH = 0.010;          // web_search (μη-preview) — τέλος ανά κλήση
export const PER_WEB_SEARCH_PREVIEW = 0.025;  // web_search_preview — μόνο αν χρησιμοποιηθεί το εφεδρικό εργαλείο
export const PER_IMAGE: Record<string, number> = { 'gpt-image-1': 0.042, 'gpt-image-1-mini': 0.011 }; // medium 1024×1024
export const PER_IMAGE_DEFAULT = 0.042;

// Μοντέλο με ημερομηνία (π.χ. gpt-4.1-mini-2025-04-14) → η μακρύτερη γνωστή αρχή
export function priceFor(model: string) {
  const m = String(model || '').toLowerCase();
  const key = Object.keys(PRICES).filter((k) => m === k || m.startsWith(k + '-')).sort((a, b) => b.length - a.length)[0];
  return key ? { key, ...PRICES[key] } : null;
}
export function rowUsd(r: MeterRow & { web_preview?: boolean }): { usd: number; usd_web: number; usd_images: number; known: boolean } {
  const isImage = (r.images ?? 0) > 0 || /image/.test(String(r.kind) + String(r.model));
  const p = priceFor(r.model);
  const fresh = Math.max(0, (r.in || 0) - (r.cached || 0));
  const tok = p ? (fresh * p.in + (r.cached || 0) * p.cached + (r.out || 0) * p.out) / 1e6 : 0;
  const usd_web = (r.web || 0) * (r.web_preview ? PER_WEB_SEARCH_PREVIEW : PER_WEB_SEARCH);
  const imgKey = Object.keys(PER_IMAGE).find((k) => String(r.model || '').startsWith(k));
  const usd_images = (r.images || 0) * (imgKey ? PER_IMAGE[imgKey] : PER_IMAGE_DEFAULT);
  const known = Boolean(p) || isImage || (!r.in && !r.out);
  const round = (x: number) => Math.round(x * 1e6) / 1e6;
  return { usd: round(tok + usd_web + usd_images), usd_web: round(usd_web), usd_images: round(usd_images), known };
}

// Ενέργεια του server → λειτουργία (για «κόστος Insights / Advisor / Personas / Strategic …»)
export function categoryOf(op: string): string {
  const o = String(op || '');
  if (/^(run|deep_start|deep_chunk|deep_finalize|segments|microdata|ground)/.test(o)) return 'research';
  if (/^(design|outline|audience)/.test(o)) return 'design';
  if (/^import/.test(o)) return 'import';
  if (/^insights/.test(o)) return 'insights';
  if (/^(advise|advisor)/.test(o)) return 'advisor';
  if (/^persona/.test(o)) return 'personas';
  if (/^(strategic|compare|comparison)/.test(o)) return 'strategic';
  return 'other';
}

export type CostCtx = { op: string; user_id?: string | null; account_id?: string | null; study_id?: string | null; plan_id?: string | null; request_ok?: boolean };
export function costRows(rows: MeterRow[], ctx: CostCtx) {
  return rows.map((r) => {
    const { usd, usd_web, usd_images, known } = rowUsd(r);
    return { study_id: ctx.study_id ?? null, account_id: ctx.account_id ?? ctx.user_id ?? null, user_id: ctx.user_id ?? null, plan_id: ctx.plan_id ?? null,
      provider: PROVIDER, op: ctx.op, category: categoryOf(ctx.op), kind: r.kind, model: r.model,
      tok_in: r.in || 0, tok_cached: r.cached || 0, tok_out: r.out || 0, web: r.web || 0, images: r.images || 0,
      usd, usd_web, usd_images, basis: known ? 'measured_usage' : 'estimated', request_ok: ctx.request_ok ?? true,
      price_ref: known ? PRICE_REF : `${PRICE_REF}:unknown-model`, ms: r.ms };
  });
}
export function totalUsd(rows: MeterRow[]) { return Math.round(rows.reduce((a, r) => a + rowUsd(r).usd, 0) * 1e6) / 1e6; }

// Αποθήκευση: ΠΟΤΕ δεν ρίχνει την έρευνα του πελάτη — αν η εγγραφή αποτύχει, απλώς επιστρέφει 0.
export async function persistCosts(db: Db, rows: MeterRow[], ctx: CostCtx): Promise<number> {
  if (!rows.length) return 0;
  try { return Number(await db.fn<number>('hyperadar_ai_cost_log', { p_rows: costRows(rows, ctx) })) || 0; } catch { return 0; }
}
