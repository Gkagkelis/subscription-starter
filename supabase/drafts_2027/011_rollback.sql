-- HYPERADAR 2027 — ROLLBACK της 011 (Admin). Μόνο συναρτήσεις ανάγνωσης/ρυθμίσεων· τα δεδομένα δεν αγγίζονται.
drop function if exists hyperadar_billing_alert_resolve(bigint, uuid);
drop function if exists hyperadar_billing_alerts_open(integer);
drop function if exists hyperadar_audit_recent(integer, text);
drop function if exists hyperadar_catalog_publish(text, text, uuid);
drop function if exists hyperadar_setting_set(text, jsonb, uuid);
drop function if exists hyperadar_admin_overview(timestamptz);
