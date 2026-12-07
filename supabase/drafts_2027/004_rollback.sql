-- HYPERADAR 2027 — αναίρεση του 004 (Intelligence). Δεν αγγίζει 002/003 ούτε δεδομένα ερευνών/χρεώσεων.
-- ΠΡΟΣΟΧΗ: σβήνει αποθηκευμένες αναλύσεις/μηνύματα Advisor → μόνο πριν από εμπορική χρήση ή μετά από αντίγραφο.
do $$ declare n integer; begin
  if to_regclass('cron.job') is not null then
    execute 'select count(*) from cron.job where jobname = $1' into n using 'hyperadar_analyses_stale';
    if n > 0 then execute 'select cron.unschedule($1)' using 'hyperadar_analyses_stale'; end if;
  end if;
end $$;
drop function if exists hyperadar_analyses_fail_stale(interval, timestamptz);
drop function if exists hyperadar_analysis_fail(uuid, text, jsonb, timestamptz);
drop function if exists hyperadar_analysis_complete(uuid, jsonb, jsonb, timestamptz);
drop function if exists hyperadar_analysis_start(uuid, uuid, text, uuid[], text, text, jsonb, timestamptz);
drop function if exists hyperadar_advisor_reply(uuid, text, jsonb, jsonb, uuid, boolean, text, timestamptz);
drop function if exists hyperadar_advisor_replay(text);
drop function if exists hyperadar_advisor_history(uuid, integer);
drop function if exists hyperadar_intel_reset(text, uuid);
drop function if exists hyperadar_intel_unclaim(text, uuid, text, jsonb);
drop function if exists hyperadar_intel_store(text, uuid, jsonb, jsonb, timestamptz);
drop function if exists hyperadar_intel_claim(text, uuid, timestamptz, uuid, interval);
drop function if exists hyperadar_intel_get(text, uuid);
drop function if exists hyperadar_advisor_thread(uuid, uuid);
drop function if exists hyperadar_study_for_intel(uuid, uuid);
drop table if exists hyperadar_analyses;
drop table if exists hyperadar_intel_jobs;
drop index if exists hyperadar_messages_thread;
drop index if exists hyperadar_messages_idem;
drop index if exists hyperadar_threads_one_advisor;
alter table hyperadar_messages drop column if exists idem_key;
alter table hyperadar_messages drop column if exists qc;
alter table hyperadar_messages drop column if exists payload;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant select on hyperadar_messages to authenticated';   -- όπως ήταν στην 002 (το RLS παραμένει)
  end if;
end $$;
