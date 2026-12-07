// HYPERADAR 2027 — Μόνιμη καταγραφή κόστους AI (Φάση 2, απόφαση T-009 · SPEC §29)
// Παίρνει τις γραμμές του ΥΠΑΡΧΟΝΤΟΣ μετρητή (meter.ts: tokens ανά κλήση) και τις αποθηκεύει τιμολογημένες.
// ΚΑΜΙΑ νέα κλήση API. Τα tokens αποθηκεύονται αυτούσια → το κόστος ξαναϋπολογίζεται αν αλλάξει ο τιμοκατάλογος.
// Ο πελάτης ΔΕΝ βλέπει ποτέ κόστος (πίνακας χωρίς RLS policy → μόνο service role).

import type { MeterRow } from './meter';
import type { Db } from './ledger';

// Τιμοκατάλογος OpenAI σε $ ανά 1M tokens (in / cached in / out) + ανά αναζήτηση/εικόνα.
// Πηγή: δημόσιος τιμοκατάλογος OpenAI όπως ίσχυε στη γνώση του Claude (Ιούνιος 2026) + η μέτρηση 6/12 για εικόνα/αναζήτηση.
// ΠΡΕΠΕΙ να επιβεβαιώνεται από τον admin πριν χρησιμοποιηθεί για αποφάσεις τιμολόγησης (price_ref καταγράφεται σε κάθε γραμμή).
export const PRICE_REF = 'openai-2026-06-est';
export const PRICES: Record<string, { in: number; cached: number; out: number }> = {
  'gpt-4.1-nano': { in: 0.10, cached: 0.025, out: 0.40 },
  'gpt-4.1-mini': { in: 0.40, cached: 0.10, out: 1.60 },
  'gpt-4.1': { in: 2.00, cached: 0.50, out: 8.00 },
  'gpt-4o-mini': { in: 0.15, cached: 0.075, out: 0.60 },
  'gpt-4o': { in: 2.50, cached: 1.25, out: 10.00 }
};
export const PER_WEB_SEARCH = 0.025;   // μετρημένο 6/12 (gpt-4o-mini web search)
export const PER_IMAGE = 0.044;        // μετρημένο 6/12 (φωτογραφία Persona)

// Μοντέλο με ημερομηνία (π.χ. gpt-4.1-mini-2025-04-14) → η μακρύτερη γνωστή αρχή
export function priceFor(model: string) {
  const m = String(model || '').toLowerCase();
  const key = Object.keys(PRICES).filter((k) => m === k || m.startsWith(k + '-')).sort((a, b) => b.length - a.length)[0];
  return key ? { key, ...PRICES[key] } : null;
}
export function rowUsd(r: MeterRow): { usd: number; known: boolean } {
  const p = priceFor(r.model);
  const fresh = Math.max(0, (r.in || 0) - (r.cached || 0));
  const tok = p ? (fresh * p.in + (r.cached || 0) * p.cached + (r.out || 0) * p.out) / 1e6 : 0;
  const usd = tok + (r.web || 0) * PER_WEB_SEARCH + (r.images || 0) * PER_IMAGE;
  return { usd: Math.round(usd * 1e6) / 1e6, known: Boolean(p) || (!r.in && !r.out) };
}

export type CostCtx = { op: string; user_id?: string | null; account_id?: string | null; study_id?: string | null };
export function costRows(rows: MeterRow[], ctx: CostCtx) {
  return rows.map((r) => {
    const { usd, known } = rowUsd(r);
    return { study_id: ctx.study_id ?? null, account_id: ctx.account_id ?? ctx.user_id ?? null, user_id: ctx.user_id ?? null, op: ctx.op,
      kind: r.kind, model: r.model, tok_in: r.in || 0, tok_cached: r.cached || 0, tok_out: r.out || 0, web: r.web || 0, images: r.images || 0,
      usd, price_ref: known ? PRICE_REF : `${PRICE_REF}:unknown-model`, ms: r.ms };
  });
}
export function totalUsd(rows: MeterRow[]) { return Math.round(rows.reduce((a, r) => a + rowUsd(r).usd, 0) * 1e6) / 1e6; }

// Αποθήκευση: ΠΟΤΕ δεν ρίχνει την έρευνα του πελάτη — αν η εγγραφή αποτύχει, απλώς επιστρέφει 0.
export async function persistCosts(db: Db, rows: MeterRow[], ctx: CostCtx): Promise<number> {
  if (!rows.length) return 0;
  try { return Number(await db.fn<number>('hyperadar_ai_cost_log', { p_rows: costRows(rows, ctx) })) || 0; } catch { return 0; }
}
