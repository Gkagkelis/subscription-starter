import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Hyperadar — τα πακέτα όπως είναι στη βάση (προϊόντα Stripe με metadata.hyperadar=1)
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ ok: false, plans: {} });
  const r = await fetch(
    `${url}/rest/v1/products?select=*,prices(*)&active=eq.true&metadata->>hyperadar=eq.1`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' }
  );
  if (!r.ok) return NextResponse.json({ ok: false, plans: {} });
  const products = await r.json();
  const plans: Record<string, any> = {};
  for (const p of products) {
    const plan = String(p.metadata?.hyperadar_plan ?? '').toLowerCase();
    if (!plan) continue;
    const prices = (p.prices ?? []).filter((x: any) => x.active && x.currency === 'eur');
    const byPeriod = (key: string) => prices.find((x: any) => String(x.metadata?.period ?? '') === key) ?? null;
    const pick = (interval: string, count: number) => prices.find((x: any) => x.interval === interval && (x.interval_count ?? 1) === count && !String(x.metadata?.period ?? '').endsWith('_std')) ?? null;
    plans[plan] = {
      product: p,
      month: byPeriod('month') ?? pick('month', 1),
      semester: byPeriod('semester') ?? pick('month', 6),
      year: byPeriod('year') ?? pick('year', 1),
      semester_std: byPeriod('semester_std'),
      year_std: byPeriod('year_std')
    };
  }
  return NextResponse.json({ ok: true, plans });
}
