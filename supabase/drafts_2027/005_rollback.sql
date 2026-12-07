-- HYPERADAR 2027 — ROLLBACK της 005 (Research Job Queue). Σβήνει ΜΟΝΟ ό,τι πρόσθεσε η 005.
-- Οι έρευνες που ήταν «στην ουρά» ή «ακυρωμένες» γίνονται «failed» (το παλιό σχήμα δεν ξέρει αυτές τις καταστάσεις)
-- και όποια δέσμευση έμενε ανοιχτή γι' αυτές ΑΠΟΔΕΣΜΕΥΕΤΑΙ (καμία χρέωση).
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    execute $c$select cron.unschedule(jobid) from cron.job where jobname = 'hyperadar_queue_kick'$c$;
  end if;
end $$;
do $$ declare r record; begin
  if to_regclass('public.hyperadar_jobs') is not null then
    for r in execute 'select hold_id from hyperadar_jobs where status in (''queued'',''running'',''retry_wait'') and hold_id is not null' loop
      perform hyperadar_release(r.hold_id, 'queue_rollback', now());
    end loop;
  end if;
end $$;
update hyperadar_studies set status = 'failed', qc = coalesce(qc, '{}') || jsonb_build_object('fail_reason', 'queue_rollback') where status in ('queued','cancelled');
alter table hyperadar_studies drop constraint if exists hyperadar_studies_status_check;
alter table hyperadar_studies add constraint hyperadar_studies_status_check check (status in ('draft','running','completed','failed'));
do $$ begin
  if to_regclass('public.hyperadar_notifications') is not null then
    delete from hyperadar_notifications where kind in ('study_ready','study_failed');
    alter table hyperadar_notifications drop constraint if exists hyperadar_notifications_kind_check;
    alter table hyperadar_notifications add constraint hyperadar_notifications_kind_check check (kind in ('rights_expiry_7d','rights_expiry_1d','retention_30d'));
  end if;
end $$;
drop function if exists hyperadar_queue_kick();
drop function if exists hyperadar_queue_ready(timestamptz);
drop function if exists hyperadar_queue_ai_pause(integer, text, timestamptz);
drop function if exists hyperadar_jobs_active(uuid[], timestamptz);
drop function if exists hyperadar_job_status(uuid, timestamptz);
drop function if exists hyperadar_job_cancel(uuid, timestamptz);
drop function if exists hyperadar__job_finish_cancel(uuid, timestamptz);
drop function if exists hyperadar_job_complete(uuid, uuid, jsonb, timestamptz, numeric, timestamptz);
drop function if exists hyperadar_job_retry(uuid, uuid, text, boolean, integer, numeric, timestamptz);
drop function if exists hyperadar__job_fail(uuid, text, timestamptz);
drop function if exists hyperadar_job_heartbeat(uuid, uuid, timestamptz);
drop function if exists hyperadar_job_yield(uuid, uuid, timestamptz);
drop function if exists hyperadar_job_advance(uuid, uuid, text, jsonb, text, integer, integer, numeric, timestamptz);
drop function if exists hyperadar_job_claim(text, timestamptz);
drop function if exists hyperadar_jobs_recover(timestamptz);
drop function if exists hyperadar_job_enqueue(jsonb, timestamptz);
drop function if exists hyperadar__job_event(uuid, text, jsonb);
drop function if exists hyperadar__queue_cfg();
drop table if exists hyperadar_study_microdata;
drop table if exists hyperadar_job_events;
drop table if exists hyperadar_job_parts;
drop table if exists hyperadar_jobs;
drop table if exists hyperadar_queue_state;
delete from hyperadar_settings where key in ('queue', 'queue_worker');
-- επαναφορά της αρχικής εκδοχής του 002
create or replace function hyperadar_release_stale(p_run_after interval default interval '4 hours', p_other_after interval default interval '30 minutes', p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in
    select h.id from hyperadar_holds h
    left join lateral (select s.status from hyperadar_studies s where s.hold_id = h.id or s.id = h.study_id limit 1) s on true
    where h.status = 'held'
      and coalesce(s.status, '') <> 'completed'
      and h.created_at < p_now - case when s.status is not null or h.study_id is not null or h.purpose in ('run','ab') then p_run_after else p_other_after end
    order by h.created_at limit 500
  loop
    perform hyperadar_release(r.id, 'stale_auto_release', p_now); n := n + 1;
    update hyperadar_studies set status = 'failed', qc = coalesce(qc, '{}') || jsonb_build_object('fail_reason', 'stale_auto_release')
    where hold_id = r.id and status = 'running';
  end loop;
  return n;
end $$;
revoke all on function hyperadar_release_stale(interval,interval,timestamptz) from public;
