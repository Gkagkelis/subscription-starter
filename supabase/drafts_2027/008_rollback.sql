-- HYPERADAR 2027 — ROLLBACK της 008 (Model Management). Σβήνει ΜΟΝΟ ό,τι πρόσθεσε η 008· επαναφέρει την ai_cost_log της 002.
drop view if exists hyperadar_ai_cost_by_fn;
drop function if exists hyperadar_model_config_history(integer);
drop function if exists hyperadar_model_config_active();
drop function if exists hyperadar_model_config_rollback(bigint, uuid);
drop function if exists hyperadar_model_config_set(jsonb, uuid, text);
drop table if exists hyperadar_model_config;
drop index if exists hyperadar_ai_costs_fn;
alter table hyperadar_ai_costs drop column if exists fn;
create or replace function hyperadar_ai_cost_log(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into hyperadar_ai_costs(study_id, account_id, user_id, plan_id, provider, op, category, kind, model, tok_in, tok_cached, tok_out, web, images,
    usd, usd_web, usd_images, basis, request_ok, price_ref, ms)
  select nullif(x->>'study_id','')::uuid, nullif(x->>'account_id','')::uuid, nullif(x->>'user_id','')::uuid, x->>'plan_id', coalesce(x->>'provider','openai'),
         coalesce(x->>'op','?'), coalesce(x->>'category','other'), x->>'kind', x->>'model',
         coalesce((x->>'tok_in')::int,0), coalesce((x->>'tok_cached')::int,0), coalesce((x->>'tok_out')::int,0),
         coalesce((x->>'web')::int,0), coalesce((x->>'images')::int,0), coalesce((x->>'usd')::numeric,0),
         coalesce((x->>'usd_web')::numeric,0), coalesce((x->>'usd_images')::numeric,0), coalesce(x->>'basis','measured_usage'),
         coalesce((x->>'request_ok')::boolean, true), x->>'price_ref', (x->>'ms')::int
  from jsonb_array_elements(p_rows) x;
  get diagnostics n = row_count;
  update hyperadar_studies s set cost_usd = (select sum(usd) from hyperadar_ai_costs c where c.study_id = s.id)
  where s.id in (select distinct nullif(x->>'study_id','')::uuid from jsonb_array_elements(p_rows) x where nullif(x->>'study_id','') is not null);
  return n;
end $$;
