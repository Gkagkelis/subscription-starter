-- Hyperadar: πιστώσεις ανά χρήστη + καταγραφή χρήσης (κόστος AI ανά πελάτη)
create table if not exists hyperadar_credits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  credits integer not null default 10,
  plan text not null default 'free',
  updated_at timestamptz not null default now()
);

create table if not exists hyperadar_usage (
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

alter table hyperadar_credits enable row level security;
alter table hyperadar_usage enable row level security;

create policy "own credits" on hyperadar_credits for select using (auth.uid() = user_id);
create policy "own usage" on hyperadar_usage for select using (auth.uid() = user_id);
