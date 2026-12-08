-- Αναίρεση 012: επαναφορά της αρχικής hyperadar_job_claim (005) και αφαίρεση των νέων ευρετηρίων.
drop index if exists hyperadar_jobs_waiting;
drop index if exists hyperadar_jobs_running;
drop index if exists hyperadar_jobs_lease;
drop index if exists hyperadar_jobs_acct_day;
drop index if exists hyperadar_jobs_updated;

create or replace function hyperadar_job_claim(p_worker text, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare cfg jsonb := hyperadar__queue_cfg(); st hyperadar_queue_state; running integer; day_cost numeric; j hyperadar_jobs;
  gmax integer := coalesce((cfg->>'global_max_running')::int, 8);
  lease integer := coalesce((cfg->>'lease_seconds')::int, 120);
  dcap numeric := coalesce((cfg->>'daily_cost_cap_usd')::numeric, 40);
  acap numeric := coalesce((cfg->>'account_daily_cost_cap_usd')::numeric, 8);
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
  select coalesce(sum(cost_usd), 0) into day_cost from hyperadar_jobs where updated_at >= date_trunc('day', p_now);
  if day_cost >= dcap then
    perform hyperadar__job_event(id, 'cost_brake', jsonb_build_object('scope', 'platform', 'usd', day_cost)) from hyperadar_jobs
      where status in ('queued','retry_wait') and not exists (select 1 from hyperadar_job_events e where e.job_id = hyperadar_jobs.id and e.kind = 'cost_brake' and e.at >= date_trunc('day', p_now)) limit 50;
    return jsonb_build_object('job', null, 'reason', 'cost_brake');
  end if;
  -- δίκαιη σειρά: πρώτα λογαριασμοί με λιγότερες εκτελέσεις τώρα, μετά προτεραιότητα, μετά σειρά άφιξης
  select q.* into j from hyperadar_jobs q
  left join lateral (select count(*) n from hyperadar_jobs r where r.account_id = q.account_id and r.status = 'running') ar on true
  left join lateral (select coalesce(sum(c.cost_usd), 0) usd from hyperadar_jobs c where c.account_id = q.account_id and c.updated_at >= date_trunc('day', p_now)) ac on true
  where q.status in ('queued','retry_wait') and q.run_after <= p_now and not q.cancel_requested
    and ar.n < q.max_parallel and ac.usd < acap
  order by ar.n, q.priority desc, q.run_after, q.created_at
  limit 1 for update of q skip locked;
  if not found then return jsonb_build_object('job', null, 'reason', 'empty'); end if;
  update hyperadar_jobs set status = 'running', lease_token = gen_random_uuid(), lease_until = p_now + make_interval(secs => lease),
    worker = left(p_worker, 80), started_at = coalesce(started_at, p_now), updated_at = p_now
  where id = j.id returning * into j;
  update hyperadar_studies set status = 'running' where id = j.study_id and status = 'queued';
  perform hyperadar__job_event(j.id, 'claimed', jsonb_build_object('stage', j.stage, 'worker', left(p_worker, 80)));
  return jsonb_build_object('job', to_jsonb(j) - 'cost_ceiling_usd', 'parts', coalesce((select jsonb_object_agg(part, data) from hyperadar_job_parts where job_id = j.id), '{}'));
end $$;
