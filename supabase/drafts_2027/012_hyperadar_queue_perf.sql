-- HYPERADAR 2027 — 012: ταχύτερη διεκδίκηση έρευνας από την ουρά (εύρημα δοκιμής αντοχής Φάσης 8)
-- Πρόβλημα (μετρημένο): η hyperadar_job_claim υπολόγιζε «πόσες τρέχουν + κόστος ημέρας» για ΚΑΘΕ έρευνα σε αναμονή
-- πριν επιλέξει μία → ~400 ms ανά διεκδίκηση με ~9.000 σε αναμονή (38 ms με ~950). Η σειρά δικαιοσύνης ΔΕΝ αλλάζει:
-- (1) λογαριασμοί χωρίς εκτέλεση τώρα, (2) προτεραιότητα, (3) σειρά άφιξης — απλώς ελέγχονται μόνο όσες χρειάζεται.
-- Μόνο τοπικά/δοκιμές. Αναίρεση: 012_rollback.sql (επαναφέρει τη συνάρτηση της 005).

create index if not exists hyperadar_jobs_waiting on hyperadar_jobs(priority desc, run_after, created_at)
  where status in ('queued', 'retry_wait') and not cancel_requested;
create index if not exists hyperadar_jobs_running on hyperadar_jobs(account_id) where status = 'running';
create index if not exists hyperadar_jobs_lease on hyperadar_jobs(lease_until) where status = 'running';
create index if not exists hyperadar_jobs_acct_day on hyperadar_jobs(account_id, updated_at) include (cost_usd);
create index if not exists hyperadar_jobs_updated on hyperadar_jobs(updated_at) include (cost_usd);

create or replace function hyperadar_job_claim(p_worker text, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare cfg jsonb := hyperadar__queue_cfg(); st hyperadar_queue_state; running integer; day_cost numeric; j hyperadar_jobs;
  gmax integer := coalesce((cfg->>'global_max_running')::int, 8);
  lease integer := coalesce((cfg->>'lease_seconds')::int, 120);
  dcap numeric := coalesce((cfg->>'daily_cost_cap_usd')::numeric, 40);
  acap numeric := coalesce((cfg->>'account_daily_cost_cap_usd')::numeric, 8);
  day0 timestamptz := date_trunc('day', p_now);
begin
  perform pg_advisory_xact_lock(hashtext('hyperadar_job_claim'));
  perform hyperadar_jobs_recover(p_now);
  if coalesce((cfg->>'paused')::boolean, false) then return jsonb_build_object('job', null, 'reason', 'paused'); end if;
  select * into st from hyperadar_queue_state where id = 1;
  if st.ai_pause_until is not null and st.ai_pause_until > p_now then
    return jsonb_build_object('job', null, 'reason', 'ai_rate_limit', 'until', st.ai_pause_until);
  end if;
  select count(*) into running from hyperadar_jobs where status = 'running';
  if running >= gmax then return jsonb_build_object('job', null, 'reason', 'capacity'); end if;
  select coalesce(sum(cost_usd), 0) into day_cost from hyperadar_jobs where updated_at >= day0;
  if day_cost >= dcap then
    perform hyperadar__job_event(id, 'cost_brake', jsonb_build_object('scope', 'platform', 'usd', day_cost)) from hyperadar_jobs
      where status in ('queued','retry_wait') and not exists (select 1 from hyperadar_job_events e where e.job_id = hyperadar_jobs.id and e.kind = 'cost_brake' and e.at >= day0) limit 50;
    return jsonb_build_object('job', null, 'reason', 'cost_brake');
  end if;

  -- Βήμα 1: λογαριασμοί χωρίς καμία εκτέλεση τώρα — διάσχιση του ευρετηρίου με τη σειρά προτεραιότητας/άφιξης,
  -- σταματά στην πρώτη κατάλληλη (δεν υπολογίζονται όλες οι αναμονές).
  select q.* into j from hyperadar_jobs q
  where q.status in ('queued','retry_wait') and not q.cancel_requested and q.run_after <= p_now
    and not exists (select 1 from hyperadar_jobs r where r.account_id = q.account_id and r.status = 'running')
    and (select coalesce(sum(c.cost_usd), 0) from hyperadar_jobs c where c.account_id = q.account_id and c.updated_at >= day0) < acap
  order by q.priority desc, q.run_after, q.created_at
  limit 1 for update of q skip locked;

  -- Βήμα 2: λογαριασμοί που ήδη τρέχουν κάτι αλλά επιτρέπεται κι άλλη παράλληλη (λίγοι: ≤ global_max_running)
  if not found then
    select q.* into j from (select account_id, count(*) n from hyperadar_jobs where status = 'running' group by account_id) ra
    join hyperadar_jobs q on q.account_id = ra.account_id
    where q.status in ('queued','retry_wait') and not q.cancel_requested and q.run_after <= p_now and ra.n < q.max_parallel
      and (select coalesce(sum(c.cost_usd), 0) from hyperadar_jobs c where c.account_id = q.account_id and c.updated_at >= day0) < acap
    order by ra.n, q.priority desc, q.run_after, q.created_at
    limit 1 for update of q skip locked;
  end if;
  if not found then return jsonb_build_object('job', null, 'reason', 'empty'); end if;

  update hyperadar_jobs set status = 'running', lease_token = gen_random_uuid(), lease_until = p_now + make_interval(secs => lease),
    worker = left(p_worker, 80), started_at = coalesce(started_at, p_now), updated_at = p_now
  where id = j.id returning * into j;
  update hyperadar_studies set status = 'running' where id = j.study_id and status = 'queued';
  perform hyperadar__job_event(j.id, 'claimed', jsonb_build_object('stage', j.stage, 'worker', left(p_worker, 80)));
  return jsonb_build_object('job', to_jsonb(j) - 'cost_ceiling_usd', 'parts', coalesce((select jsonb_object_agg(part, data) from hyperadar_job_parts where job_id = j.id), '{}'));
end $$;
