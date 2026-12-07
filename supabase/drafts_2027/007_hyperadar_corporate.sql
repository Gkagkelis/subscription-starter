-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- HYPERADAR 2027 — Φάση 4 · Εταιρικά δεδομένα & εταιρική μνήμη (Business/Enterprise) + ασφαλής ανάγνωση για εξαγωγές  ·  απαιτεί 002, 005, 006
-- ΚΑΤΑΣΤΑΣΗ: ΔΟΚΙΜΑΣΜΕΝΟ ΜΟΝΟ ΣΕ ΑΠΟΜΟΝΩΜΕΝΗ ΤΟΠΙΚΗ POSTGRES. ΔΕΝ ΕΧΕΙ ΕΦΑΡΜΟΣΤΕΙ ΣΤΗ LIVE ΒΑΣΗ (θέλει έγκριση).
--   • Αρχεία κειμένου/CSV του οργανισμού → καθαρό κείμενο σε κομμάτια (το πρωτότυπο ΔΕΝ κρατιέται)· ΜΟΝΟ ο server διαβάζει
--   • Απομόνωση: κάθε αρχείο ανήκει σε ΕΝΑΝ χώρο· καμία πρόσβαση από browser· ΠΟΤΕ για εκπαίδευση κοινών μοντέλων
--   • Διαγραφή: τα κομμάτια σβήνονται αμέσως (οριστικά)· μένει μόνο εγγραφή ότι υπήρξε (για το audit log)
--   • Εταιρική μνήμη: αναζήτηση κειμένου (χωρίς AI, χωρίς κόστος) σε αρχεία + προηγούμενες έρευνες του ΙΔΙΟΥ χώρου
-- ════════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists hyperadar_corporate_docs (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references hyperadar_workspaces(id) on delete cascade,
  name         text not null,
  kind         text not null check (kind in ('text','csv','markdown','json')),
  bytes        integer not null check (bytes > 0),
  sha256       text not null,
  chunks       integer not null default 0,
  flagged      integer not null default 0,           -- γραμμές που έμοιαζαν με «εντολές προς AI» και αφαιρέθηκαν
  uploaded_by  uuid not null,
  created_at   timestamptz not null default now(),
  deleted_at   timestamptz, deleted_by uuid
);
create unique index if not exists hyperadar_corporate_docs_dedupe on hyperadar_corporate_docs(workspace_id, sha256) where deleted_at is null;
create table if not exists hyperadar_corporate_chunks (
  doc_id  uuid not null references hyperadar_corporate_docs(id) on delete cascade,
  idx     integer not null,
  body    text not null,
  tsv     tsvector generated always as (to_tsvector('simple', body)) stored,
  primary key (doc_id, idx)
);
create index if not exists hyperadar_corporate_chunks_tsv on hyperadar_corporate_chunks using gin(tsv);
alter table hyperadar_corporate_docs enable row level security;
alter table hyperadar_corporate_chunks enable row level security;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on hyperadar_corporate_docs, hyperadar_corporate_chunks from authenticated'; end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on hyperadar_corporate_docs, hyperadar_corporate_chunks from anon'; end if;
end $$;
insert into hyperadar_settings(key, value) values ('corporate_limits', jsonb_build_object(   -- ΠΡΟΤΑΣΗ — οριστικοποιείται από τον ιδιοκτήτη
  'max_file_mb', 4, 'max_files', 50, 'max_total_mb', 100, 'kinds', jsonb_build_array('text','csv','markdown','json'), 'status', 'proposal'
)) on conflict (key) do nothing;

create or replace function hyperadar_corporate_add(p_ws uuid, p_by uuid, p_name text, p_kind text, p_bytes integer, p_sha text, p_chunks text[], p_flagged integer,
  p_max_files integer, p_max_total_bytes bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare d uuid; nfiles integer; total bigint; i integer;
begin
  perform pg_advisory_xact_lock(hashtext('hyperadar_corp:' || p_ws::text));
  if coalesce(hyperadar_role_in(p_ws, p_by), '') not in ('owner','admin') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select id into d from hyperadar_corporate_docs where workspace_id = p_ws and sha256 = p_sha and deleted_at is null;
  if found then return jsonb_build_object('ok', true, 'doc', d, 'replay', true); end if;
  select count(*), coalesce(sum(bytes), 0) into nfiles, total from hyperadar_corporate_docs where workspace_id = p_ws and deleted_at is null;
  if nfiles >= p_max_files then return jsonb_build_object('ok', false, 'error', 'too_many_files', 'limit', p_max_files); end if;
  if total + p_bytes > p_max_total_bytes then return jsonb_build_object('ok', false, 'error', 'storage_full', 'used', total); end if;
  insert into hyperadar_corporate_docs(workspace_id, name, kind, bytes, sha256, chunks, flagged, uploaded_by) values (p_ws, left(p_name, 160), p_kind, p_bytes, p_sha, coalesce(array_length(p_chunks, 1), 0), p_flagged, p_by) returning id into d;
  for i in 1 .. coalesce(array_length(p_chunks, 1), 0) loop insert into hyperadar_corporate_chunks(doc_id, idx, body) values (d, i, p_chunks[i]); end loop;
  perform hyperadar__audit(p_by, 'corporate_add', 'workspace', p_ws::text, null, jsonb_build_object('doc', d, 'name', left(p_name, 160), 'bytes', p_bytes, 'flagged', p_flagged));
  return jsonb_build_object('ok', true, 'doc', d, 'replay', false);
end $$;
create or replace function hyperadar_corporate_delete(p_doc uuid, p_by uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare x hyperadar_corporate_docs;
begin
  select * into x from hyperadar_corporate_docs where id = p_doc and deleted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if coalesce(hyperadar_role_in(x.workspace_id, p_by), '') not in ('owner','admin') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  delete from hyperadar_corporate_chunks where doc_id = p_doc;                                   -- οριστική διαγραφή περιεχομένου
  update hyperadar_corporate_docs set deleted_at = now(), deleted_by = p_by, chunks = 0 where id = p_doc;
  perform hyperadar__audit(p_by, 'corporate_delete', 'workspace', x.workspace_id::text, jsonb_build_object('doc', p_doc, 'name', x.name), null);
  return jsonb_build_object('ok', true);
end $$;
create or replace function hyperadar_corporate_list(p_ws uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('doc', id, 'name', name, 'kind', kind, 'bytes', bytes, 'chunks', chunks, 'flagged', flagged, 'uploaded_by', uploaded_by, 'created_at', created_at) order by created_at desc), '[]'::jsonb)
  from hyperadar_corporate_docs where workspace_id = p_ws and deleted_at is null
$$;
-- Εταιρική μνήμη: τα πιο σχετικά κομμάτια αρχείων + οι πιο σχετικές ΟΛΟΚΛΗΡΩΜΕΝΕΣ έρευνες του ΙΔΙΟΥ χώρου (σεβόμενη τα περιορισμένα projects)
create or replace function hyperadar_memory_search(p_ws uuid, p_user uuid, p_query text, p_limit integer default 8) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare q tsquery; role text := hyperadar_role_in(p_ws, p_user);
begin
  if role is null then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  q := websearch_to_tsquery('simple', left(coalesce(p_query, ''), 300));
  return jsonb_build_object('ok', true,
    'docs', coalesce((select jsonb_agg(x) from (select jsonb_build_object('doc', d.id, 'name', d.name, 'idx', c.idx, 'text', left(c.body, 1500), 'rank', ts_rank(c.tsv, q)) x
       from hyperadar_corporate_chunks c join hyperadar_corporate_docs d on d.id = c.doc_id
       where d.workspace_id = p_ws and d.deleted_at is null and c.tsv @@ q order by ts_rank(c.tsv, q) desc limit greatest(1, least(20, p_limit))) t), '[]'::jsonb),
    'studies', coalesce((select jsonb_agg(x) from (select jsonb_build_object('study', s.id, 'title', s.title, 'completed_at', s.completed_at, 'type', s.research_type) x
       from hyperadar_studies s left join hyperadar_projects p on p.id = s.project_id
       where s.account_id = p_ws and s.status = 'completed' and s.deleted_at is null
         and (p.id is null or p.visibility = 'workspace' or role in ('owner','admin') or exists (select 1 from hyperadar_project_access a where a.project_id = p.id and a.user_id = p_user))
         and to_tsvector('simple', coalesce(s.title, '') || ' ' || coalesce(s.brief, '') || ' ' || coalesce(s.goal, '')) @@ q
       order by s.completed_at desc nulls last limit 10) t), '[]'::jsonb));
end $$;
-- Ασφαλής ανάγνωση έρευνας για εξαγωγή: ΜΟΝΟ αν ο χρήστης μπορεί να τη δει (λογαριασμός/μέλος χώρου/περιορισμένο project)
create or replace function hyperadar_study_for_export(p_study uuid, p_user uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('study', s.id, 'account', s.account_id, 'plan_id', s.plan_id, 'title', s.title, 'brief', s.brief, 'status', s.status, 'results', s.results, 'insights', s.insights, 'completed_at', s.completed_at,
    'microdata', (select jsonb_build_object('data', m.data, 'n', m.n, 'weighting', m.weighting) from hyperadar_study_microdata m where m.study_id = s.id))
  from hyperadar_studies s left join hyperadar_projects p on p.id = s.project_id
  where s.id = p_study and s.deleted_at is null and s.status = 'completed'
    and (s.account_id = p_user or (hyperadar_role_in(s.account_id, p_user) is not null
      and (p.id is null or p.visibility = 'workspace' or hyperadar_role_in(s.account_id, p_user) in ('owner','admin')
           or exists (select 1 from hyperadar_project_access a where a.project_id = p.id and a.user_id = p_user))))
$$;
do $$ declare f text; begin
  foreach f in array array['hyperadar_corporate_add(uuid,uuid,text,text,integer,text,text[],integer,integer,bigint)','hyperadar_corporate_delete(uuid,uuid)','hyperadar_corporate_list(uuid)',
    'hyperadar_memory_search(uuid,uuid,text,integer)','hyperadar_study_for_export(uuid,uuid)']
  loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
end $$;
