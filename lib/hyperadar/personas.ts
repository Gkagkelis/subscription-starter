// HYPERADAR 2027 — Φάση 4 · Personas: δικαιώματα + χρέωση από το ΚΟΙΝΟ μηνιαίο υπόλοιπο Advisor/Personas (SPEC §18 · P-04)
// Η ΚΟΣΤΟΛΟΓΗΣΗ ΕΙΝΑΙ ΠΡΟΤΑΣΗ (D-036: «παρουσίασε προτάσεις ΠΡΙΝ οριστικοποιηθούν») — αλλάζει από ρύθμιση, χωρίς κώδικα.
// Πάντα «Συνθετική Persona» · ποτέ κόμματα/πολιτικά πρόσωπα (υπάρχων κανόνας).
import { can, type PlanDef } from './plans2027';
import type { Db } from './ledger';

export type PersonaAction = 'create' | 'message' | 'photo' | 'survey';
// Μονάδες από το κοινό υπόλοιπο (Pro 100/μήνα · Business 250/μήνα) — ΠΡΟΤΑΣΗ
export const PERSONA_UNITS_PROPOSAL: Record<PersonaAction, number> = { create: 0, message: 1, photo: 3, survey: 2 };
export const PERSONA_LIMITS_PROPOSAL: Record<string, { personas_per_month: number }> = { pro: { personas_per_month: 20 }, business: { personas_per_month: 60 }, enterprise: { personas_per_month: 200 } };
// Εκτιμώμενο κόστος AI ανά ενέργεια (USD) — για την απόφαση· από επίσημες τιμές 7/12 (gpt-4.1-mini) και gpt-image (0,042/εικόνα)
export const PERSONA_COST_ESTIMATE = { message: 0.0016, create: 0.004, survey: 0.006, photo: 0.042 };

export function personaUnits(action: PersonaAction, cfg: Partial<Record<PersonaAction, number>> = {}): number {
  const v = cfg[action] ?? PERSONA_UNITS_PROPOSAL[action];
  return Number.isInteger(v) && v >= 0 ? v : PERSONA_UNITS_PROPOSAL[action];
}
export async function authorizePersona(db: Db, o: { account: string; plan: PlanDef; action: PersonaAction; key: string; study?: string | null; cfg?: Partial<Record<PersonaAction, number>> }) {
  if (!can(o.plan, 'personas')) return { ok: false as const, message: `Οι Συνθετικές Personas περιλαμβάνονται στο Pro και στο Business.` };
  const units = personaUnits(o.action, o.cfg);
  if (units === 0) return { ok: true as const, hold_id: null, units };
  const h = await db.fn<any>('hyperadar_hold', { p_account: o.account, p_buckets: ['advisor'], p_amount: units, p_key: o.key, p_study: o.study ?? null, p_purpose: 'persona_' + o.action, p_scope_study: null, p_now: new Date().toISOString(), p_meta: { action: o.action } });
  if (!h?.ok) return { ok: false as const, message: `Τα μηνύματα Advisor/Personas του μήνα δεν φτάνουν (χρειάζονται ${units}).` };
  return { ok: true as const, hold_id: h.hold_id as string, units };
}
