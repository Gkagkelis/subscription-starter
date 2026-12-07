-- HYPERADAR 2027 — ROLLBACK της 009 (Billing). Σβήνει ΜΟΝΟ ό,τι πρόσθεσε η 009. Δικαιώματα/λογιστήριο ΔΕΝ αγγίζονται.
drop function if exists hyperadar_has_plan(uuid, text);
drop function if exists hyperadar_billing_alert(uuid, text, text, jsonb);
drop function if exists hyperadar_entitlement_set_status(text, text, text, timestamptz, uuid, text);
drop function if exists hyperadar_revoke_lots(uuid, text, uuid, text[], text, uuid, timestamptz);
drop function if exists hyperadar_subscription_sync(uuid, text, text, text, text, timestamptz, timestamptz, boolean, timestamptz, jsonb);
drop function if exists hyperadar_billing_event_end(text, text, jsonb);
drop function if exists hyperadar_billing_event_begin(text, text, text);
drop table if exists hyperadar_billing_alerts;
drop table if exists hyperadar_billing_customers;
drop table if exists hyperadar_billing_events;
