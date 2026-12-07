-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- HYPERADAR 2027 — Φάση 4 · Χώροι εργασίας Pro/Business: μέλη, προσκλήσεις, ρόλοι, πρόσβαση σε projects  ·  απαιτεί 002
-- ΚΑΤΑΣΤΑΣΗ: ΔΟΚΙΜΑΣΜΕΝΟ ΜΟΝΟ ΣΕ ΑΠΟΜΟΝΩΜΕΝΗ ΤΟΠΙΚΗ POSTGRES. ΔΕΝ ΕΧΕΙ ΕΦΑΡΜΟΣΤΕΙ ΣΤΗ LIVE ΒΑΣΗ (θέλει έγκριση).
--
-- Μοντέλο:
--   • Ο χώρος (workspace) είναι ο «ιδιοκτήτης» των ερευνών/projects/φακέλων → όλα τα μέλη τα βλέπουν (RLS: hyperadar_can_read).
--   • Πληρώνει ο κάτοχος της συνδρομής (owner): ΚΟΙΝΟ υπόλοιπο credits/μηνυμάτων για όλο τον χώρο (SPEC §18, §28).
--   • Θέσεις: Pro 3 · Business 10 · Enterprise κατά σύμβαση (περνούν από τον server, από τον κατάλογο πακέτων).
--   • Ρόλοι: owner · admin · member · viewer (Business/Enterprise) — Pro: owner · member (βασικός κοινόχρηστος χώρος).
--   • Υποβάθμιση/λήξη: τίποτα δεν σβήνεται· ο χώρος μένει για ανάγνωση (ο server κλειδώνει τις ενέργειες — D-005).
--   • Προσκλήσεις: μοναδικός σύνδεσμος 7 ημερών (στη βάση ΜΟΝΟ το hash του), μόνο για το email που προσκλήθηκε.
--   • Projects «περιορισμένης πρόσβασης» (Business): τα βλέπουν μόνο όσοι ορίστηκαν + owner/admin.
-- Όλα τα hyperadar_* — κανένα άγγιγμα στο Noraya.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

alter table hyperadar_workspaces add column if not exists seats integer;              -- στιγμιότυπο θέσεων (ενημερώνεται από τον server)
alter table hyperadar_workspaces add column if not exists payer_user_id uuid;         -- ποιος πληρώνει (= owner)
create unique index if not exists hyperadar_workspaces_one_per_owner on hyperadar_workspaces(owner_user_id) where deleted_at is null and kind <> 'personal';

create table if not exists hyperadar_invitations (
  id          uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references hyperadar_workspaces(id) on delete cascade,
  email       text not null,
  role        text not null check (role in ('admin','member','viewer')),
  token_hash  text not null unique,                 -- sha256 του συνδέσμου· ο ίδιος ο σύνδεσμος ΔΕΝ αποθηκεύεται
  invited_by  uuid not null,
  status      text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  expires_at  timestamptz not null,
  accepted_by uuid, accepted_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists hyperadar_invitations_pending on hyperadar_invitations(workspace_id, lower(email)) where status = 'pending';
alter table hyperadar_invitations enable row level security;   -- καμία policy → μόνο service role

alter table hyperadar_projects add column if not exists visibility text not null default 'workspace';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'hyperadar_projects_visibility_check') then
    alter table hyperadar_projects add constraint hyperadar_projects_visibility_check check (visibility in ('workspace','restricted'));
  end if;
end $$;
create table if not exists hyperadar_project_access (
  project_id uuid not null references hyperadar_projects(id) on delete cascade,
  user_id    uuid not null,
  granted_by uuid not null, created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
alter table hyperadar_project_access enable row level security;
do $$ begin   -- προσκλήσεις/λίστες πρόσβασης: ΜΟΝΟ από τον server (ούτε καν γραμμές-μηδέν στον browser)
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on hyperadar_invitations, hyperadar_project_access from authenticated'; end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on hyperadar_invitations, hyperadar_project_access from anon'; end if;
end $$;

-- Ρόλος του χρήστη στον χώρο (null = όχι ενεργό μέλος)
create or replace function hyperadar_role_in(p_ws uuid, p_user uuid) returns text language sql stable security definer set search_path = public as $$
  select m.role from hyperadar_workspace_members m join hyperadar_workspaces w on w.id = m.workspace_id
  where m.workspace_id = p_ws and m.user_id = p_user and m.status = 'active' and w.deleted_at is null
$$;
-- Ανάγνωση έρευνας: όπως πριν (λογαριασμός/μέλος χώρου) + projects περιορισμένης πρόσβασης
create or replace function hyperadar_can_read_study(p_acc uuid, p_project uuid) returns boolean language sql stable security definer set search_path = public as $$
  select hyperadar_can_read(p_acc) and (
    p_project is null
    or p_acc = auth.uid()
    or not exists (select 1 from hyperadar_projects p where p.id = p_project and p.visibility = 'restricted')
    or hyperadar_role_in(p_acc, auth.uid()) in ('owner','admin')
    or exists (select 1 from hyperadar_project_access a where a.project_id = p_project and a.user_id = auth.uid()))
$$;
drop policy if exists "studies readable" on hyperadar_studies;
create policy "studies readable" on hyperadar_studies for select to authenticated using (deleted_at is null and hyperadar_can_read_study(account_id, project_id));
drop policy if exists "projects readable" on hyperadar_projects;
create policy "projects readable" on hyperadar_projects for select to authenticated using (deleted_at is null and hyperadar_can_read_study(account_id, id));

create or replace function hyperadar__audit(p_actor uuid, p_action text, p_entity text, p_id text, p_before jsonb, p_after jsonb) returns void
language sql security definer set search_path = public as $$
  insert into hyperadar_audit_log(actor_user_id, action, entity, entity_id, before, after) values (p_actor, p_action, p_entity, p_id, p_before, p_after)
$$;

-- ───────────── Δημιουργία χώρου (ένας ενεργός εταιρικός χώρος ανά κάτοχο συνδρομής) ─────────────
create or replace function hyperadar_workspace_create(p_owner uuid, p_name text, p_kind text, p_seats integer, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare w hyperadar_workspaces;
begin
  if p_kind not in ('shared_basic','company') then return jsonb_build_object('ok', false, 'error', 'bad_kind'); end if;
  select * into w from hyperadar_workspaces where owner_user_id = p_owner and deleted_at is null and kind <> 'personal';
  if found then return jsonb_build_object('ok', true, 'workspace', w.id, 'replay', true); end if;
  insert into hyperadar_workspaces(name, owner_user_id, payer_user_id, kind, seats, created_at)
  values (coalesce(nullif(left(trim(p_name), 80), ''), 'Ο χώρος μου'), p_owner, p_owner, p_kind, greatest(1, p_seats), p_now) returning * into w;
  insert into hyperadar_workspace_members(workspace_id, user_id, role, status, invited_by, created_at) values (w.id, p_owner, 'owner', 'active', p_owner, p_now);
  perform hyperadar_ensure_account(w.id, 'workspace');
  perform hyperadar__audit(p_owner, 'workspace_create', 'workspace', w.id::text, null, jsonb_build_object('kind', p_kind, 'seats', p_seats));
  return jsonb_build_object('ok', true, 'workspace', w.id, 'replay', false);
end $$;
-- Ενημέρωση θέσεων/τύπου όταν αλλάζει το πακέτο (αναβάθμιση/υποβάθμιση) — ΠΟΤΕ δεν αφαιρεί μέλη αυτόματα
create or replace function hyperadar_workspace_sync(p_ws uuid, p_kind text, p_seats integer) returns jsonb language plpgsql security definer set search_path = public as $$
declare used integer;
begin
  update hyperadar_workspaces set kind = case when p_kind in ('shared_basic','company') then p_kind else kind end, seats = greatest(1, p_seats) where id = p_ws;
  select count(*) into used from hyperadar_workspace_members where workspace_id = p_ws and status = 'active';
  return jsonb_build_object('ok', true, 'active', used, 'seats', p_seats, 'over', greatest(0, used - p_seats));
end $$;

-- ───────────── Προσκλήσεις ─────────────
create or replace function hyperadar_invite(p_ws uuid, p_email text, p_role text, p_by uuid, p_token_hash text, p_seats integer, p_days integer default 7, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare by_role text := hyperadar_role_in(p_ws, p_by); used integer; kind text; e text := lower(trim(p_email)); v uuid;
begin
  perform pg_advisory_xact_lock(hashtext('hyperadar_ws:' || p_ws::text));
  if by_role is null or by_role not in ('owner','admin') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select w.kind into kind from hyperadar_workspaces w where w.id = p_ws and w.deleted_at is null;
  if kind is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if kind = 'shared_basic' and p_role <> 'member' then return jsonb_build_object('ok', false, 'error', 'role_not_in_plan'); end if;
  if p_role = 'admin' and by_role <> 'owner' then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'error', 'bad_email'); end if;
  if exists (select 1 from hyperadar_workspace_members m join auth.users u on u.id = m.user_id where m.workspace_id = p_ws and m.status = 'active' and lower(u.email) = e) then
    return jsonb_build_object('ok', false, 'error', 'already_member');
  end if;
  update hyperadar_invitations set status = 'expired' where workspace_id = p_ws and status = 'pending' and expires_at <= p_now;
  if exists (select 1 from hyperadar_invitations where workspace_id = p_ws and lower(email) = e and status = 'pending') then
    return jsonb_build_object('ok', false, 'error', 'already_invited');
  end if;
  select (select count(*) from hyperadar_workspace_members where workspace_id = p_ws and status = 'active')
       + (select count(*) from hyperadar_invitations where workspace_id = p_ws and status = 'pending') into used;
  if used >= p_seats then return jsonb_build_object('ok', false, 'error', 'no_seats', 'seats', p_seats, 'used', used); end if;
  insert into hyperadar_invitations(workspace_id, email, role, token_hash, invited_by, expires_at, created_at)
  values (p_ws, e, p_role, p_token_hash, p_by, p_now + make_interval(days => greatest(1, least(30, p_days))), p_now) returning id into v;
  perform hyperadar__audit(p_by, 'invite', 'workspace', p_ws::text, null, jsonb_build_object('email', e, 'role', p_role));
  return jsonb_build_object('ok', true, 'invitation', v, 'seats', p_seats, 'used', used + 1);
end $$;
create or replace function hyperadar_invite_accept(p_token_hash text, p_user uuid, p_email text, p_seats integer, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare i hyperadar_invitations; used integer;
begin
  select * into i from hyperadar_invitations where token_hash = p_token_hash for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  perform pg_advisory_xact_lock(hashtext('hyperadar_ws:' || i.workspace_id::text));
  if i.status <> 'pending' then return jsonb_build_object('ok', false, 'error', i.status); end if;
  if i.expires_at <= p_now then update hyperadar_invitations set status = 'expired' where id = i.id; return jsonb_build_object('ok', false, 'error', 'expired'); end if;
  if lower(trim(p_email)) <> i.email then return jsonb_build_object('ok', false, 'error', 'email_mismatch'); end if;
  if exists (select 1 from hyperadar_workspace_members where workspace_id = i.workspace_id and user_id = p_user and status = 'active') then
    update hyperadar_invitations set status = 'accepted', accepted_by = p_user, accepted_at = p_now where id = i.id;
    return jsonb_build_object('ok', true, 'workspace', i.workspace_id, 'replay', true);
  end if;
  -- η ίδια η πρόσκληση κρατά ήδη θέση → μετράμε τα ενεργά μέλη + τις ΑΛΛΕΣ εκκρεμείς
  select (select count(*) from hyperadar_workspace_members where workspace_id = i.workspace_id and status = 'active')
       + (select count(*) from hyperadar_invitations where workspace_id = i.workspace_id and status = 'pending' and id <> i.id and expires_at > p_now) into used;
  if used >= p_seats then return jsonb_build_object('ok', false, 'error', 'no_seats'); end if;
  insert into hyperadar_workspace_members(workspace_id, user_id, role, status, invited_by, created_at) values (i.workspace_id, p_user, i.role, 'active', i.invited_by, p_now)
  on conflict (workspace_id, user_id) do update set role = excluded.role, status = 'active';
  update hyperadar_invitations set status = 'accepted', accepted_by = p_user, accepted_at = p_now where id = i.id;
  perform hyperadar__audit(p_user, 'invite_accept', 'workspace', i.workspace_id::text, null, jsonb_build_object('role', i.role));
  return jsonb_build_object('ok', true, 'workspace', i.workspace_id, 'role', i.role, 'replay', false);
end $$;
create or replace function hyperadar_invite_revoke(p_invitation uuid, p_by uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare i hyperadar_invitations;
begin
  select * into i from hyperadar_invitations where id = p_invitation for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if coalesce(hyperadar_role_in(i.workspace_id, p_by), '') not in ('owner','admin') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if i.status <> 'pending' then return jsonb_build_object('ok', false, 'error', i.status); end if;
  update hyperadar_invitations set status = 'revoked' where id = i.id;
  perform hyperadar__audit(p_by, 'invite_revoke', 'workspace', i.workspace_id::text, null, jsonb_build_object('email', i.email));
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── Ρόλοι & αφαίρεση μελών ─────────────
create or replace function hyperadar_member_set_role(p_ws uuid, p_user uuid, p_role text, p_by uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare by_role text := hyperadar_role_in(p_ws, p_by); cur text := hyperadar_role_in(p_ws, p_user); kind text;
begin
  select w.kind into kind from hyperadar_workspaces w where w.id = p_ws;
  if p_role not in ('admin','member','viewer') then return jsonb_build_object('ok', false, 'error', 'bad_role'); end if;
  if kind = 'shared_basic' and p_role <> 'member' then return jsonb_build_object('ok', false, 'error', 'role_not_in_plan'); end if;
  if cur is null then return jsonb_build_object('ok', false, 'error', 'not_member'); end if;
  if cur = 'owner' then return jsonb_build_object('ok', false, 'error', 'owner_fixed'); end if;
  if by_role = 'owner' or (by_role = 'admin' and cur <> 'admin' and p_role <> 'admin') then
    update hyperadar_workspace_members set role = p_role where workspace_id = p_ws and user_id = p_user;
    perform hyperadar__audit(p_by, 'member_role', 'workspace', p_ws::text, jsonb_build_object('user', p_user, 'role', cur), jsonb_build_object('user', p_user, 'role', p_role));
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'forbidden');
end $$;
create or replace function hyperadar_member_remove(p_ws uuid, p_user uuid, p_by uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare by_role text := hyperadar_role_in(p_ws, p_by); cur text := hyperadar_role_in(p_ws, p_user);
begin
  if cur is null then return jsonb_build_object('ok', false, 'error', 'not_member'); end if;
  if cur = 'owner' then return jsonb_build_object('ok', false, 'error', 'owner_fixed'); end if;
  -- ο ίδιος μπορεί να φύγει· αλλιώς owner (όλους) ή admin (μόνο member/viewer)
  if p_user = p_by or by_role = 'owner' or (by_role = 'admin' and cur in ('member','viewer')) then
    update hyperadar_workspace_members set status = 'removed' where workspace_id = p_ws and user_id = p_user;
    delete from hyperadar_project_access a using hyperadar_projects p where a.project_id = p.id and p.account_id = p_ws and a.user_id = p_user;
    perform hyperadar__audit(p_by, 'member_remove', 'workspace', p_ws::text, jsonb_build_object('user', p_user, 'role', cur), null);
    return jsonb_build_object('ok', true);   -- οι έρευνές του ΜΕΝΟΥΝ στον χώρο (ανήκουν στον οργανισμό)
  end if;
  return jsonb_build_object('ok', false, 'error', 'forbidden');
end $$;
-- Περιορισμένη πρόσβαση σε project (Business)
create or replace function hyperadar_project_restrict(p_project uuid, p_users uuid[], p_by uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare p hyperadar_projects; by_role text;
begin
  select * into p from hyperadar_projects where id = p_project and deleted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  by_role := hyperadar_role_in(p.account_id, p_by);
  if coalesce(by_role, '') not in ('owner','admin') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_users is null then
    update hyperadar_projects set visibility = 'workspace' where id = p_project;
    delete from hyperadar_project_access where project_id = p_project;
  else
    update hyperadar_projects set visibility = 'restricted' where id = p_project;
    delete from hyperadar_project_access where project_id = p_project and not (user_id = any(p_users));
    insert into hyperadar_project_access(project_id, user_id, granted_by)
    select p_project, u, p_by from unnest(p_users) u where hyperadar_role_in(p.account_id, u) is not null on conflict do nothing;
  end if;
  perform hyperadar__audit(p_by, 'project_access', 'project', p_project::text, null, jsonb_build_object('users', p_users));
  return jsonb_build_object('ok', true);
end $$;
-- Οι χώροι ενός χρήστη (για επιλογή «πού τρέχει η έρευνα»)
create or replace function hyperadar_my_workspaces(p_user uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('workspace', w.id, 'name', w.name, 'kind', w.kind, 'role', m.role, 'owner', w.owner_user_id, 'payer', coalesce(w.payer_user_id, w.owner_user_id),
    'seats', w.seats, 'members', (select count(*) from hyperadar_workspace_members x where x.workspace_id = w.id and x.status = 'active')) order by w.created_at), '[]'::jsonb)
  from hyperadar_workspace_members m join hyperadar_workspaces w on w.id = m.workspace_id
  where m.user_id = p_user and m.status = 'active' and w.deleted_at is null
$$;

-- Μέλη + εκκρεμείς προσκλήσεις (ο server αποφασίζει ποιος τα βλέπει)
create or replace function hyperadar_ws_members(p_ws uuid, p_now timestamptz default now()) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'members', coalesce((select jsonb_agg(jsonb_build_object('user', m.user_id, 'email', u.email, 'role', m.role, 'since', m.created_at) order by m.created_at)
      from hyperadar_workspace_members m left join auth.users u on u.id = m.user_id where m.workspace_id = p_ws and m.status = 'active'), '[]'::jsonb),
    'invitations', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'role', i.role, 'expires_at', i.expires_at) order by i.created_at)
      from hyperadar_invitations i where i.workspace_id = p_ws and i.status = 'pending' and i.expires_at > p_now), '[]'::jsonb))
$$;

-- Ποιο χώρο αφορά μια πρόσκληση (για να βρει ο server τις θέσεις του πακέτου του κατόχου) — χωρίς να αποκαλύπτει τίποτα άλλο
create or replace function hyperadar_invite_peek(p_token_hash text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('workspace', i.workspace_id, 'payer', coalesce(w.payer_user_id, w.owner_user_id), 'status', i.status, 'role', i.role, 'name', w.name)
  from hyperadar_invitations i join hyperadar_workspaces w on w.id = i.workspace_id where i.token_hash = p_token_hash
$$;

do $$ declare f text; begin
  foreach f in array array['hyperadar_role_in(uuid,uuid)','hyperadar__audit(uuid,text,text,text,jsonb,jsonb)','hyperadar_workspace_create(uuid,text,text,integer,timestamptz)',
    'hyperadar_workspace_sync(uuid,text,integer)','hyperadar_invite(uuid,text,text,uuid,text,integer,integer,timestamptz)','hyperadar_invite_accept(text,uuid,text,integer,timestamptz)',
    'hyperadar_invite_revoke(uuid,uuid)','hyperadar_member_set_role(uuid,uuid,text,uuid)','hyperadar_member_remove(uuid,uuid,uuid)','hyperadar_project_restrict(uuid,uuid[],uuid)',
    'hyperadar_my_workspaces(uuid)','hyperadar_invite_peek(text)','hyperadar_ws_members(uuid,timestamptz)']
  loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
  -- hyperadar_can_read_study χρησιμοποιείται από RLS → πρέπει να εκτελείται από authenticated
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'grant execute on function hyperadar_can_read_study(uuid,uuid) to authenticated'; end if;
end $$;
