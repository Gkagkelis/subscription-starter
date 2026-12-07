-- HYPERADAR 2027 — αναίρεση του 002 (σβήνει ΜΟΝΟ ό,τι δημιούργησε το 002· κανένας υπάρχων πίνακας/δεδομένο δεν επηρεάζεται).
-- ΠΡΟΣΟΧΗ: αν το 002 έχει χρησιμοποιηθεί live, η αναίρεση σβήνει και το λογιστήριο/Studio → πρώτα export.
drop view if exists hyperadar_ai_cost_summary;
drop function if exists hyperadar_ai_cost_log(jsonb);
drop function if exists hyperadar_studies_set_retention(uuid,timestamptz);
drop function if exists hyperadar_retention_sweep(timestamptz,integer,integer);
drop function if exists hyperadar_study_fail(uuid,text,timestamptz);
drop function if exists hyperadar_study_complete(uuid,jsonb,timestamptz,timestamptz);
drop function if exists hyperadar_study_create(jsonb);
drop function if exists hyperadar_release_stale(interval,interval,timestamptz);
drop function if exists hyperadar_expire_lots(timestamptz);
drop function if exists hyperadar_adjust(uuid,text,integer,text,uuid,text,timestamptz,timestamptz);
drop function if exists hyperadar_refund(uuid,uuid,text,timestamptz);
drop function if exists hyperadar_release(uuid,text,timestamptz);
drop function if exists hyperadar__give_back(hyperadar_holds,text,timestamptz,text,uuid);
drop function if exists hyperadar_capture(uuid,timestamptz);
drop function if exists hyperadar_hold(uuid,text[],integer,text,uuid,text,uuid,timestamptz,jsonb);
drop function if exists hyperadar_balances(uuid,timestamptz);
drop function if exists hyperadar_grant(uuid,text,integer,timestamptz,text,uuid,uuid,text,text,uuid);
drop function if exists hyperadar_entitle(uuid,text,text,text,text,text,timestamptz,timestamptz,jsonb,text);
drop function if exists hyperadar_ensure_account(uuid,text);
drop table if exists hyperadar_messages, hyperadar_threads, hyperadar_studies, hyperadar_saved_audiences, hyperadar_folders,
  hyperadar_projects, hyperadar_ledger, hyperadar_holds, hyperadar_lots, hyperadar_entitlements, hyperadar_accounts,
  hyperadar_workspace_members, hyperadar_workspaces, hyperadar_ai_costs, hyperadar_audit_log, hyperadar_settings,
  hyperadar_plan_versions cascade;
drop function if exists hyperadar_lot_guard();
drop function if exists hyperadar_ledger_append_only();
drop function if exists hyperadar_can_read(uuid);
