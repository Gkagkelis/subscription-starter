-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- HYPERADAR 2027 — Model Management (D-038)  ·  απαιτεί 002, 006 (hyperadar__audit)
-- ΚΑΤΑΣΤΑΣΗ: ΔΟΚΙΜΑΣΜΕΝΟ ΜΟΝΟ ΣΕ ΑΠΟΜΟΝΩΜΕΝΗ ΤΟΠΙΚΗ POSTGRES. ΔΕΝ ΕΧΕΙ ΕΦΑΡΜΟΣΤΕΙ ΣΤΗ LIVE ΒΑΣΗ (θέλει έγκριση).
--   • Ρυθμίσεις μοντέλων ανά λειτουργία από τον διαχειριστή: κάθε αλλαγή = ΝΕΑ έκδοση (ποτέ επεξεργασία παλιάς)
--   • Ακριβώς μία ενεργή έκδοση · επαναφορά = ενεργοποίηση παλαιότερης έκδοσης (νέα εγγραφή στο audit log)
--   • Η επικύρωση (μοντέλα που αποσύρονται, εφεδρικό κατώτερης βαθμίδας, όρια) γίνεται στον server (models.validateOverrides)
--     ΠΡΙΝ από την κλήση· εδώ ελέγχεται ξανά η βασική μορφή.
--   • Κόστος AI: νέα στήλη fn (λειτουργία) ώστε να φαίνεται το κόστος και το μοντέλο ανά λειτουργία
-- ════════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists hyperadar_model_config (
  version     bigserial primary key,
  config      jsonb not null check (jsonb_typeof(config) = 'object'),
  note        text,
  created_by  uuid not null,
  created_at  timestamptz not null default now(),
  active      boolean not null default false,
  activated_at timestamptz,
  based_on    bigint references hyperadar_model_config(version)
);
create unique index if not exists hyperadar_model_config_one_active on hyperadar_model_config((true)) where active;
alter table hyperadar_model_config enable row level security;   -- καμία πολιτική = κανείς εκτός από service role

alter table hyperadar_ai_costs add column if not exists fn text;
create index if not exists hyperadar_ai_costs_fn on hyperadar_ai_costs(fn, created_at);

-- Νέα έκδοση + ενεργοποίηση (ατομικά)
create or replace function hyperadar_model_config_set(p_config jsonb, p_actor uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare prev hyperadar_model_config; v bigint;
begin
  if p_config is null or jsonb_typeof(p_config) <> 'object' then return jsonb_build_object('ok', false, 'error', 'bad_config'); end if;
  if p_actor is null then return jsonb_build_object('ok', false, 'error', 'actor_required'); end if;
  perform pg_advisory_xact_lock(hashtext('hyperadar_model_config'));
  select * into prev from hyperadar_model_config where active;
  if prev.version is not null and prev.config = p_config then return jsonb_build_object('ok', true, 'version', prev.version, 'unchanged', true); end if;
  update hyperadar_model_config set active = false where active;
  insert into hyperadar_model_config(config, note, created_by, active, activated_at, based_on)
  values (p_config, left(p_note, 500), p_actor, true, now(), prev.version) returning version into v;
  perform hyperadar__audit(p_actor, 'model_config_set', 'model_config', v::text, coalesce(prev.config, '{}'::jsonb), p_config);
  return jsonb_build_object('ok', true, 'version', v, 'previous', prev.version);
end $$;

-- Επαναφορά σε προηγούμενη έκδοση (version) ή στις προεπιλογές του κώδικα (version = 0 → κενή ρύθμιση)
create or replace function hyperadar_model_config_rollback(p_version bigint, p_actor uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tgt hyperadar_model_config; prev hyperadar_model_config;
begin
  if p_actor is null then return jsonb_build_object('ok', false, 'error', 'actor_required'); end if;
  perform pg_advisory_xact_lock(hashtext('hyperadar_model_config'));
  select * into prev from hyperadar_model_config where active;
  if p_version = 0 then
    update hyperadar_model_config set active = false where active;
    perform hyperadar__audit(p_actor, 'model_config_rollback', 'model_config', '0', coalesce(prev.config, '{}'::jsonb), '{}'::jsonb);
    return jsonb_build_object('ok', true, 'version', 0, 'previous', prev.version);
  end if;
  select * into tgt from hyperadar_model_config where version = p_version;
  if tgt.version is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  update hyperadar_model_config set active = false where active;
  update hyperadar_model_config set active = true, activated_at = now() where version = p_version;
  perform hyperadar__audit(p_actor, 'model_config_rollback', 'model_config', p_version::text, coalesce(prev.config, '{}'::jsonb), tgt.config);
  return jsonb_build_object('ok', true, 'version', p_version, 'previous', prev.version);
end $$;

create or replace function hyperadar_model_config_active() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('version', version, 'config', config, 'activated_at', activated_at, 'note', note) from hyperadar_model_config where active),
                  jsonb_build_object('version', 0, 'config', '{}'::jsonb));
$$;
create or replace function hyperadar_model_config_history(p_limit integer default 30) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.version desc), '[]'::jsonb) from (
    select version, note, created_by, created_at, active, activated_at, based_on, config from hyperadar_model_config order by version desc limit greatest(1, least(p_limit, 200))) x;
$$;

-- Κόστος AI: + λειτουργία (fn)
create or replace function hyperadar_ai_cost_log(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into hyperadar_ai_costs(study_id, account_id, user_id, plan_id, provider, op, category, kind, model, tok_in, tok_cached, tok_out, web, images,
    usd, usd_web, usd_images, basis, request_ok, price_ref, ms, fn)
  select nullif(x->>'study_id','')::uuid, nullif(x->>'account_id','')::uuid, nullif(x->>'user_id','')::uuid, x->>'plan_id', coalesce(x->>'provider','openai'),
         coalesce(x->>'op','?'), coalesce(x->>'category','other'), x->>'kind', x->>'model',
         coalesce((x->>'tok_in')::int,0), coalesce((x->>'tok_cached')::int,0), coalesce((x->>'tok_out')::int,0),
         coalesce((x->>'web')::int,0), coalesce((x->>'images')::int,0), coalesce((x->>'usd')::numeric,0),
         coalesce((x->>'usd_web')::numeric,0), coalesce((x->>'usd_images')::numeric,0), coalesce(x->>'basis','measured_usage'),
         coalesce((x->>'request_ok')::boolean, true), x->>'price_ref', (x->>'ms')::int, nullif(x->>'fn','')
  from jsonb_array_elements(p_rows) x;
  get diagnostics n = row_count;
  update hyperadar_studies s set cost_usd = (select sum(usd) from hyperadar_ai_costs c where c.study_id = s.id)
  where s.id in (select distinct nullif(x->>'study_id','')::uuid from jsonb_array_elements(p_rows) x where nullif(x->>'study_id','') is not null);
  return n;
end $$;

-- Κόστος & μοντέλα ανά λειτουργία (admin)
create or replace view hyperadar_ai_cost_by_fn with (security_invoker = true) as
select date_trunc('day', created_at) as day, coalesce(fn, category) as fn, model, request_ok,
       count(*) as calls, sum(tok_in) as tok_in, sum(tok_out) as tok_out, round(sum(usd), 4) as usd, round(avg(ms)) as avg_ms
from hyperadar_ai_costs group by 1, 2, 3, 4;
revoke all on hyperadar_ai_cost_by_fn from public;

do $$ declare f text; begin
  foreach f in array array[
    'hyperadar_model_config_set(jsonb, uuid, text)', 'hyperadar_model_config_rollback(bigint, uuid)',
    'hyperadar_model_config_active()', 'hyperadar_model_config_history(integer)', 'hyperadar_ai_cost_log(jsonb)'
  ] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on hyperadar_model_config, hyperadar_ai_cost_by_fn from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on hyperadar_model_config, hyperadar_ai_cost_by_fn from authenticated'; end if;
end $$;
