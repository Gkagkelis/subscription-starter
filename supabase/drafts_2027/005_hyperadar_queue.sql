-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- HYPERADAR 2027 — Φάση 4 · Research Job Queue (ουρά ερευνών με εκτέλεση στο παρασκήνιο)  ·  απαιτεί 002 (+003/004 προαιρετικά)
-- ΚΑΤΑΣΤΑΣΗ: ΔΟΚΙΜΑΣΜΕΝΟ ΜΟΝΟ ΣΕ ΑΠΟΜΟΝΩΜΕΝΗ ΤΟΠΙΚΗ POSTGRES. ΔΕΝ ΕΧΕΙ ΕΦΑΡΜΟΣΤΕΙ ΣΤΗ LIVE ΒΑΣΗ (θέλει έγκριση).
--
-- Τι λύνει: η έρευνα ΔΕΝ εξαρτάται πια από τον browser. Ο πελάτης πατά «Εκτέλεση» → η έρευνα μπαίνει στην ουρά
-- → «εργάτες» στον server την τρέχουν βήμα-βήμα (κάθε βήμα αποθηκεύεται) → ολοκλήρωση + αποθήκευση στο Studio + χρέωση
-- στην ΙΔΙΑ συναλλαγή. Κλειστός browser, διακοπή δικτύου ή «πέσιμο» ενός server ΔΕΝ χάνουν έρευνα ούτε χρεώνουν.
--
-- Εγγυήσεις (με τεστ στο scripts/pg/test-phase4.ts):
--   • καμία διπλή εκτέλεση: διεκδίκηση με κλείδωμα + «μάρκα» εργάτη (lease token) — παλιός εργάτης δεν μπορεί να γράψει
--   • καμία διπλή χρέωση: ίδιο κλειδί αιτήματος → ίδια έρευνα· χρέωση μόνο στο hyperadar_study_complete (μία φορά)
--   • ανάκαμψη: εργάτης που «χάθηκε» → η έρευνα ξαναπαίρνεται από το τελευταίο αποθηκευμένο βήμα
--   • όρια ταυτόχρονων εκτελέσεων: συνολικό + ανά λογαριασμό/εταιρικό χώρο, δίκαιη σειρά (λιγότερες εκτελέσεις πρώτα)
--   • όρια API: σε 429 ο server «παγώνει» τις νέες εκκινήσεις για λίγο (όχι σφάλμα στον πελάτη)
--   • φρένο κόστους: ημερήσιο όριο πλατφόρμας/λογαριασμού (οι νέες έρευνες περιμένουν) + ανώτατο κόστος ανά έρευνα
--   • ακύρωση: πριν την ολοκλήρωση = αποδέσμευση (καμία χρέωση)
-- Όλα τα hyperadar_* — κανένα άγγιγμα στο Noraya.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

-- Η έρευνα μπορεί πια να «περιμένει» στην ουρά ή να ακυρωθεί
alter table hyperadar_studies drop constraint if exists hyperadar_studies_status_check;
alter table hyperadar_studies add constraint hyperadar_studies_status_check
  check (status in ('draft','queued','running','completed','failed','cancelled'));

create table if not exists hyperadar_jobs (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null,                 -- ποιος πληρώνει (χρήστης ή εταιρικός χώρος)
  user_id          uuid not null,                 -- ποιος την ξεκίνησε
  study_id         uuid not null unique references hyperadar_studies(id) on delete cascade,
  hold_id          uuid references hyperadar_holds(id),
  kind             text not null check (kind in ('run','deep')),
  research_type    text,
  plan_id          text,
  idem_key         text not null unique,          -- ίδιο κλειδί = ίδια έρευνα (διπλό κλικ / επανάληψη δικτύου)
  status           text not null default 'queued' check (status in ('queued','running','retry_wait','completed','failed','cancelled')),
  stage            text not null default 'start',
  stage_no         integer not null default 0,
  stage_total      integer not null default 1,
  input            jsonb not null,                -- στιγμιότυπο αιτήματος (ερωτήσεις, κοινό, δικαιώματα τη στιγμή της αγοράς)
  priority         integer not null default 0,
  max_parallel     integer not null default 1 check (max_parallel between 1 and 20),  -- ανά λογαριασμό (από το πακέτο)
  attempts         integer not null default 0,    -- αποτυχίες στο ΤΡΕΧΟΝ βήμα
  total_attempts   integer not null default 0,
  max_attempts     integer not null default 4,
  run_after        timestamptz not null default now(),
  lease_token      uuid,
  lease_until      timestamptz,
  worker           text,
  cancel_requested boolean not null default false,
  cost_usd         numeric(10,5) not null default 0,   -- μετρημένο κόστος AI της έρευνας (εσωτερικό)
  cost_ceiling_usd numeric(10,5) not null default 3,   -- ανώτατο: πάνω από αυτό σταματά (προστασία από βρόχους)
  last_error       text,
  created_at       timestamptz not null default now(),
  started_at       timestamptz,
  finished_at      timestamptz,
  updated_at       timestamptz not null default now()
);
create index if not exists hyperadar_jobs_ready on hyperadar_jobs(status, run_after, priority desc, created_at);
create index if not exists hyperadar_jobs_account on hyperadar_jobs(account_id, status);
create index if not exists hyperadar_jobs_day on hyperadar_jobs(created_at);

-- Αποτέλεσμα κάθε ολοκληρωμένου βήματος (διακοπή → συνέχεια από εδώ, όχι από την αρχή). Σβήνεται μετά την ολοκλήρωση.
create table if not exists hyperadar_job_parts (
  job_id     uuid not null references hyperadar_jobs(id) on delete cascade,
  part       text not null,
  data       jsonb not null,
  created_at timestamptz not null default now(),
  primary key (job_id, part)
);
-- Ιστορικό καταστάσεων (για admin/υποστήριξη — χωρίς περιεχόμενο πελάτη)
create table if not exists hyperadar_job_events (
  id      bigserial primary key,
  job_id  uuid not null references hyperadar_jobs(id) on delete cascade,
  at      timestamptz not null default now(),
  kind    text not null,
  detail  jsonb not null default '{}'
);
create index if not exists hyperadar_job_events_job on hyperadar_job_events(job_id, id);
-- Τελικά δεδομένα ανά προφίλ ΤΗΣ ΕΚΤΕΛΕΣΗΣ — ΜΙΑ πηγή αλήθειας για σύνολα, διασταυρώσεις, PDF/CSV/SPSS, Intelligence (D-035 Γ)
create table if not exists hyperadar_study_microdata (
  study_id   uuid primary key references hyperadar_studies(id) on delete cascade,
  data       jsonb not null,
  n          integer not null,
  cols       integer not null,
  weighting  text not null default 'none',        -- κάθε στάθμιση δηλώνεται ρητά (σήμερα: καμία)
  created_at timestamptz not null default now()
);
-- Κατάσταση ουράς (μία γραμμή): παύση λόγω ορίων API, φρένο κόστους
create table if not exists hyperadar_queue_state (
  id             integer primary key default 1 check (id = 1),
  ai_pause_until timestamptz,
  pause_reason   text,
  updated_at     timestamptz not null default now()
);
insert into hyperadar_queue_state(id) values (1) on conflict do nothing;
-- Ρυθμίσεις (αλλάζουν από το admin χωρίς νέο κώδικα)
insert into hyperadar_settings(key, value) values ('queue', jsonb_build_object(
  'paused', false,                     -- έκτακτη παύση όλων των ΝΕΩΝ εκκινήσεων (οι σε εξέλιξη ολοκληρώνονται)
  'global_max_running', 8,             -- ταυτόχρονες εκτελέσεις σε όλη την πλατφόρμα
  'lease_seconds', 120,                -- πόσο «κρατά» ένας εργάτης μια έρευνα χωρίς να δώσει σημείο ζωής
  'daily_cost_cap_usd', 40,            -- φρένο κόστους πλατφόρμας / ημέρα (UTC)
  'account_daily_cost_cap_usd', 8      -- φρένο κόστους ανά λογαριασμό / ημέρα
)) on conflict (key) do nothing;

alter table hyperadar_jobs enable row level security;
alter table hyperadar_job_parts enable row level security;
alter table hyperadar_job_events enable row level security;
alter table hyperadar_study_microdata enable row level security;
alter table hyperadar_queue_state enable row level security;
-- Ο πελάτης βλέπει την πρόοδο των ΔΙΚΩΝ του ερευνών (όχι κόστος, όχι σφάλματα, όχι εσωτερικά πεδία)
drop policy if exists "jobs readable" on hyperadar_jobs;
create policy "jobs readable" on hyperadar_jobs for select to authenticated using (hyperadar_can_read(account_id));
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on hyperadar_jobs, hyperadar_job_parts, hyperadar_job_events, hyperadar_study_microdata, hyperadar_queue_state from authenticated';
    execute 'grant select (id, account_id, user_id, study_id, kind, research_type, status, stage, stage_no, stage_total, cancel_requested, created_at, started_at, finished_at, updated_at) on hyperadar_jobs to authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on hyperadar_jobs, hyperadar_job_parts, hyperadar_job_events, hyperadar_study_microdata, hyperadar_queue_state from anon';
  end if;
end $$;

-- ───────────── βοηθητικά ─────────────
create or replace function hyperadar__queue_cfg() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select value from hyperadar_settings where key = 'queue'), '{}'::jsonb)
$$;
create or replace function hyperadar__job_event(p_job uuid, p_kind text, p_detail jsonb default '{}') returns void
language sql security definer set search_path = public as $$
  insert into hyperadar_job_events(job_id, kind, detail) values (p_job, p_kind, coalesce(p_detail, '{}'))
$$;

-- ───────────── 1. Εισαγωγή στην ουρά (έρευνα + εργασία ΣΤΗΝ ΙΔΙΑ συναλλαγή) ─────────────
-- Η δέσμευση (hold) έχει ήδη γίνει με το ΙΔΙΟ κλειδί → διπλό αίτημα = ίδια δέσμευση, ίδια έρευνα, ίδια εργασία.
create or replace function hyperadar_job_enqueue(p jsonb, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare j hyperadar_jobs; s uuid; v uuid; k text := p->>'idem_key';
begin
  if k is null or length(k) < 8 then raise exception 'idem_key required'; end if;
  perform pg_advisory_xact_lock(hashtext('hyperadar_job:' || k));
  select * into j from hyperadar_jobs where idem_key = k;
  if found then return jsonb_build_object('job', j.id, 'study', j.study_id, 'status', j.status, 'replay', true); end if;
  insert into hyperadar_studies(account_id, created_by, project_id, folder_id, title, status, research_type, plan_id, plan_version,
    engine_version, brief, goal, sample, questionnaire, hold_id)
  values ((p->>'account_id')::uuid, (p->>'user_id')::uuid, nullif(p->>'project_id','')::uuid, nullif(p->>'folder_id','')::uuid,
    coalesce(nullif(left(p->>'title', 140),''), 'Έρευνα χωρίς τίτλο'), 'queued', p->>'research_type', p->>'plan_id', p->>'plan_version',
    p->>'engine_version', p->>'brief', p->>'goal', p->'sample', p->'questionnaire', nullif(p->>'hold_id','')::uuid)
  returning id into s;
  update hyperadar_holds set study_id = s where id = nullif(p->>'hold_id','')::uuid and study_id is null;
  insert into hyperadar_jobs(account_id, user_id, study_id, hold_id, kind, research_type, plan_id, idem_key, input, stage, stage_total,
    priority, max_parallel, cost_ceiling_usd, run_after, created_at, updated_at)
  values ((p->>'account_id')::uuid, (p->>'user_id')::uuid, s, nullif(p->>'hold_id','')::uuid, p->>'kind', p->>'research_type', p->>'plan_id', k,
    coalesce(p->'input', '{}'), coalesce(p->>'stage', 'start'), greatest(1, coalesce((p->>'stage_total')::int, 1)),
    coalesce((p->>'priority')::int, 0), least(20, greatest(1, coalesce((p->>'max_parallel')::int, 1))),
    coalesce((p->>'cost_ceiling_usd')::numeric, 3), p_now, p_now, p_now)
  returning id into v;
  perform hyperadar__job_event(v, 'enqueued', jsonb_build_object('kind', p->>'kind', 'type', p->>'research_type'));
  return jsonb_build_object('job', v, 'study', s, 'status', 'queued', 'replay', false);
end $$;

-- ───────────── 2. Ανάκαμψη: εργάτες που «χάθηκαν» (έληξε το lease χωρίς σημείο ζωής) ─────────────
create or replace function hyperadar_jobs_recover(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare r hyperadar_jobs; n integer := 0;
begin
  for r in select * from hyperadar_jobs where status = 'running' and lease_until < p_now order by lease_until limit 200 for update skip locked loop
    if r.cancel_requested then
      perform hyperadar__job_finish_cancel(r.id, p_now);
    elsif r.attempts + 1 >= r.max_attempts then
      perform hyperadar__job_fail(r.id, 'worker_lost', p_now);
    else
      update hyperadar_jobs set status = 'retry_wait', attempts = attempts + 1, total_attempts = total_attempts + 1,
        lease_token = null, lease_until = null, worker = null, run_after = p_now, last_error = 'worker_lost', updated_at = p_now
      where id = r.id;
      perform hyperadar__job_event(r.id, 'recovered', jsonb_build_object('stage', r.stage, 'attempt', r.attempts + 1));
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ───────────── 3. Διεκδίκηση της επόμενης έρευνας (ένας εργάτης τη φορά — καμία διπλή εκτέλεση) ─────────────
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

-- ───────────── 4. Βήμα ολοκληρώθηκε: αποθήκευση + επόμενο βήμα (μόνο ο εργάτης με τη σωστή «μάρκα») ─────────────
create or replace function hyperadar_job_advance(p_job uuid, p_token uuid, p_part text, p_data jsonb, p_next text, p_stage_no integer,
  p_stage_total integer, p_cost numeric default 0, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare j hyperadar_jobs; cfg jsonb := hyperadar__queue_cfg(); lease integer;
begin
  lease := coalesce((cfg->>'lease_seconds')::int, 120);
  select * into j from hyperadar_jobs where id = p_job for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if j.status <> 'running' or j.lease_token is distinct from p_token then return jsonb_build_object('ok', false, 'error', 'lease_lost'); end if;
  if p_part is not null then
    insert into hyperadar_job_parts(job_id, part, data) values (p_job, p_part, coalesce(p_data, 'null'::jsonb))
    on conflict (job_id, part) do update set data = excluded.data, created_at = now();
  end if;
  update hyperadar_jobs set stage = coalesce(p_next, stage), stage_no = coalesce(p_stage_no, stage_no), stage_total = coalesce(p_stage_total, stage_total),
    attempts = 0, cost_usd = cost_usd + greatest(0, coalesce(p_cost, 0)), lease_until = p_now + make_interval(secs => lease), updated_at = p_now
  where id = p_job returning * into j;
  perform hyperadar__job_event(p_job, 'step', jsonb_build_object('done', p_part, 'next', p_next, 'usd', round(coalesce(p_cost, 0), 5)));
  if j.cancel_requested then perform hyperadar__job_finish_cancel(p_job, p_now); return jsonb_build_object('ok', false, 'error', 'cancelled'); end if;
  if j.cost_usd > j.cost_ceiling_usd then
    perform hyperadar__job_fail(p_job, 'cost_ceiling', p_now);
    return jsonb_build_object('ok', false, 'error', 'cost_ceiling');
  end if;
  return jsonb_build_object('ok', true, 'stage', j.stage, 'cost_usd', j.cost_usd);
end $$;

-- Ο εργάτης αφήνει την έρευνα (τέλος χρόνου της κλήσης) → η επόμενη κλήση συνεχίζει από το αποθηκευμένο βήμα
create or replace function hyperadar_job_yield(p_job uuid, p_token uuid, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare j hyperadar_jobs;
begin
  update hyperadar_jobs set status = 'queued', lease_token = null, lease_until = null, worker = null, run_after = p_now, updated_at = p_now
  where id = p_job and status = 'running' and lease_token = p_token returning * into j;
  if not found then return jsonb_build_object('ok', false, 'error', 'lease_lost'); end if;
  if j.cancel_requested then perform hyperadar__job_finish_cancel(p_job, p_now); return jsonb_build_object('ok', false, 'error', 'cancelled'); end if;
  return jsonb_build_object('ok', true);
end $$;
create or replace function hyperadar_job_heartbeat(p_job uuid, p_token uuid, p_now timestamptz default now())
returns boolean language sql security definer set search_path = public as $$
  update hyperadar_jobs set lease_until = p_now + make_interval(secs => coalesce((hyperadar__queue_cfg()->>'lease_seconds')::int, 120)), updated_at = p_now
  where id = p_job and status = 'running' and lease_token = p_token returning true
$$;

-- ───────────── 5. Αποτυχία βήματος: προσωρινή → νέα προσπάθεια με αναμονή · μόνιμη / πολλές → αποτυχία + αποδέσμευση ─────────────
create or replace function hyperadar__job_fail(p_job uuid, p_reason text, p_now timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare j hyperadar_jobs;
begin
  select * into j from hyperadar_jobs where id = p_job for update;
  if j.status in ('completed','failed','cancelled') then return; end if;
  update hyperadar_jobs set status = 'failed', lease_token = null, lease_until = null, last_error = left(p_reason, 300), finished_at = p_now, updated_at = p_now where id = p_job;
  perform hyperadar_study_fail(j.study_id, left(p_reason, 300), p_now);       -- η δέσμευση επιστρέφει (καμία χρέωση)
  delete from hyperadar_job_parts where job_id = p_job;
  perform hyperadar__job_event(p_job, 'failed', jsonb_build_object('reason', left(p_reason, 120), 'stage', j.stage));
  if to_regclass('public.hyperadar_notifications') is not null then
    execute 'insert into hyperadar_notifications(account_id, kind, ref, due_at, payload) values ($1, $2, $3, $4, $5) on conflict (kind, ref) do nothing'
      using j.account_id, 'study_failed', j.study_id::text, p_now, jsonb_build_object('user', j.user_id);
  end if;
end $$;
create or replace function hyperadar_job_retry(p_job uuid, p_token uuid, p_error text, p_transient boolean, p_delay_seconds integer,
  p_cost numeric default 0, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare j hyperadar_jobs;
begin
  select * into j from hyperadar_jobs where id = p_job for update;
  if not found or j.status <> 'running' or j.lease_token is distinct from p_token then return jsonb_build_object('ok', false, 'error', 'lease_lost'); end if;
  update hyperadar_jobs set cost_usd = cost_usd + greatest(0, coalesce(p_cost, 0)) where id = p_job returning * into j;
  if j.cancel_requested then perform hyperadar__job_finish_cancel(p_job, p_now); return jsonb_build_object('ok', true, 'status', 'cancelled'); end if;
  if not p_transient or j.attempts + 1 >= j.max_attempts or j.cost_usd > j.cost_ceiling_usd then
    perform hyperadar__job_fail(p_job, case when j.cost_usd > j.cost_ceiling_usd then 'cost_ceiling' else coalesce(p_error, 'error') end, p_now);
    return jsonb_build_object('ok', true, 'status', 'failed');
  end if;
  update hyperadar_jobs set status = 'retry_wait', attempts = attempts + 1, total_attempts = total_attempts + 1, lease_token = null, lease_until = null,
    worker = null, last_error = left(p_error, 300), run_after = p_now + make_interval(secs => greatest(1, least(3600, coalesce(p_delay_seconds, 30)))), updated_at = p_now
  where id = p_job;
  perform hyperadar__job_event(p_job, 'retry', jsonb_build_object('stage', j.stage, 'attempt', j.attempts + 1, 'error', left(p_error, 120), 'delay', p_delay_seconds));
  return jsonb_build_object('ok', true, 'status', 'retry_wait');
end $$;

-- ───────────── 6. Ολοκλήρωση: αποτελέσματα + δεδομένα ανά προφίλ + Studio + χρέωση — ΟΛΑ στην ίδια συναλλαγή ─────────────
create or replace function hyperadar_job_complete(p_job uuid, p_token uuid, p jsonb, p_retention_until timestamptz, p_cost numeric default 0, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare j hyperadar_jobs; res jsonb;
begin
  select * into j from hyperadar_jobs where id = p_job for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if j.status = 'completed' then return jsonb_build_object('ok', true, 'replay', true); end if;
  if j.status <> 'running' or j.lease_token is distinct from p_token then return jsonb_build_object('ok', false, 'error', 'lease_lost'); end if;
  if j.cancel_requested then perform hyperadar__job_finish_cancel(p_job, p_now); return jsonb_build_object('ok', false, 'error', 'cancelled'); end if;
  if p ? 'microdata' and jsonb_typeof(p->'microdata') = 'object' then
    insert into hyperadar_study_microdata(study_id, data, n, cols, weighting)
    values (j.study_id, p->'microdata', coalesce(jsonb_array_length(p->'microdata'->'export'->'rows'), 0), coalesce(jsonb_array_length(p->'microdata'->'export'->'cols'), 0), coalesce(p->>'weighting', 'none'))
    on conflict (study_id) do update set data = excluded.data, n = excluded.n, cols = excluded.cols, weighting = excluded.weighting;
  end if;
  res := hyperadar_study_complete(j.study_id, jsonb_build_object('results', p->'results', 'insights', null, 'qc', p->'qc'), p_retention_until, p_now);
  if not coalesce((res->>'ok')::boolean, false) then raise exception 'study_complete failed: %', res; end if;
  update hyperadar_jobs set status = 'completed', stage = 'done', stage_no = stage_total, lease_token = null, lease_until = null,
    cost_usd = cost_usd + greatest(0, coalesce(p_cost, 0)), finished_at = p_now, updated_at = p_now where id = p_job;
  update hyperadar_studies set cost_usd = (select cost_usd from hyperadar_jobs where id = p_job) where id = j.study_id;
  delete from hyperadar_job_parts where job_id = p_job;
  perform hyperadar__job_event(p_job, 'completed', jsonb_build_object('capture', res->'capture'));
  if to_regclass('public.hyperadar_notifications') is not null then
    execute 'insert into hyperadar_notifications(account_id, kind, ref, due_at, payload) values ($1, $2, $3, $4, $5) on conflict (kind, ref) do nothing'
      using j.account_id, 'study_ready', j.study_id::text, p_now, jsonb_build_object('user', j.user_id);
  end if;
  return jsonb_build_object('ok', true, 'replay', false, 'study', j.study_id, 'capture', res->'capture');
end $$;

-- ───────────── 7. Ακύρωση από τον πελάτη (πριν την ολοκλήρωση = καμία χρέωση) ─────────────
create or replace function hyperadar__job_finish_cancel(p_job uuid, p_now timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare j hyperadar_jobs;
begin
  select * into j from hyperadar_jobs where id = p_job for update;
  if j.status in ('completed','failed','cancelled') then return; end if;
  update hyperadar_jobs set status = 'cancelled', lease_token = null, lease_until = null, finished_at = p_now, updated_at = p_now where id = p_job;
  update hyperadar_studies set status = 'cancelled', qc = coalesce(qc, '{}') || jsonb_build_object('fail_reason', 'cancelled_by_user') where id = j.study_id and status <> 'completed';
  if j.hold_id is not null then perform hyperadar_release(j.hold_id, 'cancelled_by_user', p_now); end if;
  delete from hyperadar_job_parts where job_id = p_job;
  perform hyperadar__job_event(p_job, 'cancelled', jsonb_build_object('stage', j.stage));
end $$;
create or replace function hyperadar_job_cancel(p_job uuid, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare j hyperadar_jobs;
begin
  select * into j from hyperadar_jobs where id = p_job for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if j.status in ('completed','failed','cancelled') then return jsonb_build_object('ok', false, 'error', 'finished', 'status', j.status); end if;
  if j.status = 'running' then
    update hyperadar_jobs set cancel_requested = true, updated_at = p_now where id = p_job;   -- ο εργάτης σταματά στο τέλος του βήματος
    perform hyperadar__job_event(p_job, 'cancel_requested', '{}');
    return jsonb_build_object('ok', true, 'status', 'cancelling');
  end if;
  perform hyperadar__job_finish_cancel(p_job, p_now);
  return jsonb_build_object('ok', true, 'status', 'cancelled');
end $$;

-- ───────────── 8. Πρόοδος για τον πελάτη (πραγματικά βήματα + θέση στην ουρά) ─────────────
create or replace function hyperadar_job_status(p_job uuid, p_now timestamptz default now())
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('job', j.id, 'study', j.study_id, 'account', j.account_id, 'user', j.user_id, 'kind', j.kind, 'type', j.research_type,
    'status', j.status, 'stage', j.stage, 'stage_no', j.stage_no, 'stage_total', j.stage_total, 'cancel_requested', j.cancel_requested,
    'created_at', j.created_at, 'started_at', j.started_at, 'finished_at', j.finished_at,
    'position', case when j.status in ('queued','retry_wait') and j.started_at is null then
      (select count(*) from hyperadar_jobs o where o.status in ('queued','retry_wait') and o.started_at is null and o.created_at < j.created_at) + 1 end,
    'waiting', case when j.status in ('queued','retry_wait') then
      coalesce((select case when s.ai_pause_until > p_now then 'ai_rate_limit' end from hyperadar_queue_state s where s.id = 1),
               case when coalesce((hyperadar__queue_cfg()->>'paused')::boolean, false) then 'paused' end) end)
  from hyperadar_jobs j where j.id = p_job
$$;

-- Οι έρευνες σε εξέλιξη (και οι πρόσφατες) ενός ή περισσότερων λογαριασμών — για τη λίστα «σε εξέλιξη» του Studio
create or replace function hyperadar_jobs_active(p_accounts uuid[], p_since timestamptz default now() - interval '1 day')
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(hyperadar_job_status(j.id) order by j.created_at desc), '[]'::jsonb)
  from (select id, created_at from hyperadar_jobs where account_id = any(p_accounts)
        and (status in ('queued','running','retry_wait') or finished_at >= p_since) order by created_at desc limit 50) j
$$;

-- ───────────── 9. Όρια API: προσωρινή παύση νέων εκκινήσεων (π.χ. 429 από τον πάροχο AI) ─────────────
create or replace function hyperadar_queue_ai_pause(p_seconds integer, p_reason text, p_now timestamptz default now())
returns timestamptz language sql security definer set search_path = public as $$
  update hyperadar_queue_state set ai_pause_until = greatest(coalesce(ai_pause_until, p_now), p_now + make_interval(secs => least(600, greatest(1, p_seconds)))),
    pause_reason = left(p_reason, 200), updated_at = p_now where id = 1 returning ai_pause_until
$$;
-- Υπάρχει δουλειά που μπορεί να ξεκινήσει τώρα; (για αλυσιδωτή εκκίνηση εργατών χωρίς άσκοπες κλήσεις)
create or replace function hyperadar_queue_ready(p_now timestamptz default now())
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ready', (select count(*) from hyperadar_jobs where status in ('queued','retry_wait') and run_after <= p_now and not cancel_requested),
    'running', (select count(*) from hyperadar_jobs where status = 'running'),
    'max', coalesce((hyperadar__queue_cfg()->>'global_max_running')::int, 8),
    'next_at', (select min(run_after) from hyperadar_jobs where status in ('queued','retry_wait') and not cancel_requested))
$$;

-- ───────────── 10. Οι δεσμεύσεις ερευνών στην ουρά ΔΕΝ αποδεσμεύονται ως «ξεχασμένες» (επέκταση του 002) ─────────────
create or replace function hyperadar_release_stale(p_run_after interval default interval '4 hours', p_other_after interval default interval '30 minutes', p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in
    select h.id from hyperadar_holds h
    left join lateral (select s.status from hyperadar_studies s where s.hold_id = h.id or s.id = h.study_id limit 1) s on true
    where h.status = 'held'
      and coalesce(s.status, '') <> 'completed'
      and not exists (select 1 from hyperadar_jobs j where j.hold_id = h.id and j.status in ('queued','running','retry_wait'))
      and h.created_at < p_now - case when s.status is not null or h.study_id is not null or h.purpose in ('run','ab') then p_run_after else p_other_after end
    order by h.created_at limit 500
  loop
    perform hyperadar_release(r.id, 'stale_auto_release', p_now); n := n + 1;
    update hyperadar_studies set status = 'failed', qc = coalesce(qc, '{}') || jsonb_build_object('fail_reason', 'stale_auto_release')
    where hold_id = r.id and status in ('running','queued');
  end loop;
  return n;
end $$;

-- Ειδοποιήσεις «η έρευνα είναι έτοιμη / απέτυχε» (αν υπάρχει ο πίνακας του 003)
do $$ begin
  if to_regclass('public.hyperadar_notifications') is not null then
    alter table hyperadar_notifications drop constraint if exists hyperadar_notifications_kind_check;
    alter table hyperadar_notifications add constraint hyperadar_notifications_kind_check
      check (kind in ('rights_expiry_7d','rights_expiry_1d','retention_30d','study_ready','study_failed'));
  end if;
end $$;

-- ───────────── 11. Δίχτυ ασφαλείας: Supabase Cron κάθε λεπτό (αν υπάρχει pg_cron) ─────────────
-- (α) ανάκαμψη χαμένων εργατών · (β) «σκούντημα» του εργάτη μέσω pg_net ΜΟΝΟ αν υπάρχει δουλειά — ενεργοποιείται μόνο όταν
-- ο admin ορίσει hyperadar_settings 'queue_worker' = {"url": "https://…/api/hyperadar/worker"} και το μυστικό στο Supabase Vault
-- με όνομα 'hyperadar_worker_secret' (ΠΟΤΕ σε αρχείο ή συνομιλία).
create or replace function hyperadar_queue_kick() returns text language plpgsql security definer set search_path = public as $$
declare url text; sec text; ready integer;
begin
  perform hyperadar_jobs_recover(now());
  select (hyperadar_queue_ready(now())->>'ready')::int into ready;
  if ready = 0 then return 'idle'; end if;
  url := (select value->>'url' from hyperadar_settings where key = 'queue_worker');
  if url is null or to_regclass('vault.decrypted_secrets') is null or not exists (select 1 from pg_extension where extname = 'pg_net') then return 'no_kick_config'; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into sec using 'hyperadar_worker_secret';
  if sec is null then return 'no_secret'; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 2000)'
    using url, jsonb_build_object('content-type', 'application/json', 'x-hyperadar-worker', sec), jsonb_build_object('source', 'cron');
  return 'kicked';
end $$;
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    execute $c$select cron.schedule('hyperadar_queue_kick', '* * * * *', 'select hyperadar_queue_kick()')$c$;
  end if;
end $$;

-- ───────────── Δικαιώματα: ΜΟΝΟ service_role καλεί τις συναρτήσεις ─────────────
do $$ declare f text; begin
  foreach f in array array['hyperadar__queue_cfg()','hyperadar__job_event(uuid,text,jsonb)','hyperadar_job_enqueue(jsonb,timestamptz)','hyperadar_jobs_recover(timestamptz)',
    'hyperadar_job_claim(text,timestamptz)','hyperadar_job_advance(uuid,uuid,text,jsonb,text,integer,integer,numeric,timestamptz)','hyperadar_job_yield(uuid,uuid,timestamptz)',
    'hyperadar_job_heartbeat(uuid,uuid,timestamptz)','hyperadar__job_fail(uuid,text,timestamptz)','hyperadar_job_retry(uuid,uuid,text,boolean,integer,numeric,timestamptz)',
    'hyperadar_job_complete(uuid,uuid,jsonb,timestamptz,numeric,timestamptz)','hyperadar__job_finish_cancel(uuid,timestamptz)','hyperadar_job_cancel(uuid,timestamptz)',
    'hyperadar_job_status(uuid,timestamptz)','hyperadar_jobs_active(uuid[],timestamptz)','hyperadar_queue_ai_pause(integer,text,timestamptz)','hyperadar_queue_ready(timestamptz)','hyperadar_queue_kick()',
    'hyperadar_release_stale(interval,interval,timestamptz)']
  loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
end $$;
