import { NextRequest, NextResponse } from 'next/server';
import { stripe } from '@/utils/stripe/config';
import { upsertProductRecord, upsertPriceRecord } from '@/utils/supabase/admin';
import { getCaller } from '@/lib/hyperadar/credits';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Hyperadar — εργαλείο διαχειριστή (μία φορά, για στήσιμο):
//   ?key=<HYPERADAR_ADMIN_KEY>&action=diag     → ποια βάση χρησιμοποιεί η εφαρμογή, υπάρχουν οι πίνακες;
//   ?key=...&action=migrate                     → δημιουργία πινάκων πιστώσεων (ΜΟΝΟ αν η Postgres = η Supabase της εφαρμογής)
//   ?key=...&action=stripe                      → προϊόντα Hyperadar Starter 99€ / Pro 290€ στο Stripe + καταχώρηση στη βάση
// Πρόσβαση: ΜΟΝΟ συνδεδεμένος διαχειριστής (email στα NORAYA_ADMIN_EMAILS)
// ή, προαιρετικά, κλειδί HYPERADAR_ADMIN_KEY αν οριστεί στο Vercel. Αλλιώς 404.

const MIGRATION_SQL = `
create table if not exists hyperadar_credits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  credits integer not null default 3,
  plan text not null default 'free',
  period_start date not null default current_date,
  updated_at timestamptz not null default now()
);
create table if not exists hyperadar_usage (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  question text, var text, match text, result_type text,
  tokens_in integer default 0, tokens_out integer default 0, model text
);
alter table hyperadar_credits add column if not exists period_start date not null default current_date;
alter table hyperadar_credits enable row level security;
alter table hyperadar_usage enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'hyperadar_credits' and policyname = 'own credits') then
    create policy "own credits" on hyperadar_credits for select using (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'hyperadar_usage' and policyname = 'own usage') then
    create policy "own usage" on hyperadar_usage for select using (auth.uid() = user_id);
  end if;
end $$;
`;

function refFromSupabaseUrl(u?: string) {
  try { return new URL(u || '').host.split('.')[0]; } catch { return null; }
}
function refFromPgUrl(u?: string) {
  try {
    const url = new URL(u || '');
    const user = decodeURIComponent(url.username);               // postgres.<ref> στο pooler
    if (user.startsWith('postgres.')) return user.slice('postgres.'.length);
    const h = url.host;                                           // db.<ref>.supabase.co
    if (h.startsWith('db.')) return h.split('.')[1];
    return null;
  } catch { return null; }
}

async function tablesExist(): Promise<boolean | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const r = await fetch(`${url}/rest/v1/hyperadar_credits?select=user_id&limit=1`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
  return r.ok;
}

export async function GET(req: NextRequest) {
  const expected = process.env.HYPERADAR_ADMIN_KEY;
  const key = req.nextUrl.searchParams.get('key');
  const byKey = Boolean(expected && key && key === expected);
  const caller = await getCaller();
  if (!byKey && caller.plan !== 'admin') return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const action = req.nextUrl.searchParams.get('action') ?? 'diag';

  const pgUrl = process.env.NEW_POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL_NON_POOLING || process.env.NEW_POSTGRES_URL || process.env.POSTGRES_URL;
  const supaRef = refFromSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const pgRef = refFromPgUrl(pgUrl);

  if (action === 'diag') {
    return NextResponse.json({
      supabase_ref: supaRef, postgres_ref: pgRef, same_database: Boolean(supaRef && pgRef && supaRef === pgRef),
      has_pg_url: Boolean(pgUrl), tables_exist: await tablesExist(),
      stripe_mode: (process.env.STRIPE_SECRET_KEY_LIVE ?? process.env.STRIPE_SECRET_KEY ?? '').startsWith('sk_live') ? 'live' : 'test'
    });
  }

  if (action === 'migrate') {
    if (!pgUrl) return NextResponse.json({ error: 'no_postgres_url' }, { status: 400 });
    if (!supaRef || supaRef !== pgRef) return NextResponse.json({ error: 'database_mismatch', supabase_ref: supaRef, postgres_ref: pgRef }, { status: 409 });
    const { Client } = await import('pg');
    const client = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });
    await client.connect();
    try {
      await client.query(MIGRATION_SQL);
    } finally {
      await client.end();
    }
    return NextResponse.json({ ok: true, migrated: true, tables_exist: await tablesExist() });
  }

  if (action === 'stripe') {
    const want = [
      { plan: 'starter', name: 'Hyperadar Starter', amount: 9900, description: '200 έρευνες/μήνα · 1 χρήστης · δείγμα έως 1.000 · PDF · συνθετικός ερωτώμενος (5 μηνύματα)' },
      { plan: 'pro', name: 'Hyperadar Pro', amount: 29000, description: '600 έρευνες/μήνα · 3 χρήστες · δείγμα έως 2.000 · Συμβουλή σε βάθος · Αναλυτικά διαγράμματα · απεριόριστοι συνθετικοί' }
    ];
    const existing = await stripe.products.list({ active: true, limit: 100 });
    const out: any[] = [];
    for (const w of want) {
      let product = existing.data.find((p) => p.metadata?.hyperadar_plan === w.plan || p.name === w.name);
      if (!product) {
        product = await stripe.products.create({ name: w.name, description: w.description, metadata: { hyperadar: '1', hyperadar_plan: w.plan } });
      }
      const prices = await stripe.prices.list({ product: product.id, active: true, limit: 10 });
      let price = prices.data.find((p) => p.currency === 'eur' && p.recurring?.interval === 'month' && p.unit_amount === w.amount);
      if (!price) {
        price = await stripe.prices.create({ product: product.id, currency: 'eur', unit_amount: w.amount, recurring: { interval: 'month' }, metadata: { hyperadar_plan: w.plan } });
      }
      try { await upsertProductRecord(product); await upsertPriceRecord(price); } catch (e: any) { out.push({ warn: 'db_upsert_failed', message: String(e?.message ?? e) }); }
      out.push({ plan: w.plan, product: product.id, price: price.id, amount: w.amount / 100 });
    }
    return NextResponse.json({ ok: true, products: out });
  }

  return NextResponse.json({ error: 'unknown_action' }, { status: 400 });
}
