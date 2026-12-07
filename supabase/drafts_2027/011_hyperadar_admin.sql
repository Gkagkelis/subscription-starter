-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- HYPERADAR 2027 — Φάση 7 · Admin & Analytics  ·  απαιτεί 002–010
-- ΚΑΤΑΣΤΑΣΗ: ΔΟΚΙΜΑΣΜΕΝΟ ΜΟΝΟ ΣΕ ΑΠΟΜΟΝΩΜΕΝΗ ΤΟΠΙΚΗ POSTGRES. ΔΕΝ ΕΧΕΙ ΕΦΑΡΜΟΣΤΕΙ ΣΤΗ LIVE ΒΑΣΗ.
--   • Μία κλήση «κατάσταση πλατφόρμας» (μόνο ανάγνωση): πελάτες, συνδρομές, έσοδα (Polar γεγονότα), credits, κόστος AI, ουρά, βάση
--   • Ρυθμίσεις (launch_date, όρια, Personas, ουρά, διατήρηση) με audit log (πριν/μετά, ποιος, πότε)
--   • Ελεγχόμενη δημοσίευση καταλόγου: draft → published (ποτέ απευθείας αλλαγή ενεργών χρεώσεων)
-- ════════════════════════════════════════════════════════════════════════════════════════════════
create or replace function hyperadar_admin_overview(p_now timestamptz default now()) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'generated_at', p_now,
    'accounts', (select count(*) from hyperadar_accounts),
    'entitlements', (select coalesce(jsonb_object_agg(k, n), '{}') from (select plan_id || ':' || status as k, count(*) as n from hyperadar_entitlements group by 1) x),
    'active_subscriptions', (select count(*) from hyperadar_entitlements where family = 'subscription' and status in ('active','past_due') and (ends_at is null or ends_at > p_now)),
    'cancel_at_period_end', (select count(*) from hyperadar_entitlements where family = 'subscription' and cancel_at_period_end and status = 'active'),
    'past_due', (select count(*) from hyperadar_entitlements where status = 'past_due'),
    'prepaid_30d', (select count(*) from hyperadar_entitlements where family = 'prepaid' and created_at > p_now - interval '30 days'),
    'repeat_buyers', (select count(*) from (select account_id from hyperadar_entitlements where family = 'prepaid' group by account_id having count(*) > 1) x),
    'expiring_7d', (select count(*) from hyperadar_entitlements where ends_at between p_now and p_now + interval '7 days'),
    'unused_credits', (select coalesce(jsonb_object_agg(bucket, units), '{}') from (
        select l.bucket, sum(greatest(0, coalesce(g.s, 0)))::int as units from hyperadar_lots l
        left join (select lot_id, sum(delta) s from hyperadar_ledger group by lot_id) g on g.lot_id = l.id
        where l.expires_at is null or l.expires_at > p_now group by l.bucket) x),
    'refunds_30d', (select count(*) from hyperadar_ledger where kind = 'refund' and created_at > p_now - interval '30 days'),
    'studies', (select coalesce(jsonb_object_agg(k, n), '{}') from (select coalesce(research_type, '?') || ':' || status as k, count(*) as n from hyperadar_studies where created_at > p_now - interval '30 days' group by 1) x),
    'ai_cost_30d', (select coalesce(jsonb_object_agg(category, usd), '{}') from (select category, round(sum(usd), 4) usd from hyperadar_ai_costs where created_at > p_now - interval '30 days' group by 1) x),
    'ai_cost_by_plan_30d', (select coalesce(jsonb_object_agg(coalesce(plan_id, '?'), usd), '{}') from (select plan_id, round(sum(usd), 4) usd from hyperadar_ai_costs where created_at > p_now - interval '30 days' group by 1) x),
    'ai_cost_by_type_30d', (select coalesce(jsonb_object_agg(t, usd), '{}') from (select s.research_type t, round(avg(s.cost_usd), 4) usd from hyperadar_studies s where s.cost_usd is not null and s.created_at > p_now - interval '30 days' group by 1) x),
    'ai_failed_30d', (select count(*) from hyperadar_ai_costs where not request_ok and created_at > p_now - interval '30 days'),
    'models_30d', (select coalesce(jsonb_object_agg(k, n), '{}') from (select coalesce(fn, category) || ' → ' || model as k, count(*) n from hyperadar_ai_costs where created_at > p_now - interval '30 days' group by 1) x),
    'queue', (select jsonb_build_object('running', count(*) filter (where status = 'running'), 'queued', count(*) filter (where status = 'queued'),
                'retry_wait', count(*) filter (where status = 'retry_wait'), 'failed_24h', count(*) filter (where status = 'failed' and finished_at > p_now - interval '1 day'), 'done_24h', count(*) filter (where status = 'completed' and finished_at > p_now - interval '1 day'), 'avg_seconds_24h', round(avg(extract(epoch from finished_at - created_at)) filter (where status = 'completed' and finished_at > p_now - interval '1 day')))
              from hyperadar_jobs),
    'queue_settings', (select value from hyperadar_settings where key = 'queue'),
    'billing_events_7d', (select coalesce(jsonb_object_agg(k, n), '{}') from (select type || ':' || status k, count(*) n from hyperadar_billing_events where received_at > p_now - interval '7 days' group by 1) x),
    'billing_alerts_open', (select count(*) from hyperadar_billing_alerts where resolved_at is null),
    'db_bytes', pg_database_size(current_database()),
    'tables', (select coalesce(jsonb_object_agg(relname, bytes), '{}') from (select c.relname, pg_total_relation_size(c.oid) bytes from pg_class c join pg_namespace n on n.oid = c.relnamespace
                where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'hyperadar_%' order by 2 desc limit 15) x)
  );
$$;

-- Ρυθμίσεις: αλλαγή ΜΟΝΟ με ταυτότητα admin + audit (πριν/μετά). Επιτρεπτά κλειδιά — όχι αυθαίρετα.
create or replace function hyperadar_setting_set(p_key text, p_value jsonb, p_actor uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare prev jsonb;
begin
  if p_actor is null then return jsonb_build_object('ok', false, 'error', 'actor_required'); end if;
  if p_key not in ('launch_date','queue','corporate_limits','personas','retention','web_searches','one_offer') then return jsonb_build_object('ok', false, 'error', 'key_not_allowed'); end if;
  select value into prev from hyperadar_settings where key = p_key for update;
  if prev is not distinct from p_value then return jsonb_build_object('ok', true, 'unchanged', true); end if;
  insert into hyperadar_settings(key, value, updated_by) values (p_key, p_value, p_actor)
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by;
  perform hyperadar__audit(p_actor, 'setting_set', 'setting', p_key, prev, p_value);
  return jsonb_build_object('ok', true, 'previous', prev);
end $$;

-- Κατάλογος: πρόχειρη έκδοση → δημοσίευση (με έλεγχο ότι υπάρχει πρόχειρο και καταγραφή)
create or replace function hyperadar_catalog_publish(p_plan text, p_version text, p_actor uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v hyperadar_plan_versions;
begin
  if p_actor is null then return jsonb_build_object('ok', false, 'error', 'actor_required'); end if;
  select * into v from hyperadar_plan_versions where plan_id = p_plan and version = p_version for update;
  if v.plan_id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v.published_at is not null then return jsonb_build_object('ok', true, 'already', true); end if;
  if v.polar is null or (v.polar->>'checked_at') is null then return jsonb_build_object('ok', false, 'error', 'polar_agreement_not_verified'); end if;
  update hyperadar_plan_versions set status = 'published', published_at = now(), published_by = p_actor where plan_id = p_plan and version = p_version;
  perform hyperadar__audit(p_actor, 'catalog_publish', 'plan_version', p_plan || '@' || p_version, null, to_jsonb(v));
  return jsonb_build_object('ok', true);
end $$;

create or replace function hyperadar_audit_recent(p_limit integer default 100, p_entity text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.id desc), '[]') from (select id, actor_user_id, action, entity, entity_id, before, after, created_at from hyperadar_audit_log
    where p_entity is null or entity = p_entity order by id desc limit greatest(1, least(p_limit, 500))) x;
$$;
create or replace function hyperadar_billing_alerts_open(p_limit integer default 50) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.id desc), '[]') from (select * from hyperadar_billing_alerts where resolved_at is null order by id desc limit greatest(1, least(p_limit, 200))) x;
$$;
create or replace function hyperadar_billing_alert_resolve(p_id bigint, p_actor uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_actor is null then return jsonb_build_object('ok', false, 'error', 'actor_required'); end if;
  update hyperadar_billing_alerts set resolved_at = now(), resolved_by = p_actor where id = p_id and resolved_at is null;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found_or_resolved'); end if;
  perform hyperadar__audit(p_actor, 'billing_alert_resolve', 'billing_alert', p_id::text, null, null);
  return jsonb_build_object('ok', true);
end $$;

do $$ declare f text; begin
  foreach f in array array['hyperadar_admin_overview(timestamptz)', 'hyperadar_setting_set(text, jsonb, uuid)', 'hyperadar_catalog_publish(text, text, uuid)',
    'hyperadar_audit_recent(integer, text)', 'hyperadar_billing_alerts_open(integer)', 'hyperadar_billing_alert_resolve(bigint, uuid)'] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
end $$;
