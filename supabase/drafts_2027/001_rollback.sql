-- Επαναφορά του σχεδίου 001 (μόνο οι ΝΕΟΙ πίνακες· τα υπάρχοντα hyperadar_credits / hyperadar_usage / app_metadata δεν αγγίζονται)
drop function if exists hyperadar_hold(uuid, text, integer, text, uuid);
drop table if exists hyperadar_messages, hyperadar_threads, hyperadar_studies, hyperadar_saved_audiences, hyperadar_folders,
  hyperadar_projects, hyperadar_ledger, hyperadar_accounts, hyperadar_entitlements, hyperadar_workspace_members,
  hyperadar_workspaces, hyperadar_ai_costs, hyperadar_audit_log, hyperadar_plan_versions cascade;
drop function if exists hyperadar_can_read(uuid);
