-- HYPERADAR 2027 — Φάση 3 · Hyperadar Intelligence (Insights · Advisor · Strategic / συγκρίσεις)
-- ΠΡΟΣΧΕΔΙΟ — ΔΕΝ εφαρμόζεται στη live βάση χωρίς ξεχωριστή έγκριση. Προϋπόθεση: 002 (και προαιρετικά 003).
-- Αρχές:
--  · Αποθήκευση: η επαναπροβολή δεν ξανακαλεί AI.  · «Κλείδωμα» παραγωγής: ένα αίτημα παράγει, τα άλλα περιμένουν.
--  · Χρεώσεις μέσω Credit Engine: μήνυμα / ανάλυση = δέσμευση → αποθήκευση + χρέωση στην ΙΔΙΑ συναλλαγή · αποτυχία = αποδέσμευση.
--  · Ο εσωτερικός έλεγχος (qc) δεν είναι ορατός στον πελάτη (δικαιώματα στήλης).  · Μετά από 3 αποτυχίες σταματά η αυτόματη
--    επανάληψη (κανένας βρόχος κόστους) — επαναφορά μόνο από admin.
-- Idempotent: ξανατρέχει χωρίς διπλά. Αναίρεση: 004_rollback.sql.

-- ─────────────── 1. Εργασίες Intelligence ανά έρευνα (εσωτερικό· βάση και για τη μελλοντική ουρά) ───────────────
create table if not exists hyperadar_intel_jobs (
  study_id    uuid not null references hyperadar_studies(id) on delete cascade,
  slot        text not null check (slot in ('insights','advisor_report')),
  status      text not null default 'generating' check (status in ('generating','ready','failed')),
  attempts    integer not null default 0,
  claimed_at  timestamptz, finished_at timestamptz,
  last_error  text, qc jsonb,
  primary key (study_id, slot)
);
alter table hyperadar_intel_jobs enable row level security;   -- καμία policy → μόνο service role

-- ─────────────── 2. Advisor: ένα νήμα ανά έρευνα, μηνύματα με κλειδί idempotency ───────────────
create unique index if not exists hyperadar_threads_one_advisor on hyperadar_threads(study_id) where kind = 'advisor';
alter table hyperadar_messages add column if not exists payload  jsonb;        -- δομημένη απάντηση (προτάσεις + παραπομπές)
alter table hyperadar_messages add column if not exists qc       jsonb;        -- ΕΣΩΤΕΡΙΚΟ
alter table hyperadar_messages add column if not exists idem_key text;
create unique index if not exists hyperadar_messages_idem on hyperadar_messages(idem_key) where idem_key is not null;
create index if not exists hyperadar_messages_thread on hyperadar_messages(thread_id, created_at);

-- ─────────────── 3. Στρατηγικές αναλύσεις / συγκρίσεις ───────────────
create table if not exists hyperadar_analyses (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references hyperadar_accounts(account_id),
  created_by  uuid not null,
  kind        text not null check (kind in ('strategic','comparison')),
  study_ids   uuid[] not null,
  title       text,
  status      text not null default 'running' check (status in ('running','completed','failed')),
  input       jsonb not null default '{}',    -- ΜΟΝΟ περιγραφή (ονόματα/μέγεθος εγγράφων) — όχι αντίγραφο εταιρικών δεδομένων
  output      jsonb,
  qc          jsonb,                          -- ΕΣΩΤΕΡΙΚΟ
  error       text,                           -- ΕΣΩΤΕΡΙΚΟ
  hold_id     uuid references hyperadar_holds(id),
  idem_key    text not null unique,
  created_at  timestamptz not null default now(), completed_at timestamptz, deleted_at timestamptz
);
create index if not exists hyperadar_analyses_account on hyperadar_analyses(account_id, created_at desc);
alter table hyperadar_analyses enable row level security;
drop policy if exists "analyses readable" on hyperadar_analyses;
create policy "analyses readable" on hyperadar_analyses for select to authenticated using (deleted_at is null and hyperadar_can_read(account_id));

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke select on hyperadar_messages from authenticated';
    execute 'grant select (id, thread_id, role, content, payload, created_at) on hyperadar_messages to authenticated';
    execute 'revoke select on hyperadar_analyses from authenticated';
    execute 'grant select (id, account_id, created_by, kind, study_ids, title, status, output, created_at, completed_at, deleted_at) on hyperadar_analyses to authenticated';
    execute 'revoke all on hyperadar_intel_jobs from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on hyperadar_messages from anon';
    execute 'revoke all on hyperadar_analyses from anon';
    execute 'revoke all on hyperadar_intel_jobs from anon';
  end if;
end $$;

-- ═══════════════════════════════ ΣΥΝΑΡΤΗΣΕΙΣ ═══════════════════════════════

-- Η έρευνα για ανάλυση: ΜΟΝΟ του ίδιου λογαριασμού, όχι διαγραμμένη (το qc χρειάζεται για προειδοποιήσεις — δεν επιστρέφεται στον πελάτη)
create or replace function hyperadar_study_for_intel(p_study uuid, p_account uuid)
returns jsonb language sql security definer set search_path = public stable as $$
  select jsonb_build_object('id', id, 'account_id', account_id, 'title', title, 'status', status, 'research_type', research_type,
    'plan_id', plan_id, 'engine_version', engine_version, 'brief', brief, 'goal', goal, 'sample', sample, 'results', results, 'qc', qc, 'created_at', created_at)
  from hyperadar_studies where id = p_study and account_id = p_account and deleted_at is null
$$;

create or replace function hyperadar_advisor_thread(p_study uuid, p_user uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  select id into t from hyperadar_threads where study_id = p_study and kind = 'advisor';
  if t is not null then return t; end if;
  insert into hyperadar_threads(study_id, kind, created_by) values (p_study, 'advisor', p_user)
  on conflict (study_id) where kind = 'advisor' do nothing returning id into t;
  if t is null then select id into t from hyperadar_threads where study_id = p_study and kind = 'advisor'; end if;
  return t;
end $$;

create or replace function hyperadar_intel_get(p_slot text, p_study uuid)
returns jsonb language plpgsql security definer set search_path = public stable as $$
declare v jsonb;
begin
  if p_slot = 'insights' then
    select nullif(insights, 'null'::jsonb) into v from hyperadar_studies where id = p_study;   -- η 002 γράφει JSON null όταν δεν δοθούν Insights
  elsif p_slot = 'advisor_report' then
    select m.payload into v from hyperadar_messages m join hyperadar_threads t on t.id = m.thread_id
    where t.study_id = p_study and t.kind = 'advisor' and m.role = 'report' order by m.created_at limit 1;
  end if;
  return v;
end $$;

-- Ποιος παράγει: έτοιμο → επιστροφή· παράγεται ήδη (< p_stale) → «περίμενε»· αλλιώς ΑΥΤΟΣ παράγει (έως 3 προσπάθειες)
create or replace function hyperadar_intel_claim(p_slot text, p_study uuid, p_now timestamptz default now(), p_user uuid default null, p_stale interval default '10 minutes')
returns jsonb language plpgsql security definer set search_path = public as $$
declare s hyperadar_studies; j hyperadar_intel_jobs; v jsonb; t uuid;
begin
  if p_slot not in ('insights','advisor_report') then raise exception 'hyperadar_intel_claim: άγνωστο slot %', p_slot; end if;
  select * into s from hyperadar_studies where id = p_study and deleted_at is null for update;   -- σειριοποίηση ανά έρευνα
  if not found then return jsonb_build_object('claimed', false, 'error', 'not_found'); end if;
  if s.status <> 'completed' then return jsonb_build_object('claimed', false, 'error', 'not_completed'); end if;
  if p_slot = 'advisor_report' then t := hyperadar_advisor_thread(p_study, coalesce(p_user, s.created_by)); end if;
  v := hyperadar_intel_get(p_slot, p_study);
  if v is not null then return jsonb_build_object('claimed', false, 'ready', true, 'content', v, 'thread', t); end if;
  select * into j from hyperadar_intel_jobs where study_id = p_study and slot = p_slot;
  if not found then
    insert into hyperadar_intel_jobs(study_id, slot, status, attempts, claimed_at) values (p_study, p_slot, 'generating', 1, p_now);
    return jsonb_build_object('claimed', true, 'thread', t, 'attempt', 1);
  end if;
  if j.status = 'generating' and j.claimed_at > p_now - p_stale then return jsonb_build_object('claimed', false, 'error', 'in_progress', 'thread', t); end if;
  if j.attempts >= 3 and j.status <> 'ready' then return jsonb_build_object('claimed', false, 'error', 'gave_up', 'thread', t); end if;
  update hyperadar_intel_jobs set status = 'generating', attempts = attempts + 1, claimed_at = p_now, last_error = null where study_id = p_study and slot = p_slot;
  return jsonb_build_object('claimed', true, 'thread', t, 'attempt', j.attempts + 1);
end $$;

-- Αποθήκευση (ΔΕΝ αντικαθιστά ήδη αποθηκευμένο — μία αλήθεια για οθόνη/PDF)
create or replace function hyperadar_intel_store(p_slot text, p_study uuid, p_content jsonb, p_qc jsonb default null, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare t uuid; s hyperadar_studies;
begin
  select * into s from hyperadar_studies where id = p_study for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if p_slot = 'insights' then
    update hyperadar_studies set insights = p_content where id = p_study and (insights is null or insights = 'null'::jsonb);
  elsif p_slot = 'advisor_report' then
    t := hyperadar_advisor_thread(p_study, s.created_by);
    if not exists (select 1 from hyperadar_messages where thread_id = t and role = 'report') then
      insert into hyperadar_messages(thread_id, role, content, payload, idem_key, created_at)
      values (t, 'report', 'Αρχική έκθεση Hyperadar Advisor', p_content, 'report:' || p_study, p_now);
    end if;
  else raise exception 'hyperadar_intel_store: άγνωστο slot %', p_slot; end if;
  insert into hyperadar_intel_jobs(study_id, slot, status, attempts, claimed_at, finished_at, qc)
  values (p_study, p_slot, 'ready', 1, p_now, p_now, p_qc)
  on conflict (study_id, slot) do update set status = 'ready', finished_at = p_now, qc = coalesce(p_qc, hyperadar_intel_jobs.qc), last_error = null;
  return jsonb_build_object('ok', true);
end $$;

create or replace function hyperadar_intel_unclaim(p_slot text, p_study uuid, p_reason text default null, p_qc jsonb default null)
returns void language sql security definer set search_path = public as $$
  update hyperadar_intel_jobs set status = 'failed', last_error = left(p_reason, 300), qc = coalesce(p_qc, qc), finished_at = now()
  where study_id = p_study and slot = p_slot and status = 'generating'
$$;

-- Admin: «ξαναδοκίμασε» μετά από 3 αποτυχίες (ποτέ αυτόματα)
create or replace function hyperadar_intel_reset(p_slot text, p_study uuid)
returns void language sql security definer set search_path = public as $$
  update hyperadar_intel_jobs set attempts = 0, status = 'failed' where study_id = p_study and slot = p_slot and status <> 'ready'
$$;

create or replace function hyperadar_advisor_history(p_thread uuid, p_limit integer default 6)
returns table(role text, content text, created_at timestamptz) language sql security definer set search_path = public stable as $$
  select role, content, created_at from (
    select role, content, created_at from hyperadar_messages where thread_id = p_thread and role in ('user','assistant')
    order by created_at desc, role desc limit greatest(1, least(p_limit, 20))) x order by created_at, role desc
$$;

create or replace function hyperadar_advisor_replay(p_key text)
returns jsonb language sql security definer set search_path = public stable as $$
  select coalesce((select jsonb_build_object('found', true, 'content', payload) from hyperadar_messages where idem_key = p_key || ':a'), jsonb_build_object('found', false))
$$;

-- Ερώτηση + απάντηση + χρέωση σε ΜΙΑ συναλλαγή. p_charge=false (απάντηση που δεν τεκμηριώθηκε) → αποδέσμευση.
create or replace function hyperadar_advisor_reply(p_thread uuid, p_user_text text, p_reply jsonb, p_qc jsonb, p_hold uuid, p_charge boolean, p_key text, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare cap jsonb; txt text; charged boolean := false;
begin
  perform 1 from hyperadar_threads where id = p_thread for update;
  if exists (select 1 from hyperadar_messages where idem_key = p_key || ':a') then
    return jsonb_build_object('ok', true, 'replay', true);
  end if;
  select coalesce(string_agg(e->>'text', ' '), '') into txt from jsonb_array_elements(coalesce(p_reply->'answer', '[]'::jsonb)) e;
  if coalesce(p_reply->>'investigate', '') <> '' then txt := trim(txt || ' ' || (p_reply->>'investigate')); end if;
  insert into hyperadar_messages(thread_id, role, content, hold_id, idem_key, created_at) values (p_thread, 'user', left(p_user_text, 4000), p_hold, p_key || ':u', p_now);
  insert into hyperadar_messages(thread_id, role, content, payload, qc, hold_id, idem_key, created_at) values (p_thread, 'assistant', left(txt, 8000), p_reply, p_qc, p_hold, p_key || ':a', p_now + interval '1 millisecond');
  if p_charge then
    cap := hyperadar_capture(p_hold, p_now);
    charged := coalesce((cap->>'ok')::boolean, false);   -- δέσμευση που ήδη αποδεσμεύτηκε (π.χ. από τον καθαρισμό) → καμία χρέωση
  else
    perform hyperadar_release(p_hold, 'advisor_unverified', p_now);
  end if;
  return jsonb_build_object('ok', true, 'replay', false, 'charged', charged);
end $$;

-- Έναρξη ανάλυσης: έλεγχος ερευνών (ίδιος λογαριασμός, ολοκληρωμένες) + δέσμευση 1 μονάδας του μηνιαίου ορίου
create or replace function hyperadar_analysis_start(p_account uuid, p_user uuid, p_kind text, p_studies uuid[], p_title text, p_key text, p_input jsonb default '{}', p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare a hyperadar_analyses; h jsonb; ok_n integer; aid uuid;
begin
  if p_kind not in ('strategic','comparison') then raise exception 'hyperadar_analysis_start: άγνωστο είδος %', p_kind; end if;
  perform 1 from hyperadar_accounts where account_id = p_account for update;   -- ίδιο κλείδωμα με το Credit Engine
  select * into a from hyperadar_analyses where idem_key = p_key;
  if found then return jsonb_build_object('ok', true, 'replay', true, 'id', a.id, 'status', a.status, 'output', a.output); end if;
  if coalesce(array_length(p_studies, 1), 0) < 2 then return jsonb_build_object('ok', false, 'error', 'min_2_studies'); end if;
  select count(*) into ok_n from hyperadar_studies where id = any(p_studies) and account_id = p_account and status = 'completed' and deleted_at is null;
  if ok_n <> (select count(distinct x) from unnest(p_studies) x) then return jsonb_build_object('ok', false, 'error', 'study_unavailable'); end if;
  h := hyperadar_hold(p_account, array[p_kind], 1, 'an:' || p_key, null, p_kind, null, p_now, jsonb_build_object('studies', array_length(p_studies, 1)));
  if not coalesce((h->>'ok')::boolean, false) then return jsonb_build_object('ok', false, 'error', 'insufficient', 'available', h->'available'); end if;
  insert into hyperadar_analyses(account_id, created_by, kind, study_ids, title, input, hold_id, idem_key, created_at)
  values (p_account, p_user, p_kind, p_studies, p_title, coalesce(p_input, '{}'), (h->>'hold_id')::uuid, p_key, p_now) returning id into aid;
  return jsonb_build_object('ok', true, 'replay', false, 'id', aid, 'status', 'running');
end $$;

create or replace function hyperadar_analysis_complete(p_id uuid, p_output jsonb, p_qc jsonb default null, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare a hyperadar_analyses; cap jsonb;
begin
  select * into a from hyperadar_analyses where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if a.status = 'completed' then return jsonb_build_object('ok', true, 'replay', true); end if;
  cap := hyperadar_capture(a.hold_id, p_now);
  update hyperadar_analyses set status = 'completed', output = p_output, qc = p_qc, completed_at = p_now, error = null where id = p_id;
  return jsonb_build_object('ok', true, 'charged', coalesce((cap->>'ok')::boolean, false));
end $$;

create or replace function hyperadar_analysis_fail(p_id uuid, p_reason text default null, p_qc jsonb default null, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare a hyperadar_analyses;
begin
  select * into a from hyperadar_analyses where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if a.status = 'completed' then return jsonb_build_object('ok', false, 'error', 'already_completed'); end if;
  perform hyperadar_release(a.hold_id, coalesce(p_reason, 'analysis_failed'), p_now);
  update hyperadar_analyses set status = 'failed', error = left(p_reason, 300), qc = coalesce(p_qc, qc), completed_at = p_now where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Αναλύσεις που «κόλλησαν» (διακοπή server) → αποτυχία + αποδέσμευση. Ποτέ ολοκληρωμένες.
create or replace function hyperadar_analyses_fail_stale(p_after interval default '30 minutes', p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in select id from hyperadar_analyses where status = 'running' and created_at < p_now - p_after order by created_at limit 200 loop
    perform hyperadar_analysis_fail(r.id, 'stale', null, p_now); n := n + 1;
  end loop;
  return n;
end $$;

-- ─────────────── Δικαιώματα: ΜΟΝΟ service_role ───────────────
do $$
declare f text;
begin
  foreach f in array array[
    'hyperadar_study_for_intel(uuid,uuid)', 'hyperadar_advisor_thread(uuid,uuid)', 'hyperadar_intel_get(text,uuid)',
    'hyperadar_intel_claim(text,uuid,timestamptz,uuid,interval)', 'hyperadar_intel_store(text,uuid,jsonb,jsonb,timestamptz)',
    'hyperadar_intel_unclaim(text,uuid,text,jsonb)', 'hyperadar_intel_reset(text,uuid)', 'hyperadar_advisor_history(uuid,integer)',
    'hyperadar_advisor_replay(text)', 'hyperadar_advisor_reply(uuid,text,jsonb,jsonb,uuid,boolean,text,timestamptz)',
    'hyperadar_analysis_start(uuid,uuid,text,uuid[],text,text,jsonb,timestamptz)', 'hyperadar_analysis_complete(uuid,jsonb,jsonb,timestamptz)',
    'hyperadar_analysis_fail(uuid,text,jsonb,timestamptz)', 'hyperadar_analyses_fail_stale(interval,timestamptz)'
  ] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
end $$;

-- Χρονοπρογραμματισμός (μόνο αν υπάρχει ήδη το pg_cron από την 003)
do $$ begin
  if to_regclass('cron.job') is not null then
    perform cron.schedule('hyperadar_analyses_stale', '7,22,37,52 * * * *', 'select public.hyperadar_analyses_fail_stale()');
  end if;
end $$;
