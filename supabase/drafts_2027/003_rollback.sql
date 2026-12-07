-- HYPERADAR 2027 — αναίρεση του 003: σταματούν ΜΟΝΟ οι εργασίες hyperadar_* (το pg_cron μένει, άλλες εργασίες δεν αγγίζονται)
do $$ declare j text; begin
  if to_regclass('cron.job') is not null then
    foreach j in array array['hyperadar_release_stale','hyperadar_expire_lots','hyperadar_queue_notifications','hyperadar_retention_sweep','hyperadar_cron_cleanup'] loop
      if exists (select 1 from cron.job where jobname = j) then perform cron.unschedule(j); end if;
    end loop;
  end if;
end $$;
drop function if exists hyperadar_cron_cleanup(timestamptz, interval);
drop function if exists hyperadar_queue_notifications(timestamptz);
drop table if exists hyperadar_notifications;
