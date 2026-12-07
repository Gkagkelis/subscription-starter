-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- HYPERADAR 2027 — Αυτόματες εργασίες (Supabase Cron / pg_cron)  ·  απαιτεί το 002
-- ΚΑΤΑΣΤΑΣΗ: ΔΟΚΙΜΑΣΜΕΝΟ ΜΟΝΟ ΣΕ ΑΠΟΜΟΝΩΜΕΝΗ ΤΟΠΙΚΗ POSTGRES. ΔΕΝ ΕΧΕΙ ΕΦΑΡΜΟΣΤΕΙ ΣΤΗ LIVE ΒΑΣΗ (θέλει έγκριση).
--
-- Τι τρέχει (όλα ΜΟΝΟ σε πίνακες hyperadar_* — κανένα άγγιγμα στο Noraya):
--   hyperadar_release_stale      κάθε 15′    αποδέσμευση «ξεχασμένων» δεσμεύσεων — ΠΟΤΕ έρευνας σε εξέλιξη (βλ. 002)
--   hyperadar_expire_lots        03:05 UTC   καταγραφή λήξεων (μόνο παρτίδες ΜΕ ημερομηνία — Early Access χωρίς λήξη δεν αγγίζονται)
--   hyperadar_queue_notifications  κάθε ώρα   ουρά ειδοποιήσεων: λήξη δικαιωμάτων 7 & 1 ημέρα πριν, διαγραφή ερευνών 30 ημέρες πριν
--   hyperadar_retention_sweep    03:35 UTC   ειδοποίηση/διαγραφή μετά τη διατήρηση (ποτέ πρόωρα: ≥7 ημέρες μετά την ειδοποίηση)
--   hyperadar_cron_cleanup       03:50 UTC   σβήνει παλιά logs ΜΟΝΟ των δικών μας εργασιών (7 ημέρες) + σταλμένες ειδοποιήσεις (90 ημέρες)
-- Όλες είναι idempotent (ίδιο αποτέλεσμα αν τρέξουν δύο φορές) και έχουν όριο γραμμών ανά τρέξιμο.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

-- Ουρά ειδοποιήσεων (τα email τα στέλνει ο server — Φάση 6· εδώ μόνο ποιος/πότε/γιατί, ΜΙΑ φορά)
create table if not exists hyperadar_notifications (
  id          bigserial primary key,
  account_id  uuid not null,
  kind        text not null check (kind in ('rights_expiry_7d','rights_expiry_1d','retention_30d')),
  ref         text not null,                       -- entitlement / study — μαζί με το kind: μοναδικό → ποτέ διπλή ειδοποίηση
  due_at      timestamptz not null,                -- πότε λήγει/διαγράφεται αυτό για το οποίο ειδοποιούμε
  payload     jsonb not null default '{}',
  status      text not null default 'pending' check (status in ('pending','sent','cancelled','failed')),
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  unique (kind, ref)
);
create index if not exists hyperadar_notifications_pending on hyperadar_notifications(status, created_at);
alter table hyperadar_notifications enable row level security;   -- καμία policy → μόνο service role

-- Προπληρωμένα: ειδοποίηση 7 και 1 ημέρα πριν λήξουν ΑΧΡΗΣΙΜΟΠΟΙΗΤΑ δικαιώματα (SPEC §9).
-- Ερευνες: ειδοποίηση 30 ημέρες πριν τη διαγραφή (από το retention_sweep).
create or replace function hyperadar_queue_notifications(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare n1 integer := 0; n2 integer := 0; n3 integer := 0;
begin
  -- ένα «κουτί» ανά προπληρωμένο δικαίωμα (όχι ανά παρτίδα): πόσα μένουν και πότε λήγουν
  with left_rights as (
    select l.account_id, l.entitlement_id, min(l.expires_at) as exp,
           jsonb_object_agg(l.bucket, b.rem) as rights
    from hyperadar_lots l
    join lateral (select coalesce(sum(delta), 0)::int as rem from hyperadar_ledger g where g.lot_id = l.id) b on true
    where l.bucket like 'grant_%' and l.expires_at is not null and l.expires_at > p_now and b.rem > 0 and l.entitlement_id is not null
    group by l.account_id, l.entitlement_id
  ), ins7 as (
    insert into hyperadar_notifications(account_id, kind, ref, due_at, payload)
    select account_id, 'rights_expiry_7d', entitlement_id::text, exp, jsonb_build_object('rights', rights)
    from left_rights where exp <= p_now + interval '7 days' and exp > p_now + interval '1 day'
    on conflict (kind, ref) do nothing returning 1
  )
  select count(*) into n1 from ins7;
  with left_rights as (
    select l.account_id, l.entitlement_id, min(l.expires_at) as exp,
           jsonb_object_agg(l.bucket, b.rem) as rights
    from hyperadar_lots l
    join lateral (select coalesce(sum(delta), 0)::int as rem from hyperadar_ledger g where g.lot_id = l.id) b on true
    where l.bucket like 'grant_%' and l.expires_at is not null and l.expires_at > p_now and b.rem > 0 and l.entitlement_id is not null
    group by l.account_id, l.entitlement_id
  ), ins1 as (
    insert into hyperadar_notifications(account_id, kind, ref, due_at, payload)
    select account_id, 'rights_expiry_1d', entitlement_id::text, exp, jsonb_build_object('rights', rights)
    from left_rights where exp <= p_now + interval '1 day'
    on conflict (kind, ref) do nothing returning 1
  )
  select count(*) into n2 from ins1;
  -- έρευνες που ειδοποιήθηκαν από το retention_sweep → ουρά email (μία φορά)
  with ins3 as (
    insert into hyperadar_notifications(account_id, kind, ref, due_at, payload)
    select s.account_id, 'retention_30d', s.id::text, s.retention_until, jsonb_build_object('title', left(s.title, 140), 'created_by', s.created_by)
    from hyperadar_studies s
    where s.delete_notice_sent_at is not null and s.deleted_at is null and s.retention_until > p_now
    on conflict (kind, ref) do nothing returning 1
  )
  select count(*) into n3 from ins3;
  -- αν κάτι άλλαξε στο μεταξύ (π.χ. τα δικαιώματα χρησιμοποιήθηκαν) → η ειδοποίηση ακυρώνεται, δεν στέλνεται άδικα
  update hyperadar_notifications n set status = 'cancelled'
  where n.status = 'pending' and n.kind like 'rights_expiry_%'
    and not exists (select 1 from hyperadar_lots l join lateral (select coalesce(sum(delta),0) rem from hyperadar_ledger g where g.lot_id = l.id) b on true
                    where l.entitlement_id::text = n.ref and l.bucket like 'grant_%' and b.rem > 0 and l.expires_at > p_now);
  return n1 + n2 + n3;
end $$;

-- Καθάρισμα: logs ΜΟΝΟ των εργασιών hyperadar_* (όχι άλλων) + σταλμένες/ακυρωμένες ειδοποιήσεις > 90 ημερών
create or replace function hyperadar_cron_cleanup(p_now timestamptz default now(), p_keep_logs interval default interval '7 days')
returns jsonb language plpgsql security definer set search_path = public as $$
declare logs integer := 0; notes integer := 0;
begin
  if to_regclass('cron.job_run_details') is not null then
    execute 'delete from cron.job_run_details d using cron.job j where d.jobid = j.jobid and j.jobname like ''hyperadar\_%'' and d.end_time < $1'
      using p_now - p_keep_logs;
    get diagnostics logs = row_count;
  end if;
  delete from hyperadar_notifications where status in ('sent','cancelled') and coalesce(sent_at, created_at) < p_now - interval '90 days';
  get diagnostics notes = row_count;
  return jsonb_build_object('logs_deleted', logs, 'notifications_deleted', notes);
end $$;

do $$
declare f text;
begin
  foreach f in array array['hyperadar_queue_notifications(timestamptz)', 'hyperadar_cron_cleanup(timestamptz,interval)'] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
end $$;

-- ─────────────── Χρονοπρογραμματισμός (μόνο αν υπάρχει pg_cron — στη Supabase: Integrations → Cron) ───────────────
-- cron.schedule με ίδιο όνομα ΕΝΗΜΕΡΩΝΕΙ την εργασία (δεν φτιάχνει δεύτερη) → η migration ξανατρέχει χωρίς διπλά.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('hyperadar_release_stale',       '*/15 * * * *', 'select public.hyperadar_release_stale()');
    perform cron.schedule('hyperadar_expire_lots',         '5 3 * * *',    'select public.hyperadar_expire_lots()');
    perform cron.schedule('hyperadar_queue_notifications', '23 * * * *',   'select public.hyperadar_queue_notifications()');
    perform cron.schedule('hyperadar_retention_sweep',     '35 3 * * *',   'select public.hyperadar_retention_sweep()');
    perform cron.schedule('hyperadar_cron_cleanup',        '50 3 * * *',   'select public.hyperadar_cron_cleanup()');
  else
    raise notice 'pg_cron δεν υπάρχει σε αυτή τη βάση — οι συναρτήσεις δημιουργήθηκαν, ο χρονοπρογραμματισμός παραλείφθηκε';
  end if;
end $$;
