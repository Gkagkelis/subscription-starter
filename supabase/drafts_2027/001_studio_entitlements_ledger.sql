-- HYPERADAR 2027 — ΣΧΕΔΙΟ migration (Φάσεις 1–2). ΔΕΝ έχει εφαρμοστεί. ΔΕΝ εφαρμόζεται χωρίς έγκριση ιδιοκτήτη.
-- Μόνο ΝΕΟΙ πίνακες (create if not exists) — δεν αγγίζει hyperadar_credits / hyperadar_usage / app_metadata.
-- Αναστρέψιμο: βλ. 001_rollback.sql (drop των νέων πινάκων· κανένα υπάρχον δεδομένο δεν επηρεάζεται).
-- Αρχή: οι χρήστες ΔΙΑΒΑΖΟΥΝ μόνο ό,τι τους ανήκει (RLS)· ΟΛΕΣ οι εγγραφές γίνονται από τον server (service role).

-- ========== 1. Κατάλογος πακέτων με εκδόσεις (πηγή δικαιωμάτων· οι τιμές χρέωσης ζουν στο Polar) ==========
create table if not exists hyperadar_plan_versions (
  plan_id        text not null,                 -- one / explore / … / legacy_pro
  version        text not null,                 -- 2026.1 (legacy) / 2027.1 …
  def            jsonb not null,                -- ακριβώς το PlanDef του lib/hyperadar/plans2027.ts
  status         text not null default 'draft' check (status in ('draft','verified','published','retired')),
  polar          jsonb,                         -- { product_id, price_id, amount_cents, tax_behavior:'inclusive', checked_at }
  published_at   timestamptz, published_by uuid,
  created_at     timestamptz not null default now(),
  primary key (plan_id, version)
);

-- ========== 2. Λογαριασμοί & εταιρικοί χώροι ==========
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

-- ========== 3. Δικαιώματα (ποιο πακέτο, ποια έκδοση, από πότε έως πότε) ==========
create table if not exists hyperadar_entitlements (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null,                 -- user_id (ατομικό) ή workspace_id (εταιρικό)
  account_kind   text not null check (account_kind in ('user','workspace')),
  plan_id        text not null, plan_version text not null,
  family         text not null check (family in ('prepaid','subscription','enterprise','legacy')),
  status         text not null default 'active' check (status in ('active','past_due','cancelled','expired','refunded')),
  source         text not null check (source in ('polar_order','polar_subscription','admin','legacy_import','promo')),
  source_ref     text not null,                 -- polar order/subscription id — ΜΟΝΑΔΙΚΟ (idempotency webhook)
  starts_at      timestamptz not null default now(),
  ends_at        timestamptz,                   -- προπληρωμένα: +30 ημέρες · συνδρομή: τέλος τρέχουσας περιόδου
  period_start   timestamptz, period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  meta           jsonb not null default '{}',
  created_at     timestamptz not null default now(),
  unique (source, source_ref)
);
create index if not exists hyperadar_entitlements_account on hyperadar_entitlements(account_id, status);

-- ========== 4. Λογιστήριο credits/δικαιωμάτων (Credit Engine) — ΟΧΙ απλό balance ==========
-- Κάθε κίνηση είναι γραμμή: πίστωση, δέσμευση, οριστική χρέωση, αποδέσμευση, λήξη, επιστροφή, διόρθωση.
-- Υπόλοιπο = άθροισμα γραμμών ανά κουβά (ποτέ αρνητικό — ελέγχεται μέσα σε κλείδωμα λογαριασμού).
create table if not exists hyperadar_accounts (
  account_id     uuid primary key,              -- γραμμή-κλειδαριά για ταυτόχρονα αιτήματα (SELECT … FOR UPDATE)
  account_kind   text not null check (account_kind in ('user','workspace')),
  created_at     timestamptz not null default now()
);
create table if not exists hyperadar_ledger (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references hyperadar_accounts(account_id),
  entitlement_id uuid references hyperadar_entitlements(id),
  bucket         text not null check (bucket in ('month','extra','grant_quick','grant_basic','grant_plus',
                   'advisor','advisor_study','comparison','strategic','legacy')),
  kind           text not null check (kind in ('credit','hold','capture','release','expire','refund','adjust')),
  delta          integer not null,              -- + πίστωση / − δέσμευση ή χρέωση
  hold_id        uuid,                          -- capture/release δείχνουν στη δέσμευση
  expires_at     timestamptz,                   -- λήξη της πίστωσης (μηνιαία: τέλος περιόδου · extra: +12μ · grant: +30ημ)
  study_id       uuid,
  idempotency_key text not null unique,         -- π.χ. polar:<order>:credit · run:<study>:hold → κανένα διπλό
  note           text, created_by uuid,
  created_at     timestamptz not null default now()
);
create index if not exists hyperadar_ledger_account on hyperadar_ledger(account_id, bucket, expires_at);

-- ========== 5. My Hyperadar Studio ==========
create table if not exists hyperadar_projects (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null, account_kind text not null check (account_kind in ('user','workspace')),
  name text not null, description text, created_by uuid not null,
  created_at timestamptz not null default now(), deleted_at timestamptz
);
create table if not exists hyperadar_folders (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null, parent_id uuid references hyperadar_folders(id) on delete cascade,
  name text not null, created_by uuid not null, created_at timestamptz not null default now()
);
create table if not exists hyperadar_saved_audiences (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null, name text not null, sample jsonb not null, created_by uuid not null,
  created_at timestamptz not null default now()
);
create table if not exists hyperadar_studies (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null, account_kind text not null check (account_kind in ('user','workspace')),
  created_by     uuid not null,
  project_id     uuid references hyperadar_projects(id), folder_id uuid references hyperadar_folders(id),
  title          text not null,
  status         text not null default 'draft' check (status in ('draft','running','completed','failed')),
  research_type  text check (research_type in ('quick','basic','plus','deep','strategic','legacy_simple','legacy_deep')),
  plan_id text, plan_version text, engine_version text,
  brief          text, goal text,               -- αρχικό αίτημα ΑΥΤΟΥΣΙΟ
  sample         jsonb,                         -- κοινό, φίλτρα, περιοχή, n
  questionnaire  jsonb,                         -- ερωτήσεις όπως εκτελέστηκαν
  results        jsonb,                         -- ΟΛΑ τα αποτελέσματα όπως τα είδε ο πελάτης (μία αλήθεια για PDF/CSV/AI)
  insights       jsonb,                         -- αποθηκευμένα → η επαναπροβολή δεν ξανακαλεί AI
  qc             jsonb,                         -- αναφορά ελέγχου ποιότητας
  microdata_path text,                          -- αποθηκευμένα συνθετικά προφίλ ΤΗΣ ΕΚΤΕΛΕΣΗΣ (Storage) — όχι αναπαραγωγή εκ των υστέρων
  payment        jsonb,                         -- { hold_id, capture_id, bucket, amount }
  created_at     timestamptz not null default now(), completed_at timestamptz,
  retention_until timestamptz,                  -- null = όσο είναι ενεργή η συνδρομή
  delete_notice_sent_at timestamptz,
  deleted_at     timestamptz                    -- soft delete → οριστική διαγραφή από job μετά από ειδοποίηση
);
create index if not exists hyperadar_studies_account on hyperadar_studies(account_id, deleted_at, created_at desc);
create table if not exists hyperadar_threads (           -- Advisor & Personas
  id uuid primary key default gen_random_uuid(),
  study_id uuid not null references hyperadar_studies(id) on delete cascade,
  kind text not null check (kind in ('advisor','persona','strategic','comparison')),
  persona jsonb, created_by uuid not null, created_at timestamptz not null default now()
);
create table if not exists hyperadar_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references hyperadar_threads(id) on delete cascade,
  role text not null check (role in ('user','assistant','report')),
  content text not null, ledger_id uuid, created_at timestamptz not null default now()
);

-- ========== 6. Κόστος AI ανά λειτουργία (από τον υπάρχοντα μετρητή meter.ts — χωρίς νέες κλήσεις) ==========
create table if not exists hyperadar_ai_costs (
  id bigserial primary key,
  study_id uuid, account_id uuid, op text not null,       -- design / estimate / ladder / qc / insights / advisor / persona_photo …
  model text, tok_in integer, tok_cached integer, tok_out integer, web integer, images integer,
  usd numeric(10,5), ms integer, created_at timestamptz not null default now()
);

-- ========== 7. Audit log διαχείρισης ==========
create table if not exists hyperadar_audit_log (
  id bigserial primary key, actor_user_id uuid, action text not null, entity text not null, entity_id text,
  before jsonb, after jsonb, created_at timestamptz not null default now()
);

-- ========== RLS: ανάγνωση μόνο των δικών σου· εγγραφές μόνο server ==========
alter table hyperadar_workspaces enable row level security;
alter table hyperadar_workspace_members enable row level security;
alter table hyperadar_entitlements enable row level security;
alter table hyperadar_accounts enable row level security;
alter table hyperadar_ledger enable row level security;
alter table hyperadar_projects enable row level security;
alter table hyperadar_folders enable row level security;
alter table hyperadar_saved_audiences enable row level security;
alter table hyperadar_studies enable row level security;
alter table hyperadar_threads enable row level security;
alter table hyperadar_messages enable row level security;
alter table hyperadar_ai_costs enable row level security;
alter table hyperadar_audit_log enable row level security;
alter table hyperadar_plan_versions enable row level security;

create or replace function hyperadar_can_read(acc uuid) returns boolean language sql stable as $$
  select acc = auth.uid() or exists (select 1 from hyperadar_workspace_members m where m.workspace_id = acc and m.user_id = auth.uid() and m.status = 'active')
$$;
create policy "studies readable" on hyperadar_studies for select using (deleted_at is null and hyperadar_can_read(account_id));
create policy "projects readable" on hyperadar_projects for select using (deleted_at is null and hyperadar_can_read(account_id));
create policy "folders readable" on hyperadar_folders for select using (hyperadar_can_read(account_id));
create policy "audiences readable" on hyperadar_saved_audiences for select using (hyperadar_can_read(account_id));
create policy "entitlements readable" on hyperadar_entitlements for select using (hyperadar_can_read(account_id));
create policy "ledger readable" on hyperadar_ledger for select using (hyperadar_can_read(account_id));
create policy "members readable" on hyperadar_workspace_members for select using (user_id = auth.uid() or hyperadar_can_read(workspace_id));
create policy "workspaces readable" on hyperadar_workspaces for select using (hyperadar_can_read(id));
create policy "threads readable" on hyperadar_threads for select using (exists (select 1 from hyperadar_studies s where s.id = study_id and s.deleted_at is null and hyperadar_can_read(s.account_id)));
create policy "messages readable" on hyperadar_messages for select using (exists (select 1 from hyperadar_threads t join hyperadar_studies s on s.id = t.study_id where t.id = thread_id and s.deleted_at is null and hyperadar_can_read(s.account_id)));
create policy "plans public" on hyperadar_plan_versions for select using (status = 'published');
-- hyperadar_accounts / hyperadar_ai_costs / hyperadar_audit_log: καμία policy → μόνο service role

-- ========== Δέσμευση credits — ατομική, χωρίς διπλή χρέωση, χωρίς αρνητικό υπόλοιπο ==========
-- Κλειδώνει τη γραμμή του λογαριασμού (ταυτόχρονα αιτήματα περιμένουν σειρά), υπολογίζει το ζωντανό υπόλοιπο του κουβά,
-- και γράφει hold μόνο αν φτάνει. Ίδιο idempotency_key → επιστρέφει την ίδια δέσμευση (retry = καμία νέα χρέωση).
create or replace function hyperadar_hold(p_account uuid, p_bucket text, p_amount integer, p_key text, p_study uuid)
returns uuid language plpgsql security definer as $$
declare v_existing uuid; v_balance integer; v_id uuid;
begin
  select id into v_existing from hyperadar_ledger where idempotency_key = p_key;
  if v_existing is not null then return v_existing; end if;
  perform 1 from hyperadar_accounts where account_id = p_account for update;
  select coalesce(sum(delta), 0) into v_balance from hyperadar_ledger
   where account_id = p_account and bucket = p_bucket and (expires_at is null or expires_at > now());
  if v_balance < p_amount then return null; end if;
  insert into hyperadar_ledger(account_id, bucket, kind, delta, study_id, idempotency_key)
  values (p_account, p_bucket, 'hold', -p_amount, p_study, p_key) returning id into v_id;
  return v_id;
end $$;
-- capture (επιτυχία): γραμμή 'capture' με delta 0 που «κλειδώνει» τη δέσμευση· release (αποτυχία): +amount.
-- (Η πλήρης λογική λήξεων ανά γραμμή πίστωσης — FIFO με expires_at — υλοποιείται στη Φάση 2 με τεστ ταυτοχρονισμού.)
