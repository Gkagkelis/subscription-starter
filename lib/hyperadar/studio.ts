// HYPERADAR 2027 — My Hyperadar Studio: βασική υποδομή (Φάση 2)
// «Ο προσωπικός σου χώρος έρευνας»: κάθε ολοκληρωμένη έρευνα αποθηκεύεται ΜΙΑ φορά με ό,τι χρειάζεται
// (αρχικό αίτημα αυτούσιο, κοινό, ερωτηματολόγιο, αποτελέσματα, Insights, έλεγχος ποιότητας, συνθετικά προφίλ της εκτέλεσης)
// → η επαναπροβολή/λήψη PDF/CSV ΔΕΝ ξανακαλεί AI και ΔΕΝ χρεώνει (SPEC §15 «Πότε δεν υπάρχει νέα χρέωση»).
// Διατήρηση (D-020): προπληρωμένα 12 μήνες από την ολοκλήρωση · συνδρομές όσο διαρκεί η συνδρομή + 12 μήνες.
// Ολοκλήρωση + οριστική χρέωση γίνονται στην ΙΔΙΑ συναλλαγή της βάσης· αποτυχία → η δέσμευση επιστρέφει.

import { retentionUntil, can, type PlanDef, type ResearchType } from './plans2027';
import type { Db } from './ledger';

export type StudyStart = {
  account: string; user: string; plan: PlanDef; research_type: ResearchType | null; hold_id: string | null;
  title?: string | null; brief: string; goal?: string | null; sample: unknown; questionnaire: unknown;
  project_id?: string | null; folder_id?: string | null; engine_version?: string | null;
};
export async function startStudy(db: Db, s: StudyStart): Promise<string> {
  // Φάκελοι/projects μόνο όπου το πακέτο τα περιλαμβάνει (το backend ελέγχει — όχι το κρυμμένο κουμπί)
  const project_id = s.project_id && can(s.plan, 'studio_projects') ? s.project_id : null;
  const folder_id = s.folder_id && can(s.plan, 'studio_folders') ? s.folder_id : null;
  return db.fn<string>('hyperadar_study_create', { p: {
    account_id: s.account, created_by: s.user, project_id, folder_id,
    title: (s.title || s.brief || '').trim().slice(0, 140) || 'Έρευνα χωρίς τίτλο',
    research_type: s.research_type, plan_id: s.plan.id, plan_version: s.plan.version, engine_version: s.engine_version ?? null,
    brief: s.brief, goal: s.goal ?? null, sample: s.sample ?? null, questionnaire: s.questionnaire ?? null, hold_id: s.hold_id
  } });
}

export async function completeStudy(db: Db, o: { study: string; plan: PlanDef; results: unknown; insights?: unknown; qc?: unknown; microdata_path?: string | null; now?: string; subscription_ended_at?: string | null }) {
  const now = o.now ?? new Date().toISOString();
  const until = retentionUntil(o.plan, { completed_at: now, subscription_ended_at: o.subscription_ended_at ?? null });
  return db.fn<any>('hyperadar_study_complete', { p_study: o.study, p: { results: o.results ?? null, insights: o.insights ?? null, qc: o.qc ?? null, microdata_path: o.microdata_path ?? null }, p_retention_until: until, p_now: now });
}
export async function failStudy(db: Db, study: string, reason: string, now?: string) {
  return db.fn<any>('hyperadar_study_fail', { p_study: study, p_reason: reason.slice(0, 300), p_now: now ?? new Date().toISOString() });
}
// Λήξη συνδρομής → οι έρευνες κρατιούνται 12 μήνες ακόμα· επανενεργοποίηση → ξανά «όσο διαρκεί η συνδρομή»
export async function onSubscriptionEnded(db: Db, account: string, endedAt: string, months = 12) {
  const d = new Date(endedAt); d.setUTCMonth(d.getUTCMonth() + months);
  return db.fn<number>('hyperadar_studies_set_retention', { p_account: account, p_until: d.toISOString() });
}
export async function onSubscriptionReactivated(db: Db, account: string) {
  return db.fn<number>('hyperadar_studies_set_retention', { p_account: account, p_until: null });
}
// Καθημερινή εργασία: ειδοποίηση 30 ημέρες πριν, μετά soft delete (οριστική διαγραφή αρχείων ξεχωριστά)
export async function retentionSweep(db: Db, now?: string, noticeDays = 30, minWarningDays = 7) {
  return db.fn<{ notices: any[]; deleted: any[] }>('hyperadar_retention_sweep', { p_now: now ?? new Date().toISOString(), p_notice_days: noticeDays, p_min_warning_days: minWarningDays });
}
