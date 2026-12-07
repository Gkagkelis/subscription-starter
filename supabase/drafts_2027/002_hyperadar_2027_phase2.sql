-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- HYPERADAR 2027 — Φάση 2: Credit Engine · My Hyperadar Studio · Κόστος AI · Audit log
-- Αντικαθιστά το σχέδιο 001 (δεν είχε εφαρμοστεί ποτέ).
--
-- ΚΑΤΑΣΤΑΣΗ: ΔΟΚΙΜΑΣΜΕΝΟ ΜΟΝΟ ΣΕ ΑΠΟΜΟΝΩΜΕΝΗ ΤΟΠΙΚΗ POSTGRES 17.6. ΔΕΝ ΕΧΕΙ ΕΦΑΡΜΟΣΤΕΙ ΣΤΗ LIVE ΒΑΣΗ.
-- Εφαρμογή στη live βάση ΜΟΝΟ με ρητή έγκριση του ιδιοκτήτη (και αφού υπάρξει αντίγραφο ασφαλείας).
--
-- Αρχές:
--  • Μόνο ΝΕΟΙ πίνακες/συναρτήσεις (prefix hyperadar_). Δεν αγγίζει hyperadar_credits, hyperadar_usage, app_metadata,
--    ούτε κανέναν πίνακα του Noraya. Αναστρέψιμο: 002_rollback.sql.
--  • Οι χρήστες ΔΙΑΒΑΖΟΥΝ μόνο ό,τι τους ανήκει (RLS). ΟΛΕΣ οι εγγραφές γίνονται από τον server (service role)
--    μέσω των συναρτήσεων παρακάτω — καμία συνάρτηση χρέωσης δεν εκτελείται από anon/authenticated.
--  • Credit Engine = ΛΟΓΙΣΤΗΡΙΟ, όχι απλό balance: κάθε πίστωση είναι «παρτίδα» (lot) με δική της λήξη·
--    κάθε κίνηση (πίστωση, δέσμευση, χρέωση, αποδέσμευση, λήξη, επιστροφή, διόρθωση) είναι γραμμή.
--    Υπόλοιπο παρτίδας = άθροισμα γραμμών της — ΠΟΤΕ αρνητικό (έλεγχος μέσα σε κλείδωμα λογαριασμού
--    ΚΑΙ trigger ασφαλείας στη βάση).
-- ════════════════════════════════════════════════════════════════════════════════════════════════

-- ─────────────── 1. Κατάλογος πακέτων με εκδόσεις + ρυθμίσεις (πηγή δικαιωμάτων· οι τιμές χρέωσης ζουν στο Polar) ───────────────
create table if not exists hyperadar_plan_versions (
  plan_id        text not null,
  version        text not null,
  def            jsonb not null,                -- ακριβώς το PlanDef του lib/hyperadar/plans2027.ts
  status         text not null default 'draft' check (status in ('draft','verified','published','retired')),
  polar          jsonb,                         -- { product_id, price_id, amount_cents, tax_behavior, checked_at }
  published_at   timestamptz, published_by uuid,
  created_at     timestamptz not null default now(),
  primary key (plan_id, version)
);
create table if not exists hyperadar_settings (  -- launch_date, όρια αναζητήσεων, feature flags (μόνο admin γράφει)
  key text primary key, value jsonb not null, updated_at timestamptz not null default now(), updated_by uuid
);

-- ─────────────── 2. Λογαριασμοί & εταιρικοί χώροι ───────────────
create table if not exists hyperadar_workspaces (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  owner_user_id  uuid not null,
  kind           text not null default 'personal' check (kind in ('personal','shared_basic','company')),
  created_at     timestamptz not null default now(),
  deleted_at     timestamptz
);
create table if not exists hyperadar_workspace_members (
  workspace_id   uuid not null references hyperadar_workspaces(id) on delete cascade,
  user_id        uuid not null,
  role           text not null default 'member' check (role in ('owner','admin','member','viewer')),
  status         text not null default 'active' check (status in ('invited','active','removed')),
  invited_by     uuid, created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
-- Γραμμή-κλειδαριά ανά λογαριασμό: όλα τα ταυτόχρονα αιτήματα χρέωσης του ίδιου λογαριασμού περνούν ένα-ένα.
create table if not exists hyperadar_accounts (
  account_id     uuid primary key,              -- user_id (ατομικός) ή workspace_id (εταιρικός)
  account_kind   text not null check (account_kind in ('user','workspace')),
  created_at     timestamptz not null default now()
);

-- ─────────────── 3. Δικαιώματα (ποιο πακέτο, ποια έκδοση, από πότε έως πότε) ───────────────
create table if not exists hyperadar_entitlements (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references hyperadar_accounts(account_id),
  plan_id        text not null, plan_version text not null,
  family         text not null check (family in ('prepaid','subscription','enterprise','legacy')),
  status         text not null default 'active' check (status in ('active','past_due','cancelled','expired','refunded')),
  source         text not null check (source in ('polar_order','polar_subscription','admin','legacy_import','promo')),
  source_ref     text not null,                 -- ΜΟΝΑΔΙΚΟ ανά πηγή → ίδιο webhook δύο φορές = ένα δικαίωμα
  starts_at      timestamptz not null default now(),
  ends_at        timestamptz,                   -- προπληρωμένα: +30 ημ. · συνδρομή: τέλος περιόδου · null = αόριστο
  period_start   timestamptz, period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  meta           jsonb not null default '{}',
  created_at     timestamptz not null default now(),
  unique (source, source_ref)
);
create index if not exists hyperadar_entitlements_account on hyperadar_entitlements(account_id, status);

-- ─────────────── 4. CREDIT ENGINE ───────────────
-- Κουβάδες (τι «νόμισμα» είναι η παρτίδα):
--   credits: month (μηνιαία συνδρομής) · extra (αγορασμένα extra, 12 μήνες) · legacy (πιστώσεις έκδοσης 2026.1)
--   δικαιώματα προπληρωμένων: grant_quick · grant_basic · grant_plus (1 μονάδα = 1 έρευνα του τύπου)
--   μηνύματα: advisor (μηνιαίο κοινό Advisor/Personas) · advisor_study (ανά Plus έρευνα — scope_study)
--   αναλύσεις: comparison · strategic (μηνιαίες)
create table if not exists hyperadar_lots (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references hyperadar_accounts(account_id),
  entitlement_id uuid references hyperadar_entitlements(id),
  bucket         text not null check (bucket in ('month','extra','legacy','grant_quick','grant_basic','grant_plus',
                   'advisor','advisor_study','comparison','strategic')),
  amount         integer not null check (amount > 0),
  expires_at     timestamptz,                   -- null = δεν λήγει (π.χ. extra Early Access — απόφαση D-016)
  scope_study    uuid,                          -- advisor_study: μόνο για αυτή την έρευνα
  source_key     text not null unique,          -- idempotency: polar:<order>:basic · period:<ent>:<YYYY-MM-DD> · legacy:…
  note           text,
  created_at     timestamptz not null default now()
);
create index if not exists hyperadar_lots_account on hyperadar_lots(account_id, bucket, expires_at);

create table if not exists hyperadar_holds (   -- μία «δέσμευση» ανά χρεώσιμη ενέργεια
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references hyperadar_accounts(account_id),
  idempotency_key text not null unique,         -- run:<study> · msg:<thread>:<n> … → retry = καμία νέα χρέωση
  amount         integer not null check (amount > 0),
  status         text not null default 'held' check (status in ('held','captured','released','refunded')),
  purpose        text not null default 'run',   -- run / ab / advisor_msg / comparison / strategic
  study_id       uuid,
  meta           jsonb not null default '{}',
  created_at     timestamptz not null default now(),
  settled_at     timestamptz
);
create index if not exists hyperadar_holds_status on hyperadar_holds(status, created_at);

create table if not exists hyperadar_ledger (
  id             bigserial primary key,
  account_id     uuid not null references hyperadar_accounts(account_id),
  lot_id         uuid references hyperadar_lots(id),     -- null μόνο στη γραμμή capture (σήμα, μηδενικό ποσό)
  hold_id        uuid references hyperadar_holds(id),
  kind           text not null check (kind in ('credit','hold','capture','release','expire','refund','adjust')),
  delta          integer not null,
  idempotency_key text not null unique,
  note           text, actor uuid,
  created_at     timestamptz not null default now()
);
create index if not exists hyperadar_ledger_lot on hyperadar_ledger(lot_id);
create index if not exists hyperadar_ledger_account on hyperadar_ledger(account_id, created_at);

-- Δίχτυ ασφαλείας: καμία παρτίδα δεν πάει ποτέ κάτω από το μηδέν, ό,τι κι αν κάνει ο κώδικας.
create or replace function hyperadar_lot_guard() returns trigger language plpgsql as $$
declare v integer;
begin
  if new.lot_id is null then return new; end if;
  select coalesce(sum(delta), 0) into v from hyperadar_ledger where lot_id = new.lot_id;
  if v < 0 then raise exception 'hyperadar: αρνητικό υπόλοιπο παρτίδας % (%)', new.lot_id, v; end if;
  return new;
end $$;
drop trigger if exists hyperadar_lot_guard on hyperadar_ledger;
create constraint trigger hyperadar_lot_guard after insert on hyperadar_ledger
  deferrable initially immediate for each row execute function hyperadar_lot_guard();

-- Το λογιστήριο είναι μόνο-προσθήκη: καμία γραμμή δεν αλλάζει ή σβήνεται (ούτε από λάθος).
create or replace function hyperadar_ledger_append_only() returns trigger language plpgsql as $$
begin raise exception 'hyperadar_ledger: μόνο προσθήκη γραμμών επιτρέπεται'; end $$;
drop trigger if exists hyperadar_ledger_append_only on hyperadar_ledger;
create trigger hyperadar_ledger_append_only before update or delete on hyperadar_ledger
  for each row execute function hyperadar_ledger_append_only();

-- ─────────────── 5. My Hyperadar Studio ───────────────
create table if not exists hyperadar_projects (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null, name text not null, description text, created_by uuid not null,
  created_at timestamptz not null default now(), deleted_at timestamptz
);
create table if not exists hyperadar_folders (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null, parent_id uuid references hyperadar_folders(id) on delete cascade,
  name text not null, created_by uuid not null, created_at timestamptz not null default now(), deleted_at timestamptz
);
create table if not exists hyperadar_saved_audiences (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null, name text not null, sample jsonb not null, created_by uuid not null,
  created_at timestamptz not null default now(), deleted_at timestamptz
);
create table if not exists hyperadar_studies (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null,
  created_by     uuid not null,
  project_id     uuid references hyperadar_projects(id), folder_id uuid references hyperadar_folders(id),
  title          text not null,
  status         text not null default 'draft' check (status in ('draft','running','completed','failed')),
  research_type  text check (research_type in ('quick','basic','plus','deep','strategic')),
  plan_id text, plan_version text, engine_version text,
  brief          text, goal text,               -- αρχικό αίτημα ΑΥΤΟΥΣΙΟ
  sample         jsonb,                         -- κοινό, φίλτρα, περιοχή, n
  questionnaire  jsonb,                         -- ερωτήσεις όπως εκτελέστηκαν
  results        jsonb,                         -- ό,τι είδε ο πελάτης — μία αλήθεια για dashboard/PDF/CSV/AI
  insights       jsonb,                         -- αποθηκευμένα → η επαναπροβολή δεν ξανακαλεί AI
  qc             jsonb,                         -- εσωτερική αναφορά ελέγχου ποιότητας
  microdata_path text,                          -- συνθετικά προφίλ ΤΗΣ ΕΚΤΕΛΕΣΗΣ (Storage) — όχι αναπαραγωγή εκ των υστέρων
  hold_id        uuid references hyperadar_holds(id),
  cost_usd       numeric(10,5),                 -- άθροισμα από hyperadar_ai_costs (μόνο admin)
  created_at     timestamptz not null default now(), completed_at timestamptz,
  retention_until timestamptz,                  -- null = όσο είναι ενεργή η συνδρομή (υπολογίζεται ξανά στη λήξη της)
  delete_notice_sent_at timestamptz,
  deleted_at     timestamptz                    -- soft delete → οριστική διαγραφή από job μετά από ειδοποίηση
);
create index if not exists hyperadar_studies_account on hyperadar_studies(account_id, deleted_at, created_at desc);
create table if not exists hyperadar_threads (           -- Advisor & Personas (Φάση 3–4)
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references hyperadar_studies(id) on delete cascade,
  kind text not null check (kind in ('advisor','persona','strategic','comparison')),
  persona jsonb, created_by uuid not null, created_at timestamptz not null default now()
);
create table if not exists hyperadar_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references hyperadar_threads(id) on delete cascade,
  role text not null check (role in ('user','assistant','report')),
  content text not null, hold_id uuid references hyperadar_holds(id), created_at timestamptz not null default now()
);

-- ─────────────── 6. Κόστος AI (από τον υπάρχοντα μετρητή meter.ts — καμία νέα κλήση) ───────────────
create table if not exists hyperadar_ai_costs (
  id bigserial primary key,
  study_id uuid, account_id uuid, user_id uuid, plan_id text,   -- πακέτο τη στιγμή της κλήσης → κόστος ανά πακέτο/πελάτη
  provider text not null default 'openai',
  op text not null,                             -- ενέργεια του server: run / deep_start / deep_chunk / advise / persona_* / insights / strategic …
  category text not null default 'other' check (category in ('research','design','import','insights','advisor','personas','strategic','other')),
  kind text, model text,
  tok_in integer not null default 0, tok_cached integer not null default 0, tok_out integer not null default 0,
  web integer not null default 0, images integer not null default 0,
  usd numeric(10,6) not null default 0,         -- = ΜΕΤΡΗΜΕΝΗ χρήση (από την απάντηση του παρόχου) × επίσημος τιμοκατάλογος (price_ref)
  usd_web numeric(10,6) not null default 0,     -- μέρος του usd που αφορά αναζητήσεις (τέλος ανά κλήση)
  usd_images numeric(10,6) not null default 0,  -- μέρος του usd που αφορά εικόνες
  basis text not null default 'measured_usage' check (basis in ('measured_usage','estimated')),  -- estimated = άγνωστο μοντέλο/λείπει η χρήση
  request_ok boolean not null default true,     -- false = το αίτημα του πελάτη απέτυχε (κόστος αποτυχημένων εκτελέσεων)
  price_ref text, ms integer, created_at timestamptz not null default now()
);
create index if not exists hyperadar_ai_costs_when on hyperadar_ai_costs(created_at);
create index if not exists hyperadar_ai_costs_study on hyperadar_ai_costs(study_id);

-- ─────────────── 7. Audit log (κάθε διαχειριστική/χρηματική μεταβολή) ───────────────
create table if not exists hyperadar_audit_log (
  id bigserial primary key, actor_user_id uuid, action text not null, entity text not null, entity_id text,
  before jsonb, after jsonb, created_at timestamptz not null default now()
);

-- ════════════════════════════════════ RLS ════════════════════════════════════
alter table hyperadar_plan_versions enable row level security;
alter table hyperadar_settings enable row level security;
alter table hyperadar_workspaces enable row level security;
alter table hyperadar_workspace_members enable row level security;
alter table hyperadar_accounts enable row level security;
alter table hyperadar_entitlements enable row level security;
alter table hyperadar_lots enable row level security;
alter table hyperadar_holds enable row level security;
alter table hyperadar_ledger enable row level security;
alter table hyperadar_projects enable row level security;
alter table hyperadar_folders enable row level security;
alter table hyperadar_saved_audiences enable row level security;
alter table hyperadar_studies enable row level security;
alter table hyperadar_threads enable row level security;
alter table hyperadar_messages enable row level security;
alter table hyperadar_ai_costs enable row level security;
alter table hyperadar_audit_log enable row level security;

create or replace function hyperadar_can_read(acc uuid) returns boolean language sql stable security definer
set search_path = public as $$
  select acc = auth.uid() or exists (
    select 1 from hyperadar_workspace_members m join hyperadar_workspaces w on w.id = m.workspace_id
    where m.workspace_id = acc and m.user_id = auth.uid() and m.status = 'active' and w.deleted_at is null)
$$;
drop policy if exists "studies readable" on hyperadar_studies;
create policy "studies readable" on hyperadar_studies for select to authenticated using (deleted_at is null and hyperadar_can_read(account_id));
drop policy if exists "projects readable" on hyperadar_projects;
create policy "projects readable" on hyperadar_projects for select to authenticated using (deleted_at is null and hyperadar_can_read(account_id));
drop policy if exists "folders readable" on hyperadar_folders;
create policy "folders readable" on hyperadar_folders for select to authenticated using (deleted_at is null and hyperadar_can_read(account_id));
drop policy if exists "audiences readable" on hyperadar_saved_audiences;
create policy "audiences readable" on hyperadar_saved_audiences for select to authenticated using (deleted_at is null and hyperadar_can_read(account_id));
drop policy if exists "entitlements readable" on hyperadar_entitlements;
create policy "entitlements readable" on hyperadar_entitlements for select to authenticated using (hyperadar_can_read(account_id));
drop policy if exists "lots readable" on hyperadar_lots;
create policy "lots readable" on hyperadar_lots for select to authenticated using (hyperadar_can_read(account_id));
drop policy if exists "ledger readable" on hyperadar_ledger;
create policy "ledger readable" on hyperadar_ledger for select to authenticated using (hyperadar_can_read(account_id));
drop policy if exists "holds readable" on hyperadar_holds;
create policy "holds readable" on hyperadar_holds for select to authenticated using (hyperadar_can_read(account_id));
drop policy if exists "members readable" on hyperadar_workspace_members;
create policy "members readable" on hyperadar_workspace_members for select to authenticated using (user_id = auth.uid() or hyperadar_can_read(workspace_id));
drop policy if exists "workspaces readable" on hyperadar_workspaces;
create policy "workspaces readable" on hyperadar_workspaces for select to authenticated using (deleted_at is null and hyperadar_can_read(id));
drop policy if exists "threads readable" on hyperadar_threads;
create policy "threads readable" on hyperadar_threads for select to authenticated using (exists (select 1 from hyperadar_studies s where s.id = study_id and s.deleted_at is null and hyperadar_can_read(s.account_id)));
drop policy if exists "messages readable" on hyperadar_messages;
create policy "messages readable" on hyperadar_messages for select to authenticated using (exists (select 1 from hyperadar_threads t join hyperadar_studies s on s.id = t.study_id where t.id = thread_id and s.deleted_at is null and hyperadar_can_read(s.account_id)));
drop policy if exists "plans public" on hyperadar_plan_versions;
create policy "plans public" on hyperadar_plan_versions for select using (status = 'published');
-- accounts / settings / ai_costs / audit_log: καμία policy → μόνο service role (ο πελάτης ΔΕΝ βλέπει κόστος AI)
-- Στήλες που ο πελάτης ΔΕΝ βλέπει ούτε στις δικές του έρευνες: εσωτερικός έλεγχος ποιότητας, κόστος AI, κωδικός δέσμευσης.
-- (Το RLS φιλτράρει γραμμές· οι στήλες κλειδώνονται με δικαιώματα στήλης.)
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke select on hyperadar_studies from authenticated';
    execute 'grant select (id, account_id, created_by, project_id, folder_id, title, status, research_type, plan_id, plan_version, engine_version, brief, goal, sample, questionnaire, results, insights, microdata_path, created_at, completed_at, retention_until, delete_notice_sent_at, deleted_at) on hyperadar_studies to authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on hyperadar_studies from anon'; end if;
end $$;

-- ════════════════════════════════════ ΣΥΝΑΡΤΗΣΕΙΣ CREDIT ENGINE ════════════════════════════════════
-- Όλες: security definer, σταθερό search_path, εκτελούνται ΜΟΝΟ από service_role (βλ. revoke/grant στο τέλος).

create or replace function hyperadar_ensure_account(p_account uuid, p_kind text default 'user') returns void
language sql security definer set search_path = public as $$
  insert into hyperadar_accounts(account_id, account_kind) values (p_account, p_kind) on conflict (account_id) do nothing
$$;

-- Δικαίωμα (πακέτο) — idempotent ανά (source, source_ref): το ίδιο webhook δύο φορές = ένα δικαίωμα
create or replace function hyperadar_entitle(p_account uuid, p_plan text, p_version text, p_family text, p_source text,
  p_source_ref text, p_starts timestamptz, p_ends timestamptz, p_meta jsonb default '{}', p_kind text default 'user')
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  perform hyperadar_ensure_account(p_account, p_kind);
  select id into v from hyperadar_entitlements where source = p_source and source_ref = p_source_ref;
  if v is not null then return v; end if;
  insert into hyperadar_entitlements(account_id, plan_id, plan_version, family, source, source_ref, starts_at, ends_at, meta)
  values (p_account, p_plan, p_version, p_family, p_source, p_source_ref, coalesce(p_starts, now()), p_ends, coalesce(p_meta, '{}'))
  on conflict (source, source_ref) do nothing returning id into v;
  if v is null then select id into v from hyperadar_entitlements where source = p_source and source_ref = p_source_ref; end if;
  return v;
end $$;

-- Πίστωση = νέα παρτίδα με δική της λήξη (ΠΟΤΕ παράταση παλιότερων). Idempotent ανά source_key.
create or replace function hyperadar_grant(p_account uuid, p_bucket text, p_amount integer, p_expires timestamptz,
  p_key text, p_entitlement uuid default null, p_scope_study uuid default null, p_note text default null,
  p_kind text default 'user', p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'hyperadar_grant: ποσό πρέπει να είναι θετικό'; end if;
  perform hyperadar_ensure_account(p_account, p_kind);
  perform 1 from hyperadar_accounts where account_id = p_account for update;
  select id into v from hyperadar_lots where source_key = p_key;
  if v is not null then return v; end if;
  insert into hyperadar_lots(account_id, entitlement_id, bucket, amount, expires_at, scope_study, source_key, note)
  values (p_account, p_entitlement, p_bucket, p_amount, p_expires, p_scope_study, p_key, p_note) returning id into v;
  insert into hyperadar_ledger(account_id, lot_id, kind, delta, idempotency_key, note, actor)
  values (p_account, v, 'credit', p_amount, 'credit:' || p_key, p_note, p_actor);
  return v;
end $$;

-- Ζωντανό υπόλοιπο ανά παρτίδα (μόνο όσες δεν έχουν λήξει και έχουν κάτι μέσα)
create or replace function hyperadar_balances(p_account uuid, p_now timestamptz default now())
returns table(lot_id uuid, bucket text, remaining integer, expires_at timestamptz, scope_study uuid, entitlement_id uuid)
language sql stable security definer set search_path = public as $$
  select l.id, l.bucket, coalesce(sum(g.delta), 0)::int, l.expires_at, l.scope_study, l.entitlement_id
  from hyperadar_lots l left join hyperadar_ledger g on g.lot_id = l.id
  where l.account_id = p_account and (l.expires_at is null or l.expires_at > p_now)
  group by l.id
  having coalesce(sum(g.delta), 0) > 0
  order by l.expires_at asc nulls last, l.created_at
$$;

-- ΔΕΣΜΕΥΣΗ πριν από κάθε χρεώσιμη ενέργεια.
--  • Ίδιο κλειδί → ίδια δέσμευση (retry/διπλό κλικ = καμία νέα χρέωση).
--  • Κλείδωμα λογαριασμού → ταυτόχρονα αιτήματα περνούν ένα-ένα, άρα δεν μπορούν να ξεπεράσουν το υπόλοιπο.
--  • Παίρνει πρώτα ό,τι λήγει νωρίτερα (μετά με τη σειρά των κουβάδων που δίνει ο κώδικας).
--  • Αν δεν φτάνει: ΤΙΠΟΤΑ δεν γράφεται· επιστρέφει πόσα υπάρχουν.
create or replace function hyperadar_hold(p_account uuid, p_buckets text[], p_amount integer, p_key text,
  p_study uuid default null, p_purpose text default 'run', p_scope_study uuid default null,
  p_now timestamptz default now(), p_meta jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare h hyperadar_holds; avail integer := 0; need integer := p_amount; take integer; r record; i integer := 0;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'hyperadar_hold: ποσό πρέπει να είναι θετικό'; end if;
  select * into h from hyperadar_holds where idempotency_key = p_key;
  if found then return jsonb_build_object('ok', true, 'hold_id', h.id, 'status', h.status, 'amount', h.amount, 'replay', true); end if;
  perform hyperadar_ensure_account(p_account);
  perform 1 from hyperadar_accounts where account_id = p_account for update;
  select * into h from hyperadar_holds where idempotency_key = p_key;       -- ξανά, μέσα στο κλείδωμα
  if found then return jsonb_build_object('ok', true, 'hold_id', h.id, 'status', h.status, 'amount', h.amount, 'replay', true); end if;
  select coalesce(sum(b.remaining), 0) into avail from hyperadar_balances(p_account, p_now) b
   where b.bucket = any(p_buckets) and (b.scope_study is null or b.scope_study = p_scope_study);
  if avail < p_amount then
    return jsonb_build_object('ok', false, 'error', 'insufficient', 'available', avail, 'needed', p_amount);
  end if;
  insert into hyperadar_holds(account_id, idempotency_key, amount, purpose, study_id, meta, created_at)
  values (p_account, p_key, p_amount, p_purpose, p_study, coalesce(p_meta, '{}'), p_now) returning * into h;
  for r in
    select b.lot_id, b.remaining from hyperadar_balances(p_account, p_now) b
    where b.bucket = any(p_buckets) and (b.scope_study is null or b.scope_study = p_scope_study)
    order by b.expires_at asc nulls last, array_position(p_buckets, b.bucket), b.lot_id
  loop
    exit when need <= 0;
    take := least(need, r.remaining);
    i := i + 1;
    insert into hyperadar_ledger(account_id, lot_id, hold_id, kind, delta, idempotency_key, created_at)
    values (p_account, r.lot_id, h.id, 'hold', -take, 'hold:' || p_key || ':' || i, p_now);
    need := need - take;
  end loop;
  return jsonb_build_object('ok', true, 'hold_id', h.id, 'status', 'held', 'amount', p_amount, 'replay', false);
end $$;

-- ΟΡΙΣΤΙΚΗ ΧΡΕΩΣΗ — μόνο μετά από επιτυχή ολοκλήρωση. Idempotent.
create or replace function hyperadar_capture(p_hold uuid, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare h hyperadar_holds;
begin
  select * into h from hyperadar_holds where id = p_hold for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if h.status = 'captured' then return jsonb_build_object('ok', true, 'status', 'captured', 'replay', true); end if;
  if h.status <> 'held' then return jsonb_build_object('ok', false, 'error', 'not_held', 'status', h.status); end if;
  update hyperadar_holds set status = 'captured', settled_at = p_now where id = p_hold;
  insert into hyperadar_ledger(account_id, hold_id, kind, delta, idempotency_key, created_at)
  values (h.account_id, p_hold, 'capture', 0, 'capture:' || p_hold, p_now);
  return jsonb_build_object('ok', true, 'status', 'captured', 'replay', false);
end $$;

-- Επιστροφή των γραμμών μιας δέσμευσης στις ίδιες παρτίδες (κοινή λογική release/refund)
create or replace function hyperadar__give_back(h hyperadar_holds, p_kind text, p_now timestamptz, p_note text, p_actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select lot_id, -delta as amt, idempotency_key from hyperadar_ledger where hold_id = h.id and kind = 'hold' loop
    insert into hyperadar_ledger(account_id, lot_id, hold_id, kind, delta, idempotency_key, note, actor, created_at)
    values (h.account_id, r.lot_id, h.id, p_kind, r.amt, p_kind || ':' || r.idempotency_key, p_note, p_actor, p_now);
  end loop;
end $$;

-- ΑΠΟΔΕΣΜΕΥΣΗ σε τεχνική αποτυχία — τα credits επιστρέφουν. Idempotent.
create or replace function hyperadar_release(p_hold uuid, p_reason text default null, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare h hyperadar_holds;
begin
  select * into h from hyperadar_holds where id = p_hold for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if h.status = 'released' then return jsonb_build_object('ok', true, 'status', 'released', 'replay', true); end if;
  if h.status <> 'held' then return jsonb_build_object('ok', false, 'error', 'not_held', 'status', h.status); end if;
  perform 1 from hyperadar_accounts where account_id = h.account_id for update;
  perform hyperadar__give_back(h, 'release', p_now, p_reason, null);
  update hyperadar_holds set status = 'released', settled_at = p_now, meta = meta || jsonb_build_object('release_reason', p_reason) where id = p_hold;
  return jsonb_build_object('ok', true, 'status', 'released', 'amount', h.amount, 'replay', false);
end $$;

-- ΕΠΙΣΤΡΟΦΗ μετά από χρέωση (admin / λάθος που βρέθηκε αργότερα) — με audit log. Idempotent.
create or replace function hyperadar_refund(p_hold uuid, p_actor uuid, p_reason text, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare h hyperadar_holds;
begin
  select * into h from hyperadar_holds where id = p_hold for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if h.status = 'refunded' then return jsonb_build_object('ok', true, 'status', 'refunded', 'replay', true); end if;
  if h.status <> 'captured' then return jsonb_build_object('ok', false, 'error', 'not_captured', 'status', h.status); end if;
  perform 1 from hyperadar_accounts where account_id = h.account_id for update;
  perform hyperadar__give_back(h, 'refund', p_now, p_reason, p_actor);
  update hyperadar_holds set status = 'refunded', settled_at = p_now, meta = meta || jsonb_build_object('refund_reason', p_reason) where id = p_hold;
  insert into hyperadar_audit_log(actor_user_id, action, entity, entity_id, before, after)
  values (p_actor, 'refund', 'hold', p_hold::text, jsonb_build_object('status', 'captured'), jsonb_build_object('status', 'refunded', 'amount', h.amount, 'reason', p_reason));
  return jsonb_build_object('ok', true, 'status', 'refunded', 'amount', h.amount, 'replay', false);
end $$;

-- ΔΙΟΡΘΩΣΗ από admin (±) — πάντα με audit log. Θετική = νέα παρτίδα· αρνητική = αφαίρεση από τις παρτίδες (ποτέ κάτω από 0).
create or replace function hyperadar_adjust(p_account uuid, p_bucket text, p_delta integer, p_key text, p_actor uuid,
  p_note text, p_expires timestamptz default null, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid; need integer; take integer; r record; i integer := 0; avail integer;
begin
  if p_actor is null then raise exception 'hyperadar_adjust: χρειάζεται ταυτότητα διαχειριστή'; end if;
  if exists (select 1 from hyperadar_ledger where idempotency_key like 'adjust:' || p_key || '%') or exists (select 1 from hyperadar_lots where source_key = 'adjust:' || p_key) then
    return jsonb_build_object('ok', true, 'replay', true);
  end if;
  perform hyperadar_ensure_account(p_account);
  perform 1 from hyperadar_accounts where account_id = p_account for update;
  if p_delta > 0 then
    v := hyperadar_grant(p_account, p_bucket, p_delta, p_expires, 'adjust:' || p_key, null, null, p_note, 'user', p_actor);
  elsif p_delta < 0 then
    need := -p_delta;
    select coalesce(sum(remaining), 0) into avail from hyperadar_balances(p_account, p_now) where bucket = p_bucket;
    if avail < need then return jsonb_build_object('ok', false, 'error', 'insufficient', 'available', avail); end if;
    for r in select lot_id, remaining from hyperadar_balances(p_account, p_now) where bucket = p_bucket loop
      exit when need <= 0;
      take := least(need, r.remaining); i := i + 1;
      insert into hyperadar_ledger(account_id, lot_id, kind, delta, idempotency_key, note, actor, created_at)
      values (p_account, r.lot_id, 'adjust', -take, 'adjust:' || p_key || ':' || i, p_note, p_actor, p_now);
      need := need - take;
    end loop;
  else
    return jsonb_build_object('ok', false, 'error', 'zero');
  end if;
  insert into hyperadar_audit_log(actor_user_id, action, entity, entity_id, after)
  values (p_actor, 'adjust', 'account', p_account::text, jsonb_build_object('bucket', p_bucket, 'delta', p_delta, 'note', p_note, 'key', p_key));
  return jsonb_build_object('ok', true, 'replay', false);
end $$;

-- ΛΗΞΗ: καταγράφει ως γραμμή 'expire' ό,τι έμεινε σε παρτίδες που έληξαν (το υπόλοιπο ήδη δεν μετράει· εδώ μόνο ιστορικό).
create or replace function hyperadar_expire_lots(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in
    select l.id, l.account_id, coalesce(sum(g.delta), 0)::int as rem from hyperadar_lots l
    left join hyperadar_ledger g on g.lot_id = l.id
    where l.expires_at is not null and l.expires_at <= p_now
    group by l.id having coalesce(sum(g.delta), 0) > 0
  loop
    insert into hyperadar_ledger(account_id, lot_id, kind, delta, idempotency_key, created_at)
    values (r.account_id, r.id, 'expire', -r.rem, 'expire:' || r.id, p_now) on conflict (idempotency_key) do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Δεσμεύσεις που «ξεχάστηκαν» (π.χ. ο server έπεσε) → αυτόματη αποδέσμευση. ΠΟΤΕ έρευνα σε εξέλιξη:
--  • δέσμευση συνδεδεμένη με έρευνα που τρέχει: μόνο μετά από p_run_after (4 ώρες > τη μέγιστη ζωή του job βαθιάς έρευνας = 3 ώρες,
--    άρα η έρευνα δεν μπορεί πια να ολοκληρωθεί)· ολοκληρωμένη έρευνα δεν αγγίζεται ποτέ
--  • δέσμευση χωρίς έρευνα (π.χ. μήνυμα Advisor — ολοκληρώνεται μέσα σε ένα αίτημα ≤60″): μετά από p_other_after (30′)
create or replace function hyperadar_release_stale(p_run_after interval default interval '4 hours', p_other_after interval default interval '30 minutes', p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in
    select h.id from hyperadar_holds h
    left join lateral (select s.status from hyperadar_studies s where s.hold_id = h.id or s.id = h.study_id limit 1) s on true
    where h.status = 'held'
      and coalesce(s.status, '') <> 'completed'
      and h.created_at < p_now - case when s.status is not null or h.study_id is not null or h.purpose in ('run','ab') then p_run_after else p_other_after end
    order by h.created_at limit 500
  loop
    perform hyperadar_release(r.id, 'stale_auto_release', p_now); n := n + 1;
    update hyperadar_studies set status = 'failed', qc = coalesce(qc, '{}') || jsonb_build_object('fail_reason', 'stale_auto_release')
    where hold_id = r.id and status = 'running';
  end loop;
  return n;
end $$;

-- ════════════════════════════════════ ΣΥΝΑΡΤΗΣΕΙΣ STUDIO ════════════════════════════════════
create or replace function hyperadar_study_create(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  insert into hyperadar_studies(account_id, created_by, project_id, folder_id, title, status, research_type, plan_id, plan_version,
    engine_version, brief, goal, sample, questionnaire, hold_id)
  values ((p->>'account_id')::uuid, (p->>'created_by')::uuid, nullif(p->>'project_id','')::uuid, nullif(p->>'folder_id','')::uuid,
    coalesce(nullif(p->>'title',''), 'Έρευνα χωρίς τίτλο'), 'running', p->>'research_type', p->>'plan_id', p->>'plan_version',
    p->>'engine_version', p->>'brief', p->>'goal', p->'sample', p->'questionnaire', nullif(p->>'hold_id','')::uuid)
  returning id into v;
  -- η δέσμευση «ξέρει» την έρευνά της (για να μην αποδεσμευτεί ποτέ όσο η έρευνα τρέχει)
  update hyperadar_holds set study_id = v where id = nullif(p->>'hold_id','')::uuid and study_id is null;
  return v;
end $$;

-- Ολοκλήρωση: αποθήκευση ΟΛΩΝ των αποτελεσμάτων + χρέωση της δέσμευσης στην ΙΔΙΑ συναλλαγή (ή γίνονται και τα δύο ή κανένα).
create or replace function hyperadar_study_complete(p_study uuid, p jsonb, p_retention_until timestamptz, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare s hyperadar_studies; cap jsonb := null;
begin
  select * into s from hyperadar_studies where id = p_study for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if s.status = 'completed' then return jsonb_build_object('ok', true, 'replay', true); end if;
  update hyperadar_studies set status = 'completed', results = p->'results', insights = p->'insights', qc = p->'qc',
    microdata_path = coalesce(p->>'microdata_path', microdata_path), completed_at = p_now, retention_until = p_retention_until
  where id = p_study;
  if s.hold_id is not null then cap := hyperadar_capture(s.hold_id, p_now); end if;
  return jsonb_build_object('ok', true, 'replay', false, 'capture', cap);
end $$;

-- Αποτυχία: η έρευνα σημειώνεται failed και η δέσμευση επιστρέφει (καμία χρέωση για αποτυχημένη έρευνα).
create or replace function hyperadar_study_fail(p_study uuid, p_reason text, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare s hyperadar_studies; rel jsonb := null;
begin
  select * into s from hyperadar_studies where id = p_study for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if s.status = 'completed' then return jsonb_build_object('ok', false, 'error', 'already_completed'); end if;
  update hyperadar_studies set status = 'failed', qc = coalesce(qc, '{}') || jsonb_build_object('fail_reason', p_reason) where id = p_study;
  if s.hold_id is not null then rel := hyperadar_release(s.hold_id, p_reason, p_now); end if;
  return jsonb_build_object('ok', true, 'release', rel);
end $$;

-- Διατήρηση: (α) ειδοποίηση p_notice_days πριν (μία φορά) · (β) soft delete μετά τη λήξη ΜΟΝΟ αν η ειδοποίηση στάλθηκε
-- τουλάχιστον p_min_warning_days πριν (ποτέ πρόωρη διαγραφή, ακόμα κι αν η εργασία δεν έτρεξε για μέρες) · όριο 1.000/τρέξιμο.
create or replace function hyperadar_retention_sweep(p_now timestamptz default now(), p_notice_days integer default 30, p_min_warning_days integer default 7)
returns jsonb language plpgsql security definer set search_path = public as $$
declare notices jsonb; deleted jsonb;
begin
  with n as (
    update hyperadar_studies set delete_notice_sent_at = p_now
    where id in (select id from hyperadar_studies where deleted_at is null and status = 'completed' and retention_until is not null
      and delete_notice_sent_at is null and retention_until <= p_now + make_interval(days => p_notice_days) limit 1000)
    returning id, account_id, created_by, retention_until)
  select coalesce(jsonb_agg(to_jsonb(n)), '[]') into notices from n;
  with d as (
    update hyperadar_studies set deleted_at = p_now
    where id in (select id from hyperadar_studies where deleted_at is null and retention_until is not null and retention_until <= p_now
      and delete_notice_sent_at is not null and delete_notice_sent_at <= p_now - make_interval(days => p_min_warning_days) limit 1000)
    returning id, account_id)
  select coalesce(jsonb_agg(to_jsonb(d)), '[]') into deleted from d;
  return jsonb_build_object('notices', notices, 'deleted', deleted);
end $$;

-- Λήξη συνδρομής: οι ολοκληρωμένες έρευνες κρατιούνται ακόμα 12 μήνες (D-020) → ορίζεται retention σε όσες δεν έχουν.
-- Επανενεργοποίηση: p_until = null → ξανά «όσο διαρκεί η συνδρομή».
create or replace function hyperadar_studies_set_retention(p_account uuid, p_until timestamptz)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update hyperadar_studies set retention_until = p_until, delete_notice_sent_at = null
  where account_id = p_account and deleted_at is null and status = 'completed'
    and (p_until is null or retention_until is null or retention_until < p_until);
  get diagnostics n = row_count; return n;
end $$;

-- Κόστος AI: μαζική εγγραφή (γραμμές από τον μετρητή, ήδη τιμολογημένες από τον κώδικα)
create or replace function hyperadar_ai_cost_log(p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into hyperadar_ai_costs(study_id, account_id, user_id, plan_id, provider, op, category, kind, model, tok_in, tok_cached, tok_out, web, images,
    usd, usd_web, usd_images, basis, request_ok, price_ref, ms)
  select nullif(x->>'study_id','')::uuid, nullif(x->>'account_id','')::uuid, nullif(x->>'user_id','')::uuid, x->>'plan_id', coalesce(x->>'provider','openai'),
         coalesce(x->>'op','?'), coalesce(x->>'category','other'), x->>'kind', x->>'model',
         coalesce((x->>'tok_in')::int,0), coalesce((x->>'tok_cached')::int,0), coalesce((x->>'tok_out')::int,0),
         coalesce((x->>'web')::int,0), coalesce((x->>'images')::int,0), coalesce((x->>'usd')::numeric,0),
         coalesce((x->>'usd_web')::numeric,0), coalesce((x->>'usd_images')::numeric,0), coalesce(x->>'basis','measured_usage'),
         coalesce((x->>'request_ok')::boolean, true), x->>'price_ref', (x->>'ms')::int
  from jsonb_array_elements(p_rows) x;
  get diagnostics n = row_count;
  update hyperadar_studies s set cost_usd = (select sum(usd) from hyperadar_ai_costs c where c.study_id = s.id)
  where s.id in (select distinct nullif(x->>'study_id','')::uuid from jsonb_array_elements(p_rows) x where nullif(x->>'study_id','') is not null);
  return n;
end $$;

-- Σύνοψη κόστους (ΜΟΝΟ για admin/service role): ανά μήνα · πακέτο · πελάτη · λειτουργία · επιτυχία/αποτυχία · μετρημένο/εκτίμηση
create or replace view hyperadar_ai_cost_summary with (security_invoker = true) as
select date_trunc('month', created_at) as month, coalesce(plan_id, '?') as plan_id, account_id, category, request_ok, basis,
       count(*) as calls, sum(tok_in) as tok_in, sum(tok_cached) as tok_cached, sum(tok_out) as tok_out, sum(web) as web_searches, sum(images) as images,
       round(sum(usd), 4) as usd, round(sum(usd_web), 4) as usd_web, round(sum(usd_images), 4) as usd_images, count(distinct study_id) as studies
from hyperadar_ai_costs group by 1, 2, 3, 4, 5, 6;
revoke all on hyperadar_ai_cost_summary from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on hyperadar_ai_cost_summary from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on hyperadar_ai_cost_summary from authenticated'; end if;
end $$;

-- ════════════════════════════════════ ΔΙΚΑΙΩΜΑΤΑ ΕΚΤΕΛΕΣΗΣ ════════════════════════════════════
-- Καμία συνάρτηση χρέωσης δεν εκτελείται από τον browser (anon/authenticated) — μόνο από τον server.
do $$
declare f text;
begin
  foreach f in array array[
    'hyperadar_ensure_account(uuid,text)',
    'hyperadar_entitle(uuid,text,text,text,text,text,timestamptz,timestamptz,jsonb,text)',
    'hyperadar_grant(uuid,text,integer,timestamptz,text,uuid,uuid,text,text,uuid)',
    'hyperadar_balances(uuid,timestamptz)',
    'hyperadar_hold(uuid,text[],integer,text,uuid,text,uuid,timestamptz,jsonb)',
    'hyperadar_capture(uuid,timestamptz)',
    'hyperadar__give_back(hyperadar_holds,text,timestamptz,text,uuid)',
    'hyperadar_release(uuid,text,timestamptz)',
    'hyperadar_refund(uuid,uuid,text,timestamptz)',
    'hyperadar_adjust(uuid,text,integer,text,uuid,text,timestamptz,timestamptz)',
    'hyperadar_expire_lots(timestamptz)',
    'hyperadar_release_stale(interval,interval,timestamptz)',
    'hyperadar_study_create(jsonb)',
    'hyperadar_study_complete(uuid,jsonb,timestamptz,timestamptz)',
    'hyperadar_study_fail(uuid,text,timestamptz)',
    'hyperadar_retention_sweep(timestamptz,integer,integer)',
    'hyperadar_studies_set_retention(uuid,timestamptz)',
    'hyperadar_ai_cost_log(jsonb)'
  ] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
end $$;
