-- Hyperadar: στήσιμο βάσης (τρέχει με ασφάλεια και 2η φορά — δεν σβήνει τίποτα, δεν αγγίζει το Noraya)

-- ===== Α. Πίνακες συνδρομών Stripe (λείπουν από αυτή τη βάση) =====
create table if not exists public.users (
  id uuid references auth.users not null primary key,
  full_name text,
  avatar_url text,
  billing_address jsonb,
  payment_method jsonb
);
alter table public.users enable row level security;

create table if not exists public.customers (
  id uuid references auth.users not null primary key,
  stripe_customer_id text
);
alter table public.customers enable row level security;

create table if not exists public.products (
  id text primary key,
  active boolean,
  name text,
  description text,
  image text,
  metadata jsonb
);
alter table public.products enable row level security;

do $$ begin
  if not exists (select 1 from pg_type where typname = 'pricing_type') then
    create type pricing_type as enum ('one_time', 'recurring');
  end if;
  if not exists (select 1 from pg_type where typname = 'pricing_plan_interval') then
    create type pricing_plan_interval as enum ('day', 'week', 'month', 'year');
  end if;
  if not exists (select 1 from pg_type where typname = 'subscription_status') then
    create type subscription_status as enum ('trialing', 'active', 'canceled', 'incomplete', 'incomplete_expired', 'past_due', 'unpaid', 'paused');
  end if;
end $$;

create table if not exists public.prices (
  id text primary key,
  product_id text references public.products,
  active boolean,
  description text,
  unit_amount bigint,
  currency text check (char_length(currency) = 3),
  type pricing_type,
  interval pricing_plan_interval,
  interval_count integer,
  trial_period_days integer,
  metadata jsonb
);
alter table public.prices enable row level security;

create table if not exists public.subscriptions (
  id text primary key,
  user_id uuid references auth.users not null,
  status subscription_status,
  metadata jsonb,
  price_id text references public.prices,
  quantity integer,
  cancel_at_period_end boolean,
  created timestamptz default timezone('utc'::text, now()) not null,
  current_period_start timestamptz default timezone('utc'::text, now()) not null,
  current_period_end timestamptz default timezone('utc'::text, now()) not null,
  ended_at timestamptz default timezone('utc'::text, now()),
  cancel_at timestamptz default timezone('utc'::text, now()),
  canceled_at timestamptz default timezone('utc'::text, now()),
  trial_start timestamptz default timezone('utc'::text, now()),
  trial_end timestamptz default timezone('utc'::text, now())
);
alter table public.subscriptions enable row level security;

-- ===== Β. Πιστώσεις, χρήση, εγγραφές Hyperadar =====
create table if not exists public.hyperadar_credits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  credits integer not null default 4,
  plan text not null default 'free',
  period_start date not null default current_date,
  updated_at timestamptz not null default now()
);
alter table public.hyperadar_credits add column if not exists period_start date not null default current_date;
alter table public.hyperadar_credits alter column credits set default 4;
alter table public.hyperadar_credits enable row level security;

create table if not exists public.hyperadar_usage (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  question text,
  var text,
  match text,
  result_type text,
  tokens_in integer default 0,
  tokens_out integer default 0,
  model text
);
alter table public.hyperadar_usage enable row level security;

create table if not exists public.hyperadar_leads (
  email text primary key,
  user_id uuid references auth.users(id) on delete set null,
  name text, company text, role text, region text, source text, purpose text,
  consent_marketing boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.hyperadar_leads add column if not exists purpose text;
alter table public.hyperadar_leads enable row level security;

-- ===== Γ. Δικαιώματα ανάγνωσης (ο server γράφει, ο χρήστης βλέπει μόνο τα δικά του) =====
do $$ begin
  if not exists (select 1 from pg_policies where tablename='users' and policyname='Can view own user data.') then
    create policy "Can view own user data." on public.users for select using (auth.uid() = id);
  end if;
  if not exists (select 1 from pg_policies where tablename='products' and policyname='Allow public read-only access.') then
    create policy "Allow public read-only access." on public.products for select using (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='prices' and policyname='Allow public read-only access.') then
    create policy "Allow public read-only access." on public.prices for select using (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='subscriptions' and policyname='Can only view own subs data.') then
    create policy "Can only view own subs data." on public.subscriptions for select using (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename='hyperadar_credits' and policyname='own credits') then
    create policy "own credits" on public.hyperadar_credits for select using (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename='hyperadar_usage' and policyname='own usage') then
    create policy "own usage" on public.hyperadar_usage for select using (auth.uid() = user_id);
  end if;
end $$;

-- Να «δει» αμέσως η εφαρμογή τους νέους πίνακες
notify pgrst, 'reload schema';
