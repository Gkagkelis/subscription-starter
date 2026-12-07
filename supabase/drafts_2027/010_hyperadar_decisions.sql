-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- HYPERADAR 2027 — Αποφάσεις ιδιοκτήτη 7/12 (D-039…D-043) · απαιτεί 002, 006, 007
-- ΚΑΤΑΣΤΑΣΗ: ΔΟΚΙΜΑΣΜΕΝΟ ΜΟΝΟ ΣΕ ΑΠΟΜΟΝΩΜΕΝΗ ΤΟΠΙΚΗ POSTGRES. ΔΕΝ ΕΧΕΙ ΕΦΑΡΜΟΣΤΕΙ ΣΤΗ LIVE ΒΑΣΗ.
--   • Εταιρικά αρχεία: + PDF / Word (.docx) / Excel (.xlsx) · όρια 4 MB / 50 αρχεία / 100 MB (εγκεκριμένα, ρυθμιζόμενα)
--   • Personas: δημιουργία δωρεάν αλλά με μηνιαίο όριο νέων Personas (Pro 20 · Business 60 · Enterprise κατά σύμβαση)
--   • Ουρά: 8 ταυτόχρονες εκτελέσεις (αρχική ρύθμιση ανάπτυξης — ρυθμιζόμενη)
-- ════════════════════════════════════════════════════════════════════════════════════════════════
alter table hyperadar_corporate_docs drop constraint if exists hyperadar_corporate_docs_kind_check;
alter table hyperadar_corporate_docs add constraint hyperadar_corporate_docs_kind_check check (kind in ('text','csv','markdown','json','pdf','docx','xlsx'));
insert into hyperadar_settings(key, value) values ('corporate_limits', '{"max_file_mb":4,"max_files":50,"max_total_mb":100,"status":"approved"}')
  on conflict (key) do update set value = excluded.value, updated_at = now();
insert into hyperadar_settings(key, value) values ('personas', '{"units":{"create":0,"message":1,"photo":3,"survey":2},"new_per_month":{"pro":20,"business":60},"survey_max_questions":30,"status":"approved"}')
  on conflict (key) do update set value = excluded.value, updated_at = now();

create table if not exists hyperadar_persona_creations (
  id bigserial primary key, account_id uuid not null references hyperadar_accounts(account_id), user_id uuid, key text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists hyperadar_persona_creations_acc on hyperadar_persona_creations(account_id, created_at);
alter table hyperadar_persona_creations enable row level security;

-- Θέση για νέα Persona μέσα στην περίοδο (κλείδωμα λογαριασμού → καμία υπέρβαση με ταυτόχρονα αιτήματα · ίδιο key = ίδια θέση)
create or replace function hyperadar_persona_slot(p_account uuid, p_user uuid, p_key text, p_limit integer, p_period_start timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare used integer;
begin
  perform hyperadar_ensure_account(p_account);
  perform 1 from hyperadar_accounts where account_id = p_account for update;
  if exists (select 1 from hyperadar_persona_creations where key = p_key) then
    return jsonb_build_object('ok', true, 'replay', true, 'used', (select count(*) from hyperadar_persona_creations where account_id = p_account and created_at >= p_period_start), 'limit', p_limit);
  end if;
  select count(*) into used from hyperadar_persona_creations where account_id = p_account and created_at >= p_period_start;
  if p_limit is not null and used >= p_limit then return jsonb_build_object('ok', false, 'error', 'persona_limit', 'used', used, 'limit', p_limit); end if;
  insert into hyperadar_persona_creations(account_id, user_id, key) values (p_account, p_user, p_key);
  return jsonb_build_object('ok', true, 'used', used + 1, 'limit', p_limit);
end $$;

-- Ουρά: 8 ταυτόχρονες (ήδη η προεπιλογή της 005) — καταγραφή ως εγκεκριμένη αρχική ρύθμιση
update hyperadar_settings set value = value || '{"global_max_running": 8, "approved": "2026-12-07"}'::jsonb, updated_at = now() where key = 'queue';

-- Studio (server, service role): ίδιος κανόνας με το RLS «studies readable», με ρητό χρήστη (αντί για auth.uid())
create or replace function hyperadar_can_read_study_for(p_user uuid, p_acc uuid, p_project uuid) returns boolean language sql stable security definer set search_path = public as $$
  select (p_acc = p_user or hyperadar_role_in(p_acc, p_user) is not null) and (
    p_project is null
    or p_acc = p_user
    or not exists (select 1 from hyperadar_projects p where p.id = p_project and p.visibility = 'restricted')
    or hyperadar_role_in(p_acc, p_user) in ('owner','admin')
    or exists (select 1 from hyperadar_project_access a where a.project_id = p_project and a.user_id = p_user))
$$;

do $$ declare f text; begin
  foreach f in array array['hyperadar_persona_slot(uuid, uuid, text, integer, timestamptz)', 'hyperadar_can_read_study_for(uuid, uuid, uuid)'] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on hyperadar_persona_creations from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on hyperadar_persona_creations from authenticated'; end if;
end $$;
