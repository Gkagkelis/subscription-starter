// HYPERADAR 2027 — Personas: δικαιώματα + χρέωση από το ΚΟΙΝΟ μηνιαίο υπόλοιπο Advisor/Personas (SPEC §18)
// ΕΓΚΡΙΘΗΚΕ (ιδιοκτήτης 7/12, D-040): δημιουργία 0 · μήνυμα 1 · φωτογραφία 3 · απάντηση ερωτηματολογίου 2 μονάδες ·
// νέες Personas/μήνα: Pro 20 · Business 60 · κοινό υπόλοιπο 100 (Pro) / 250 (Business). Ρυθμίζονται από hyperadar_settings 'personas'.
// Πάντα «Συνθετική Persona» · ποτέ κόμματα/πολιτικά πρόσωπα (υπάρχων κανόνας).
import { can, type PlanDef } from './plans2027';
import type { Db } from './ledger';

export type PersonaAction = 'create' | 'message' | 'photo' | 'survey';
// Μονάδες από το κοινό υπόλοιπο (Pro 100/μήνα · Business 250/μήνα) — ΠΡΟΤΑΣΗ
export const PERSONA_UNITS: Record<PersonaAction, number> = { create: 0, message: 1, photo: 3, survey: 2 };
export const PERSONA_UNITS_PROPOSAL = PERSONA_UNITS;   // συμβατότητα
// Enterprise: κατά σύμβαση (null = από τη ρύθμιση του λογαριασμού/σύμβασης)
export const PERSONA_NEW_PER_MONTH: Record<string, number | null> = { pro: 20, business: 60, enterprise: null };
export const PERSONA_LIMITS_PROPOSAL: Record<string, { personas_per_month: number | null }> = { pro: { personas_per_month: 20 }, business: { personas_per_month: 60 }, enterprise: { personas_per_month: null } };
// Απάντηση ερωτηματολογίου από Persona: έως 30 ερωτήσεις (D-040) — μία κλήση AI με ασφαλές όριο εξόδου (4.000 tokens ≈ 30 απαντήσεις
// με σύντομη αιτιολόγηση)· καλύπτει Quick/Basic/Plus (≤20) και τον πυρήνα μιας Deep· μεγαλύτερα → επιλογή των 30 πιο σχετικών.
export const PERSONA_SURVEY_MAX_Q = 30;
// ΜΕΤΡΗΜΕΝΟ κόστος AI ανά ενέργεια (USD, αξιολόγηση 8/12 — gpt-6-luna / gpt-image-2.6-flare): μήνυμα ≈0,0001 · φωτογραφία 0,044
export const PERSONA_COST_ESTIMATE = { message: 0.0001, create: 0.002, survey: 0.003, photo: 0.044 };

export function personaUnits(action: PersonaAction, cfg: Partial<Record<PersonaAction, number>> = {}): number {
  const v = cfg[action] ?? PERSONA_UNITS[action];
  return Number.isInteger(v) && v >= 0 ? v : PERSONA_UNITS[action];
}
export async function authorizePersona(db: Db, o: { account: string; plan: PlanDef; action: PersonaAction; key: string; study?: string | null; cfg?: Partial<Record<PersonaAction, number>>; user?: string | null; period_start?: string; new_limit?: number | null; questions?: number }) {
  if (!can(o.plan, 'personas')) return { ok: false as const, message: `Οι Συνθετικές Personas περιλαμβάνονται στο Pro και στο Business.` };
  if (o.action === 'survey' && (o.questions ?? 0) > PERSONA_SURVEY_MAX_Q) return { ok: false as const, message: `Μια Persona απαντά έως ${PERSONA_SURVEY_MAX_Q} ερωτήσεις ανά ερωτηματολόγιο.` };
  if (o.action === 'create') {
    const limit = o.new_limit !== undefined ? o.new_limit : (PERSONA_NEW_PER_MONTH[o.plan.id] ?? null);
    const d = new Date(); const start = o.period_start ?? new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
    const s = await db.fn<any>('hyperadar_persona_slot', { p_account: o.account, p_user: o.user ?? null, p_key: o.key, p_limit: limit, p_period_start: start });
    if (!s?.ok) return { ok: false as const, message: `Έφτασες το όριο των ${s?.limit} νέων Personas του μήνα.` };
  }
  const units = personaUnits(o.action, o.cfg);
  if (units === 0) return { ok: true as const, hold_id: null, units };
  const h = await db.fn<any>('hyperadar_hold', { p_account: o.account, p_buckets: ['advisor'], p_amount: units, p_key: o.key, p_study: o.study ?? null, p_purpose: 'persona_' + o.action, p_scope_study: null, p_now: new Date().toISOString(), p_meta: { action: o.action } });
  if (!h?.ok) return { ok: false as const, message: `Τα μηνύματα Advisor/Personas του μήνα δεν φτάνουν (χρειάζονται ${units}).` };
  return { ok: true as const, hold_id: h.hold_id as string, units };
}
