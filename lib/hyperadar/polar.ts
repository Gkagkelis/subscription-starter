// Hyperadar — πληρωμές μέσω Polar (Merchant of Record), ΕΦΑΠΑΞ πακέτα χωρίς αυτόματη ανανέωση.
// Ο πελάτης πληρώνει μία φορά «Pro — 3 μήνες» και παίρνει Pro έως συγκεκριμένη ημερομηνία.
// Η ενεργοποίηση γράφεται στο app_metadata του χρήστη (Supabase Auth) — δεν χρειάζεται νέος πίνακας.
//
// Ρυθμίσεις (Vercel → Environment Variables):
//   POLAR_ACCESS_TOKEN   token οργανισμού από Polar → Settings → Developers
//   POLAR_SERVER         'sandbox' (προεπιλογή, δοκιμαστικό) ή 'production'
//   POLAR_WEBHOOK_SECRET (προαιρετικό) για ενεργοποίηση ακόμα κι αν ο πελάτης κλείσει τη σελίδα

import { createClient as createAdmin } from '@supabase/supabase-js';
import { createHmac, timingSafeEqual } from 'crypto';
import { PLANS, type Plan, changeExtra } from '@/lib/hyperadar/credits';

export type Period = 'month' | 'quarter' | 'semester' | 'year' | 'semester_std' | 'year_std';
export const PERIOD_MONTHS: Record<Period, number> = { month: 1, quarter: 3, semester: 6, year: 12, semester_std: 6, year_std: 12 };
const PERIOD_DISC: Record<Period, number> = { month: 1, quarter: 1, semester: 0.7, year: 0.6, semester_std: 0.85, year_std: 0.8 };
const PERIOD_LABEL: Record<Period, string> = { month: '1 μήνας', quarter: '3 μήνες', semester: '6 μήνες', year: '12 μήνες', semester_std: '6 μήνες', year_std: '12 μήνες' };
export const BASE_EUR: Record<'starter' | 'pro', number> = { starter: 99, pro: 290 };

export function packageAmountEur(plan: 'starter' | 'pro', period: Period) {
  return Math.round(BASE_EUR[plan] * PERIOD_MONTHS[period] * PERIOD_DISC[period]);
}

export function polarConfigured() { return Boolean(process.env.POLAR_ACCESS_TOKEN); }
export function polarMode(): 'sandbox' | 'production' { return process.env.POLAR_SERVER === 'production' ? 'production' : 'sandbox'; }
const API = () => (polarMode() === 'production' ? 'https://api.polar.sh' : 'https://sandbox-api.polar.sh');

async function polar(path: string, init: RequestInit = {}) {
  const r = await fetch(`${API()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.POLAR_ACCESS_TOKEN}`, 'content-type': 'application/json', ...(init.headers || {}) },
    cache: 'no-store'
  });
  const text = await r.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 300) }; }
  if (!r.ok) throw new Error(`polar ${r.status}: ${JSON.stringify(data).slice(0, 300)}`);
  return data;
}

// ——— Προϊόντα ———
export type PolarPackage = { id: string; plan: 'starter' | 'pro'; period: Period; months: number; amount: number };

export async function listPackages(): Promise<PolarPackage[]> {
  const out: PolarPackage[] = [];
  let page = 1;
  for (;;) {
    const d = await polar(`/v1/products/?limit=100&page=${page}&is_archived=false`);
    for (const p of d?.items ?? []) {
      const m = p.metadata ?? {};
      if (String(m.hyperadar ?? '') !== '1') continue;
      const plan = m.hyperadar_plan as 'starter' | 'pro';
      const period = m.period as Period;
      if (!(plan in BASE_EUR) || !(period in PERIOD_MONTHS)) continue;
      const price = (p.prices ?? []).find((x: any) => x.amount_type === 'fixed');
      out.push({ id: p.id, plan, period, months: PERIOD_MONTHS[period], amount: Math.round((price?.price_amount ?? 0) / 100) });
    }
    const max = d?.pagination?.max_page ?? 1;
    if (page >= max) break;
    page += 1;
  }
  return out;
}

// ——— Έξτρα έρευνες (top-up): εφάπαξ, χωρίς αλλαγή πακέτου, δεν λήγουν με τη μηνιαία ανανέωση ———
export const EXTRA_PACKS: Record<string, number> = { '10': 39, '25': 89 }; // έρευνες → €
export type PolarExtra = { id: string; surveys: number; amount: number };
export async function listExtras(): Promise<PolarExtra[]> {
  const out: PolarExtra[] = [];
  let page = 1;
  for (;;) {
    const d = await polar(`/v1/products/?limit=100&page=${page}&is_archived=false`);
    for (const p of d?.items ?? []) {
      const m = p.metadata ?? {};
      if (String(m.hyperadar ?? '') !== '1' || !m.hyperadar_extra) continue;
      const surveys = Number(m.hyperadar_extra);
      if (!(surveys > 0)) continue;
      const price = (p.prices ?? []).find((x: any) => x.amount_type === 'fixed');
      out.push({ id: p.id, surveys, amount: Math.round((price?.price_amount ?? 0) / 100) });
    }
    const max = d?.pagination?.max_page ?? 1;
    if (page >= max) break;
    page += 1;
  }
  return out.sort((a, b) => a.surveys - b.surveys);
}

// Δημιουργεί ό,τι λείπει (ασφαλές να τρέξει πολλές φορές)
export async function ensurePackages() {
  const have = await listPackages();
  const made: any[] = [];
  const haveX = await listExtras();
  for (const [k, amount] of Object.entries(EXTRA_PACKS)) {
    const surveys = Number(k);
    const ex = haveX.find((h) => h.surveys === surveys && h.amount === amount);
    if (ex) { made.push({ extra: surveys, amount, id: ex.id, status: 'υπάρχει' }); continue; }
    const p = await polar('/v1/products/', {
      method: 'POST',
      body: JSON.stringify({
        name: `Hyperadar — ${surveys} έξτρα έρευνες`,
        description: `${surveys} επιπλέον έρευνες στο πακέτο σου, χωρίς αλλαγή πακέτου. Δεν λήγουν με τη μηνιαία ανανέωση. Εφάπαξ πληρωμή.`,
        prices: [{ amount_type: 'fixed', price_amount: amount * 100, price_currency: 'eur' }],
        metadata: { hyperadar: '1', hyperadar_extra: String(surveys) }
      })
    });
    made.push({ extra: surveys, amount, id: p.id, status: 'δημιουργήθηκε' });
  }
  for (const plan of ['starter', 'pro'] as const) {
    for (const period of Object.keys(PERIOD_MONTHS) as Period[]) {
      const amount = packageAmountEur(plan, period);
      const exists = have.find((h) => h.plan === plan && h.period === period && h.amount === amount);
      if (exists) { made.push({ plan, period, amount, id: exists.id, status: 'υπάρχει' }); continue; }
      const std = period.endsWith('_std');
      const p = await polar('/v1/products/', {
        method: 'POST',
        body: JSON.stringify({
          name: `Hyperadar ${PLANS[plan].label} — ${PERIOD_LABEL[period]}${std ? '' : period === 'semester' || period === 'year' ? ' · Early Access' : ''}`,
          description: `Πρόσβαση ${PLANS[plan].label} για ${PERIOD_LABEL[period]}. Εφάπαξ πληρωμή — χωρίς αυτόματη ανανέωση.`,
          prices: [{ amount_type: 'fixed', price_amount: amount * 100, price_currency: 'eur' }],
          metadata: { hyperadar: '1', hyperadar_plan: plan, period, months: PERIOD_MONTHS[period] }
        })
      });
      made.push({ plan, period, amount, id: p.id, status: 'δημιουργήθηκε' });
    }
  }
  return made;
}

// ——— Checkout ———
export async function createCheckout(opts: { productId: string; userId: string; email: string | null; origin: string }) {
  const d = await polar('/v1/checkouts/', {
    method: 'POST',
    body: JSON.stringify({
      products: [opts.productId],
      success_url: `${opts.origin}/simulator/pricing/thanks?checkout_id={CHECKOUT_ID}`,
      customer_email: opts.email ?? undefined,
      external_customer_id: opts.userId,
      metadata: { user_id: opts.userId },
      allow_discount_codes: true
    })
  });
  return { id: d.id as string, url: d.url as string };
}

export async function getCheckout(id: string) { return polar(`/v1/checkouts/${encodeURIComponent(id)}`); }

// ——— Ενεργοποίηση πακέτου (κοινή για επιστροφή από checkout, webhook και χειροκίνητη) ———
function admin() {
  return createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL || '', process.env.SUPABASE_SERVICE_ROLE_KEY || '', { auth: { persistSession: false } });
}
const SR_URL = () => process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const srHeaders = () => ({ apikey: process.env.SUPABASE_SERVICE_ROLE_KEY || '', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY || ''}`, 'content-type': 'application/json' });
function monthKey(d = new Date()) { return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`; }

export type Prepaid = { plan: Plan; until: string; orders?: string[] };

export function addMonths(fromIso: string, months: number) {
  const d = new Date(fromIso);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString();
}

// Παράταση: αν έχει ήδη ενεργό πακέτο, οι νέοι μήνες προστίθενται στο τέλος του
export async function activatePrepaid(opts: { userId: string; plan: Plan; months: number; orderRef: string }) {
  const ad = admin();
  const { data, error } = await ad.auth.admin.getUserById(opts.userId);
  if (error || !data?.user) throw new Error('user_not_found');
  const meta: any = data.user.app_metadata ?? {};
  const cur: Prepaid | undefined = meta.hyperadar_prepaid;
  const orders = cur?.orders ?? [];
  if (orders.includes(opts.orderRef)) return { already: true, prepaid: cur };

  const now = new Date().toISOString();
  const start = cur && cur.until > now ? cur.until : now;
  // Αναβάθμιση Starter→Pro: ισχύει το ανώτερο πακέτο
  const plan: Plan = cur && cur.until > now && cur.plan === 'pro' ? 'pro' : opts.plan;
  const prepaid: Prepaid = { plan, until: addMonths(start, opts.months), orders: [...orders, opts.orderRef].slice(-50) };
  const { error: e2 } = await ad.auth.admin.updateUserById(opts.userId, { app_metadata: { ...meta, hyperadar_prepaid: prepaid } });
  if (e2) throw new Error('update_failed');

  // Γέμισμα πιστώσεων τώρα (μετά ανανεώνονται κάθε μήνα όσο ισχύει το πακέτο)
  const credits = PLANS[plan].credits_month;
  await fetch(`${SR_URL()}/rest/v1/hyperadar_credits?on_conflict=user_id`, {
    method: 'POST', headers: { ...srHeaders(), Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: opts.userId, credits, plan, period_start: monthKey(), updated_at: now })
  }).catch(() => {});
  return { already: false, prepaid };
}

// Ενεργοποίηση από checkout του Polar — μόνο αν η πληρωμή πέτυχε
export async function activateFromCheckout(checkoutId: string, expectUserId?: string) {
  const c = await getCheckout(checkoutId);
  if (c?.status !== 'succeeded') return { ok: false, status: c?.status ?? 'unknown' };
  const userId = String(c?.metadata?.user_id ?? c?.external_customer_id ?? '');
  if (!userId) return { ok: false, status: 'no_user' };
  if (expectUserId && expectUserId !== userId) return { ok: false, status: 'other_user' };
  const productId = c?.product_id ?? c?.product?.id;
  const pkgs = await listPackages();
  const pkg = pkgs.find((p) => p.id === productId);
  if (!pkg) {
    const x = (await listExtras()).find((e) => e.id === productId);
    if (!x) return { ok: false, status: 'unknown_product' };
    const r = await changeExtra(userId, x.surveys, `polar:${checkoutId}`);
    if (!r.ok) return { ok: false, status: 'update_failed' };
    return { ok: true, extra: x.surveys, extra_total: r.credits, already: Boolean(r.already) };
  }
  const r = await activatePrepaid({ userId, plan: pkg.plan, months: pkg.months, orderRef: `polar:${checkoutId}` });
  return { ok: true, plan: r.prepaid?.plan, until: r.prepaid?.until, already: r.already };
}

// ——— Συμφωνία με το Polar (χωρίς webhook) ———
// Αν ο πελάτης πλήρωσε αλλά έκλεισε τη σελίδα πριν την επιστροφή, την επόμενη φορά που ανοίγει
// το Studio ρωτάμε το Polar για τις πληρωμένες παραγγελίες του και ενεργοποιούμε ό,τι λείπει.
export async function reconcileUser(userId: string, knownOrders: string[] = []) {
  if (!polarConfigured() || !userId) return 0;
  const d = await polar(`/v1/orders/?external_customer_id=${encodeURIComponent(userId)}&status=paid&limit=50`);
  const items: any[] = d?.items ?? [];
  const pending = items.filter((o) => o.checkout_id && !knownOrders.includes(`polar:${o.checkout_id}`));
  if (!pending.length) return 0;
  const pkgs = await listPackages();
  let extras: PolarExtra[] | null = null;
  let n = 0;
  // παλαιότερη πρώτα, ώστε οι μήνες να μπαίνουν με τη σειρά
  for (const o of pending.reverse()) {
    const pkg = pkgs.find((p) => p.id === o.product_id);
    if (!pkg) {
      if (!extras) extras = await listExtras();
      const x = extras.find((e) => e.id === o.product_id);
      if (x) { const r = await changeExtra(userId, x.surveys, `polar:${o.checkout_id}`); if (r.ok && !r.already) n += 1; }
      continue;
    }
    const r = await activatePrepaid({ userId, plan: pkg.plan, months: pkg.months, orderRef: `polar:${o.checkout_id}` });
    if (!r.already) n += 1;
  }
  return n;
}

// ——— Webhook (Standard Webhooks, όπως το Polar SDK) ———
export function verifyWebhook(body: string, headers: Headers, secretOverride?: string): boolean {
  const secret = secretOverride ?? process.env.POLAR_WEBHOOK_SECRET;
  if (!secret) return false;
  const id = headers.get('webhook-id'), ts = headers.get('webhook-timestamp'), sigs = headers.get('webhook-signature');
  if (!id || !ts || !sigs) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const expected = createHmac('sha256', Buffer.from(secret, 'utf-8')).update(`${id}.${ts}.${body}`).digest();
  return sigs.split(' ').some((s) => {
    const [, b64] = s.split(',');
    if (!b64) return false;
    const got = Buffer.from(b64, 'base64');
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}
