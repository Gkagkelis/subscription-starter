// HYPERADAR 2027 — Billing API (Φάση 5/6). Πληρωμές ΜΟΝΟ στο sandbox του Polar μέχρι ρητό «ναι» του ιδιοκτήτη.
// GET  → δεδομένα σελίδας τιμών από τον κατάλογο (μία πηγή αλήθειας) + αν διατίθεται το One + αν είναι ανοιχτές οι αγορές
// POST → { action: 'checkout', plan, period }            (συνδεδεμένος χρήστης· έλεγχος στο backend ΠΡΙΝ τη δημιουργία checkout)
//        { action: 'check' | 'sync' }                    (admin· συμφωνία καταλόγου ↔ Polar / δημιουργία όσων λείπουν στο sandbox)
import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';
import { CATALOG, type PlanId } from '@/lib/hyperadar/plans2027';
import { productSpecs, agreementIssues, polarCreateBody, checkoutCheck, type ProductMeta } from '@/lib/hyperadar/billing';
import { flags, serviceDb, entitlementsOf } from '@/lib/hyperadar/engine2027';
import { newPagesVisible } from '@/lib/hyperadar/publicRoutes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ΞΕΧΩΡΙΣΤΟ κλειδί sandbox για το 2027 — ποτέ το κλειδί παραγωγής του σημερινού Hyperadar
const SANDBOX = () => process.env.HYPERADAR_POLAR_SANDBOX_TOKEN || '';
const PROD_OK = () => process.env.HYPERADAR_BILLING_2027_PRODUCTION === '1';
async function polar(path: string, init: RequestInit = {}) {
  const prod = PROD_OK();
  const token = prod ? process.env.POLAR_ACCESS_TOKEN : SANDBOX();
  if (!token) throw new Error('no_polar_token');
  const r = await fetch(`${prod ? 'https://api.polar.sh' : 'https://sandbox-api.polar.sh'}${path}`, { ...init, cache: 'no-store', headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers || {}) } });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = { raw: t.slice(0, 200) }; }
  if (!r.ok) throw new Error(`polar ${r.status}: ${JSON.stringify(d).slice(0, 200)}`);
  return d;
}
async function setting(key: string): Promise<any> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '', k = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  try { const r = await fetch(`${url}/rest/v1/hyperadar_settings?select=value&key=eq.${encodeURIComponent(key)}`, { headers: { apikey: k, Authorization: `Bearer ${k}` }, cache: 'no-store' }); const j = r.ok ? await r.json() : []; return j?.[0]?.value ?? null; } catch { return null; }
}
async function listProducts() {
  const out: any[] = [];
  for (let page = 1; page <= 10; page++) { const d = await polar(`/v1/products/?limit=100&page=${page}&is_archived=false`); out.push(...(d?.items ?? [])); if ((d?.items ?? []).length < 100) break; }
  return out;
}

export async function GET(req: NextRequest) {
  if (!newPagesVisible(req.headers.get('host'))) return NextResponse.json({ error: 'not_found' }, { status: 404 });   // πριν το λανσάρισμα: τίποτα νέο ορατό στο hyperadar.eu
  const launch = flags.billing() ? await setting('launch_date') : null;
  const launch_date = typeof launch === 'string' ? launch : launch?.date ?? null;
  const now = Date.now();
  const oneOpen = Boolean(launch_date && now >= new Date(launch_date).getTime() && now <= new Date(launch_date).getTime() + (CATALOG.one.promo?.window_days ?? 90) * 864e5);
  const plans = Object.values(CATALOG).filter((p) => p.public && p.family !== 'legacy').map((p) => ({
    id: p.id, name: p.name, family: p.family, message: p.message, prices: p.prices, validity_days: p.validity_days ?? null, rights: p.rights ?? null,
    credits_month: p.credits_month ?? null, types: p.types, users: p.users, extra_credits: p.extra_credits ?? null,
    available: p.id === 'one' ? oneOpen : true
  }));
  return NextResponse.json({ ok: true, catalog: CATALOG.one.version, plans, one: { open: oneOpen, launch_date, window_days: CATALOG.one.promo?.window_days ?? 90 },
    purchases_open: flags.billing() && (PROD_OK() || Boolean(SANDBOX())), mode: PROD_OK() ? 'production' : 'sandbox' });
}

export async function POST(req: NextRequest) {
  let b: any; try { b = await req.json(); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  const caller: any = await getCaller();
  const action = String(b?.action ?? '');
  if (action === 'check' || action === 'sync') {
    if (caller.plan !== 'admin') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    if (PROD_OK()) return NextResponse.json({ error: 'production_sync_requires_manual_approval' }, { status: 409 });
    const specs = productSpecs();
    let products: any[]; try { products = await listProducts(); } catch (e: any) { return NextResponse.json({ error: String(e?.message ?? e) }, { status: 502 }); }
    const issues = agreementIssues(specs, products);
    if (action === 'check') return NextResponse.json({ ok: issues.length === 0, issues, specs: specs.length, products: products.length });
    const made: string[] = [];
    for (const s of specs) if (issues.some((i) => i.key === s.key && /λείπει/.test(i.issue))) { const d = await polar('/v1/products/', { method: 'POST', body: JSON.stringify(polarCreateBody(s)) }); made.push(`${s.key} → ${d?.id}`); }
    const after = agreementIssues(specs, await listProducts());
    return NextResponse.json({ ok: after.length === 0, made, issues: after });   // διαφορές τιμής/ΦΠΑ ΔΕΝ «διορθώνονται» αυτόματα — απόφαση admin
  }
  if (action === 'checkout') {
    if (!flags.billing() || !(PROD_OK() || SANDBOX())) return NextResponse.json({ error: 'purchases_closed', message: 'Οι αγορές των νέων πακέτων ανοίγουν με το λανσάρισμα.' }, { status: 409 });
    if (!caller.user_id) return NextResponse.json({ error: 'login' }, { status: 401 });
    const plan = String(b?.plan ?? '') as PlanId | 'extra'; const period = String(b?.period ?? 'once');
    const spec = productSpecs().find((s) => s.meta.plan === plan && s.meta.period === period);
    if (!spec) return NextResponse.json({ error: 'unknown_product' }, { status: 400 });
    const ents = await entitlementsOf(caller.user_id);
    const launch = await setting('launch_date');
    const hasOne = plan === 'one' ? Boolean(await serviceDb().fn('hyperadar_has_plan', { p_account: caller.user_id, p_plan: 'one' }).catch(() => true)) : false;
    const chk = checkoutCheck(spec.meta as ProductMeta, { ents: ents as any, hasOne, launch_date: typeof launch === 'string' ? launch : launch?.date ?? null, now: new Date().toISOString() });
    if (!chk.ok) return NextResponse.json({ error: 'not_allowed', message: chk.message }, { status: 409 });
    const products = await listProducts();
    if (agreementIssues([spec], products).length) return NextResponse.json({ error: 'catalog_mismatch', message: 'Η αγορά δεν είναι διαθέσιμη αυτή τη στιγμή.' }, { status: 409 });   // ποτέ άλλη τιμή στο Polar
    const product = products.find((p) => p.metadata?.hyperadar_key === spec.key);
    const origin = req.headers.get('origin') || `https://${req.headers.get('host')}`;
    const d = await polar('/v1/checkouts/', { method: 'POST', body: JSON.stringify({ products: [product.id], success_url: `${origin}/simulator/pricing-2027?checkout_id={CHECKOUT_ID}`, customer_email: caller.email ?? undefined, external_customer_id: caller.user_id, metadata: { user_id: caller.user_id, hyperadar: '2027' } }) });
    return NextResponse.json({ ok: true, url: d.url, mode: PROD_OK() ? 'production' : 'sandbox' });
  }
  return NextResponse.json({ error: 'unknown_action' }, { status: 400 });
}
