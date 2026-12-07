-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- HYPERADAR 2027 — Φάση 5 · Billing & Payments (Polar)  ·  απαιτεί 002 (λογιστήριο), 006 (hyperadar__audit)
-- ΚΑΤΑΣΤΑΣΗ: ΔΟΚΙΜΑΣΜΕΝΟ ΜΟΝΟ ΣΕ ΑΠΟΜΟΝΩΜΕΝΗ ΤΟΠΙΚΗ POSTGRES. ΔΕΝ ΕΧΕΙ ΕΦΑΡΜΟΣΤΕΙ ΣΤΗ LIVE ΒΑΣΗ (θέλει έγκριση).
--   • Webhooks: κάθε γεγονός καταγράφεται ΜΙΑ φορά (id του Polar) → ίδιο γεγονός δύο φορές = μία ενέργεια
--   • Ενεργοποίηση ΜΟΝΟ από τον server (webhook / επαλήθευση στο Polar) — ποτέ από τον browser
--   • Συνδρομή = ένα δικαίωμα (entitlement) ανά συνδρομή Polar· η κατάσταση/περίοδος ενημερώνεται, τα credits δίνονται ανά μήνα
--   • Επιστροφή χρημάτων: αφαιρούνται ΜΟΝΟ όσα δεν έχουν χρησιμοποιηθεί (ποτέ αρνητικό υπόλοιπο)· οι ολοκληρωμένες έρευνες μένουν
--   • Αγορές που δεν μπορούν να εφαρμοστούν (π.χ. extra χωρίς συνδρομή, 2ο One) → «χρειάζεται ενέργεια admin», ΠΟΤΕ σιωπηλή απώλεια
-- ════════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists hyperadar_billing_events (
  id           text primary key,                      -- webhook-id του Polar (Standard Webhooks)
  type         text not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz,
  status       text not null default 'received' check (status in ('received','done','ignored','failed','needs_admin')),
  result       jsonb,
  payload_sha256 text not null,
  attempts     integer not null default 1
);
create index if not exists hyperadar_billing_events_status on hyperadar_billing_events(status, received_at);

create table if not exists hyperadar_billing_customers (
  account_id         uuid primary key references hyperadar_accounts(account_id),
  polar_customer_id  text unique,
  user_id            uuid not null,
  created_at         timestamptz not null default now()
);

-- Ειδοποιήσεις για τον admin (πληρωμή που δεν εφαρμόστηκε αυτόματα, επιστροφές μερικές κ.λπ.)
create table if not exists hyperadar_billing_alerts (
  id          bigserial primary key,
  account_id  uuid, kind text not null, ref text, detail jsonb, created_at timestamptz not null default now(),
  resolved_at timestamptz, resolved_by uuid
);

alter table hyperadar_billing_events enable row level security;
alter table hyperadar_billing_customers enable row level security;
alter table hyperadar_billing_alerts enable row level security;

-- Ξεκίνημα επεξεργασίας γεγονότος (ατομικά): fresh=false αν έχει ήδη ολοκληρωθεί → καμία δεύτερη ενέργεια
create or replace function hyperadar_billing_event_begin(p_id text, p_type text, p_sha text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e hyperadar_billing_events;
begin
  insert into hyperadar_billing_events(id, type, payload_sha256) values (p_id, p_type, p_sha)
  on conflict (id) do update set attempts = hyperadar_billing_events.attempts + 1
  returning * into e;
  if e.payload_sha256 <> p_sha then return jsonb_build_object('fresh', false, 'status', 'conflict'); end if;   -- ίδιο id, άλλο περιεχόμενο: ποτέ
  if e.status in ('done','ignored','needs_admin') then return jsonb_build_object('fresh', false, 'status', e.status, 'result', e.result); end if;
  return jsonb_build_object('fresh', true, 'attempts', e.attempts);
end $$;
create or replace function hyperadar_billing_event_end(p_id text, p_status text, p_result jsonb) returns void
language sql security definer set search_path = public as $$
  update hyperadar_billing_events set status = p_status, result = p_result, processed_at = now() where id = p_id;
$$;

-- Συνδρομή → δικαίωμα (δημιουργία ή ενημέρωση) · αλλαγές πακέτου/κατάστασης στο audit log
create or replace function hyperadar_subscription_sync(p_account uuid, p_sub text, p_plan text, p_version text, p_status text,
  p_period_start timestamptz, p_period_end timestamptz, p_cancel_at_end boolean, p_ends timestamptz, p_meta jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e hyperadar_entitlements; prev hyperadar_entitlements; st text;
begin
  st := case p_status when 'active' then 'active' when 'trialing' then 'active' when 'past_due' then 'past_due'
                       when 'canceled' then 'cancelled' when 'revoked' then 'cancelled' when 'unpaid' then 'past_due' else 'active' end;
  perform hyperadar_ensure_account(p_account);
  select * into prev from hyperadar_entitlements where source = 'polar_subscription' and source_ref = p_sub for update;
  if prev.id is null then
    insert into hyperadar_entitlements(account_id, plan_id, plan_version, family, status, source, source_ref, starts_at, ends_at, period_start, period_end, cancel_at_period_end, meta)
    values (p_account, p_plan, p_version, 'subscription', st, 'polar_subscription', p_sub, coalesce(p_period_start, now()), p_ends, p_period_start, p_period_end, coalesce(p_cancel_at_end, false), coalesce(p_meta, '{}'))
    returning * into e;
    perform hyperadar__audit(null, 'subscription_create', 'entitlement', e.id::text, null, to_jsonb(e));
  else
    if prev.account_id <> p_account then return jsonb_build_object('ok', false, 'error', 'account_mismatch'); end if;
    update hyperadar_entitlements set plan_id = p_plan, plan_version = p_version, status = st,
      period_start = coalesce(p_period_start, period_start), period_end = coalesce(p_period_end, period_end),
      cancel_at_period_end = coalesce(p_cancel_at_end, cancel_at_period_end), ends_at = p_ends, meta = meta || coalesce(p_meta, '{}')
    where id = prev.id returning * into e;
    if prev.plan_id <> e.plan_id or prev.status <> e.status or prev.cancel_at_period_end <> e.cancel_at_period_end or prev.ends_at is distinct from e.ends_at then
      perform hyperadar__audit(null, 'subscription_update', 'entitlement', e.id::text,
        jsonb_build_object('plan', prev.plan_id, 'status', prev.status, 'cancel_at_end', prev.cancel_at_period_end, 'ends_at', prev.ends_at),
        jsonb_build_object('plan', e.plan_id, 'status', e.status, 'cancel_at_end', e.cancel_at_period_end, 'ends_at', e.ends_at));
    end if;
  end if;
  return jsonb_build_object('ok', true, 'entitlement_id', e.id, 'previous_plan', prev.plan_id, 'plan', e.plan_id, 'status', e.status, 'created', prev.id is null);
end $$;

-- Αφαίρεση του ΑΧΡΗΣΙΜΟΠΟΙΗΤΟΥ υπολοίπου παρτίδων (επιστροφή χρημάτων / ανάκληση συνδρομής).
-- Ό,τι είναι δεσμευμένο από έρευνα σε εξέλιξη ΔΕΝ αγγίζεται (δεν μετράει στο διαθέσιμο). Ποτέ αρνητικό.
create or replace function hyperadar_revoke_lots(p_account uuid, p_key_prefix text, p_entitlement uuid, p_buckets text[], p_reason text, p_actor uuid, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0; total integer := 0;
begin
  perform 1 from hyperadar_accounts where account_id = p_account for update;
  for r in
    select l.id, coalesce(sum(g.delta), 0)::int as left_
    from hyperadar_lots l left join hyperadar_ledger g on g.lot_id = l.id
    where l.account_id = p_account
      and (p_key_prefix is null or l.source_key like p_key_prefix || '%')
      and (p_entitlement is null or l.entitlement_id = p_entitlement)
      and (p_buckets is null or l.bucket = any(p_buckets))
      and (l.expires_at is null or l.expires_at > p_now)
    group by l.id
  loop
    if r.left_ > 0 then
      insert into hyperadar_ledger(account_id, lot_id, kind, delta, idempotency_key, note, actor)
      values (p_account, r.id, 'refund', -r.left_, 'revoke:' || r.id::text || ':' || left(p_reason, 60), p_reason, p_actor)
      on conflict (idempotency_key) do nothing;
      if found then n := n + 1; total := total + r.left_; end if;
    end if;
  end loop;
  return jsonb_build_object('lots', n, 'units', total);
end $$;

-- Κατάσταση δικαιώματος από αγορά (επιστροφή χρημάτων προπληρωμένου) — χωρίς να αγγίζει ολοκληρωμένες έρευνες
create or replace function hyperadar_entitlement_set_status(p_source text, p_ref text, p_status text, p_ends timestamptz, p_actor uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare prev hyperadar_entitlements; e hyperadar_entitlements;
begin
  select * into prev from hyperadar_entitlements where source = p_source and source_ref = p_ref for update;
  if prev.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  update hyperadar_entitlements set status = p_status, ends_at = coalesce(p_ends, ends_at) where id = prev.id returning * into e;
  perform hyperadar__audit(p_actor, 'entitlement_status', 'entitlement', e.id::text, jsonb_build_object('status', prev.status, 'ends_at', prev.ends_at), jsonb_build_object('status', e.status, 'ends_at', e.ends_at, 'reason', p_reason));
  return jsonb_build_object('ok', true, 'entitlement_id', e.id, 'account_id', e.account_id);
end $$;

create or replace function hyperadar_billing_alert(p_account uuid, p_kind text, p_ref text, p_detail jsonb) returns bigint
language sql security definer set search_path = public as $$
  insert into hyperadar_billing_alerts(account_id, kind, ref, detail) values (p_account, p_kind, p_ref, p_detail) returning id;
$$;

-- Έχει ήδη αγοράσει «One»; (ένα ανά πελάτη)
create or replace function hyperadar_has_plan(p_account uuid, p_plan text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from hyperadar_entitlements where account_id = p_account and plan_id = p_plan and status <> 'refunded');
$$;

do $$ declare f text; begin
  foreach f in array array[
    'hyperadar_billing_event_begin(text, text, text)', 'hyperadar_billing_event_end(text, text, jsonb)',
    'hyperadar_subscription_sync(uuid, text, text, text, text, timestamptz, timestamptz, boolean, timestamptz, jsonb)',
    'hyperadar_revoke_lots(uuid, text, uuid, text[], text, uuid, timestamptz)', 'hyperadar_entitlement_set_status(text, text, text, timestamptz, uuid, text)',
    'hyperadar_billing_alert(uuid, text, text, jsonb)', 'hyperadar_has_plan(uuid, text)'
  ] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on hyperadar_billing_events, hyperadar_billing_customers, hyperadar_billing_alerts from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on hyperadar_billing_events, hyperadar_billing_customers, hyperadar_billing_alerts from authenticated'; end if;
end $$;
