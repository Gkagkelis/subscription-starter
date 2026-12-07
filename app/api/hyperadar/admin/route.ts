import { NextRequest, NextResponse } from 'next/server';
import { stripe } from '@/utils/stripe/config';
import { upsertProductRecord, upsertPriceRecord } from '@/utils/supabase/admin';
import { getCaller, type Plan } from '@/lib/hyperadar/credits';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { polarConfigured, polarMode, ensurePackages, activatePrepaid } from '@/lib/hyperadar/polar';
import { refreshOfficial, saveOfficial, loadOfficial, fuseSeries, officialAnchors } from '@/lib/hyperadar/official';
import { refreshContext, saveContext, loadContext, marketContext } from '@/lib/hyperadar/context';
import { libraryAdmin, librarySetStatus } from '@/lib/hyperadar/library';
import { listQC } from '@/lib/hyperadar/qc';

async function findUserIdByEmail(email: string): Promise<string | null> {
  const ad = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL || '', process.env.SUPABASE_SERVICE_ROLE_KEY || '', { auth: { persistSession: false } });
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await ad.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return null;
    const u = data.users.find((x) => (x.email ?? '').toLowerCase() === email);
    if (u) return u.id;
    if (data.users.length < 1000) break;
  }
  return null;
}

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
create table if not exists hyperadar_leads (
  email text primary key,
  user_id uuid references auth.users(id) on delete set null,
  name text, company text, role text, region text, source text, purpose text,
  consent_marketing boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table hyperadar_leads add column if not exists purpose text;
alter table hyperadar_leads enable row level security;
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

  // Έλεγχος ποιότητας: κάθε έρευνα (πραγματικοί χρήστες) + ιστορικό του σετ δοκιμών
  if (action === 'qc') {
    const [runs, suite] = await Promise.all([listQC('qc', 60), listQC('qc_suite', 15)]);
    return NextResponse.json({ ok: true, runs, suite });
  }
  // Βιβλιοθήκη ευρημάτων: τι έχει, τι περιμένει έλεγχο, διαφωνίες, τελευταία κουμπώματα
  if (action === 'library') return NextResponse.json({ ok: true, ...(await libraryAdmin()) });
  if (action === 'library_set') {
    const id = String(req.nextUrl.searchParams.get('id') ?? '').slice(0, 200);
    const st = String(req.nextUrl.searchParams.get('status') ?? '');
    if (!id || ['ok', 'rejected', 'review'].indexOf(st) < 0) return NextResponse.json({ error: 'bad_input' }, { status: 400 });
    await librarySetStatus(id, st as any);
    return NextResponse.json({ ok: true, ...(await libraryAdmin()) });
  }

  if (action === 'diag') {
    return NextResponse.json({
      supabase_ref: supaRef, postgres_ref: pgRef, same_database: Boolean(supaRef && pgRef && supaRef === pgRef),
      has_pg_url: Boolean(pgUrl), tables_exist: await tablesExist(),
      stripe_mode: (process.env.STRIPE_SECRET_KEY_LIVE ?? process.env.STRIPE_SECRET_KEY ?? '').startsWith('sk_live') ? 'live' : 'test',
      polar: polarConfigured() ? polarMode() : 'not_configured',
      polar_webhook: Boolean(process.env.POLAR_WEBHOOK_SECRET),
      openai: process.env.HYPERADAR_OPENAI_KEY ? 'own' : process.env.OPENAI_API_KEY ? 'shared' : 'none'
    });
  }

  // Σύντηξη: ανανέωση επίσημων στατιστικών (Eurostat → βάση) και έλεγχος
  if (action === 'official_refresh') {
    const d = await refreshOfficial();
    const saved = d.series.length ? await saveOfficial(d) : false;
    return NextResponse.json({ ok: saved, series: d.series.length, report: d.report, fetched_at: d.fetched_at });
  }
  // Πλαίσιο αγοράς (τιμές, δαπάνη, εισόδημα, λιανική, τουρισμός)
  if (action === 'context_refresh') {
    const r = await refreshContext();
    const saved = await saveContext(r.data);
    return NextResponse.json({ ok: saved, report: r.report, fetched_at: r.data.fetched_at });
  }
  if (action === 'context_try') {
    const brief = req.nextUrl.searchParams.get('brief') ?? '';
    const region = req.nextUrl.searchParams.get('region');
    const d = await loadContext();
    const r = await marketContext(brief, region);
    return NextResponse.json({ fetched_at: d?.fetched_at ?? null, ...r });
  }
  if (action === 'official_status') {
    const d = await loadOfficial();
    const q = req.nextUrl.searchParams.get('q');
    const byDs: Record<string, number> = {};
    for (const s of d?.series ?? []) byDs[s.ds] = (byDs[s.ds] ?? 0) + 1;
    const sample = (d?.series ?? []).filter((s) => !q || (s.label + ' ' + s.topic).toLowerCase().includes(q.toLowerCase())).slice(0, 6)
      .map((s) => ({ id: s.id, label: s.label, total: s.total, year: s.year, m: s.m, fused_all: fuseSeries(s, {}), fused_women_25_39_city: fuseSeries(s, { sex: [2], age: [2], urban: [1] }) }));
    return NextResponse.json({ fetched_at: d?.fetched_at ?? null, series: d?.series.length ?? 0, by_dataset: byDs, sample });
  }
  if (action === 'official_pick') {
    const brief = req.nextUrl.searchParams.get('brief') ?? '';
    const r = await officialAnchors(brief, [{ text: brief }], {});
    return NextResponse.json(r);
  }

  // Λίστα εγγραφών (leads) με πακέτο, πιστώσεις και πλήθος ερευνών
  if (action === 'leads') {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const h = { apikey: key || '', Authorization: `Bearer ${key}` };
    const get = async (q: string) => { const r = await fetch(`${url}/rest/v1/${q}`, { headers: h, cache: 'no-store' }); return r.ok ? r.json() : []; };
    const [leads, credits, usage] = await Promise.all([
      get('hyperadar_leads?select=*&order=created_at.desc&limit=1000'),
      get('hyperadar_credits?select=user_id,plan,credits&limit=5000'),
      get('hyperadar_usage?select=user_id&result_type=in.(run,deep_run)&limit=20000')
    ]);
    const cr = new Map((credits as any[]).map((c) => [c.user_id, c]));
    const runs = new Map<string, number>();
    for (const u of usage as any[]) if (u.user_id) runs.set(u.user_id, (runs.get(u.user_id) ?? 0) + 1);
    const rows = (leads as any[]).map((l) => ({ ...l, plan: cr.get(l.user_id)?.plan ?? '—', credits: cr.get(l.user_id)?.credits ?? null, runs: runs.get(l.user_id) ?? 0 }));
    return NextResponse.json({ ok: true, rows });
  }

  if (action === 'polar') {
    if (!polarConfigured()) return NextResponse.json({ error: 'polar_not_configured' }, { status: 400 });
    try { return NextResponse.json({ ok: true, mode: polarMode(), products: await ensurePackages() }); }
    catch (e: any) { return NextResponse.json({ error: 'polar_failed', message: String(e?.message ?? e).slice(0, 300) }, { status: 502 }); }
  }

  // Χειροκίνητη ενεργοποίηση (π.χ. πληρωμή με έμβασμα / Custom)
  if (action === 'activate') {
    const email = String(req.nextUrl.searchParams.get('email') ?? '').trim().toLowerCase();
    const plan = String(req.nextUrl.searchParams.get('plan') ?? '') as Plan;
    const months = Number(req.nextUrl.searchParams.get('months') ?? 0);
    if (!email.includes('@') || !['starter', 'pro', 'custom'].includes(plan) || !(months >= 1 && months <= 24)) {
      return NextResponse.json({ error: 'bad_input' }, { status: 400 });
    }
    const userId = await findUserIdByEmail(email);
    if (!userId) return NextResponse.json({ error: 'user_not_found', message: 'Ο πελάτης πρέπει πρώτα να κάνει εγγραφή με αυτό το email.' }, { status: 404 });
    try {
      const r = await activatePrepaid({ userId, plan, months, orderRef: `manual:${Date.now()}` });
      return NextResponse.json({ ok: true, email, plan: r.prepaid?.plan, until: r.prepaid?.until });
    } catch (e: any) { return NextResponse.json({ error: 'activate_failed', message: String(e?.message ?? e) }, { status: 500 }); }
  }

  // Λογαριασμός δοκιμών (π.χ. συνεργάτης): απεριόριστες έρευνες + διακόπτης Starter/Pro.
  // Αν δεν υπάρχει χρήστης με αυτό το email, δημιουργείται (μπαίνει με 6ψήφιο κωδικό στο email του).
  if (action === 'tester' || action === 'tester_off') {
    const email = String(req.nextUrl.searchParams.get('email') ?? '').trim().toLowerCase();
    if (!email.includes('@')) return NextResponse.json({ error: 'bad_input' }, { status: 400 });
    const ad = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL || '', process.env.SUPABASE_SERVICE_ROLE_KEY || '', { auth: { persistSession: false } });
    let userId = await findUserIdByEmail(email);
    let created = false;
    if (!userId) {
      if (action === 'tester_off') return NextResponse.json({ error: 'user_not_found' }, { status: 404 });
      const { data, error } = await ad.auth.admin.createUser({ email, email_confirm: true, app_metadata: { hyperadar_tester: true } });
      if (error || !data?.user) return NextResponse.json({ error: 'create_failed', message: String(error?.message ?? '') }, { status: 500 });
      userId = data.user.id; created = true;
    } else {
      const { data } = await ad.auth.admin.getUserById(userId);
      const meta: any = data?.user?.app_metadata ?? {};
      const { error } = await ad.auth.admin.updateUserById(userId, { app_metadata: { ...meta, hyperadar_tester: action === 'tester' } });
      if (error) return NextResponse.json({ error: 'update_failed', message: String(error.message) }, { status: 500 });
    }
    return NextResponse.json({ ok: true, email, tester: action === 'tester', created });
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
      { plan: 'starter', name: 'Hyperadar Starter', amount: 9900, description: '30 έρευνες/μήνα · 1 χρήστης · δείγμα έως 1.000 · PDF · συνθετικός ερωτώμενος (5 μηνύματα)' },
      { plan: 'pro', name: 'Hyperadar Pro', amount: 29000, description: '100 έρευνες/μήνα · 3 χρήστες · δείγμα έως 2.000 · Συμβουλή σε βάθος · Αναλυτικά διαγράμματα · απεριόριστοι συνθετικοί' }
    ];
    const existing = await stripe.products.list({ active: true, limit: 100 });
    const out: any[] = [];
    for (const w of want) {
      let product = existing.data.find((p) => p.metadata?.hyperadar_plan === w.plan || p.name === w.name);
      if (!product) {
        product = await stripe.products.create({ name: w.name, description: w.description, metadata: { hyperadar: '1', hyperadar_plan: w.plan } });
      }
      const prices = await stripe.prices.list({ product: product.id, active: true, limit: 20 });
      // Τρεις περίοδοι: μήνας (πλήρης) · 6μηνο (−30%) · έτος (−40%) — τιμές λανσαρίσματος
      // Λανσάρισμα (3 μήνες): 6μηνο −30%, έτος −40% · Κανονικές (μετά): 6μηνο −15%, έτος −20%
      const periods: { key: string; interval: 'month' | 'year'; count: number; amount: number }[] = [
        { key: 'month', interval: 'month', count: 1, amount: w.amount },
        { key: 'semester', interval: 'month', count: 6, amount: Math.round(w.amount * 6 * 0.7 / 100) * 100 },
        { key: 'year', interval: 'year', count: 1, amount: Math.round(w.amount * 12 * 0.6 / 100) * 100 },
        { key: 'semester_std', interval: 'month', count: 6, amount: Math.round(w.amount * 6 * 0.85 / 100) * 100 },
        { key: 'year_std', interval: 'year', count: 1, amount: Math.round(w.amount * 12 * 0.8 / 100) * 100 }
      ];
      try { await upsertProductRecord(product); } catch (e: any) { out.push({ warn: 'db_product_failed', message: String(e?.message ?? e) }); }
      const made: any[] = [];
      for (const per of periods) {
        let price = prices.data.find((p) => p.currency === 'eur' && p.recurring?.interval === per.interval && (p.recurring?.interval_count ?? 1) === per.count && p.unit_amount === per.amount);
        if (!price) {
          price = await stripe.prices.create({ product: product.id, currency: 'eur', unit_amount: per.amount, recurring: { interval: per.interval, interval_count: per.count }, nickname: `${w.name} · ${per.key}`, metadata: { hyperadar_plan: w.plan, period: per.key } });
        }
        try { await upsertPriceRecord(price); } catch (e: any) { out.push({ warn: 'db_price_failed', message: String(e?.message ?? e) }); }
        made.push({ period: per.key, price: price.id, amount: per.amount / 100 });
      }
      out.push({ plan: w.plan, product: product.id, prices: made });
    }
    return NextResponse.json({ ok: true, products: out });
  }

  return NextResponse.json({ error: 'unknown_action' }, { status: 400 });
}

// Σετ δοκιμών: αποθήκευση αποτελέσματος (η σελίδα διαχείρισης τρέχει τις δοκιμές και στέλνει τη σύνοψη)
export async function POST(req: NextRequest) {
  const caller = await getCaller();
  if (caller.plan !== 'admin') return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  if (body?.action !== 'qc_suite_save' || !body.summary) return NextResponse.json({ error: 'bad_input' }, { status: 400 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ ok: false });
  const sm = body.summary;
  const r = await fetch(`${url}/rest/v1/hyperadar_usage`, {
    method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: caller.user_id, var: `${Number(sm.passed) || 0}/${Number(sm.total) || 0}`, result_type: 'qc_suite', question: JSON.stringify(sm).slice(0, 60000), model: 'suite' })
  });
  return NextResponse.json({ ok: r.ok });
}
