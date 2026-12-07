-- HYPERADAR 2027 — ROLLBACK της 006 (χώροι εργασίας). Σβήνει ΜΟΝΟ ό,τι πρόσθεσε η 006.
-- Τα μέλη/χώροι του 002 ΜΕΝΟΥΝ (πίνακες του 002)· χάνονται μόνο οι προσκλήσεις και οι περιορισμοί πρόσβασης σε projects.
drop policy if exists "studies readable" on hyperadar_studies;
create policy "studies readable" on hyperadar_studies for select to authenticated using (deleted_at is null and hyperadar_can_read(account_id));
drop policy if exists "projects readable" on hyperadar_projects;
create policy "projects readable" on hyperadar_projects for select to authenticated using (deleted_at is null and hyperadar_can_read(account_id));
drop function if exists hyperadar_ws_members(uuid, timestamptz);
drop function if exists hyperadar_invite_peek(text);
drop function if exists hyperadar_my_workspaces(uuid);
drop function if exists hyperadar_project_restrict(uuid, uuid[], uuid);
drop function if exists hyperadar_member_remove(uuid, uuid, uuid);
drop function if exists hyperadar_member_set_role(uuid, uuid, text, uuid);
drop function if exists hyperadar_invite_revoke(uuid, uuid);
drop function if exists hyperadar_invite_accept(text, uuid, text, integer, timestamptz);
drop function if exists hyperadar_invite(uuid, text, text, uuid, text, integer, integer, timestamptz);
drop function if exists hyperadar_workspace_sync(uuid, text, integer);
drop function if exists hyperadar_workspace_create(uuid, text, text, integer, timestamptz);
drop function if exists hyperadar__audit(uuid, text, text, text, jsonb, jsonb);
drop function if exists hyperadar_can_read_study(uuid, uuid);
drop function if exists hyperadar_role_in(uuid, uuid);
drop table if exists hyperadar_project_access;
alter table hyperadar_projects drop constraint if exists hyperadar_projects_visibility_check;
alter table hyperadar_projects drop column if exists visibility;
drop table if exists hyperadar_invitations;
drop index if exists hyperadar_workspaces_one_per_owner;
alter table hyperadar_workspaces drop column if exists payer_user_id;
alter table hyperadar_workspaces drop column if exists seats;
