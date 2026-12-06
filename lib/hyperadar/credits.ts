// Hyperadar — πιστώσεις & πακέτα (server-side μόνο)
// 1 πίστωση = 1 ολοκληρωμένη έρευνα. Τα όρια ανά πακέτο είναι ΕΔΩ η μία αλήθεια·
// το UI απλώς δείχνει ό,τι του επιστρέφει το API.
// Πίνακες: hyperadar_credits (balance/plan/period) + hyperadar_usage (καταγραφή).
// Αν οι πίνακες δεν υπάρχουν ακόμα (migration δεν τρέχει), το σύστημα ΔΕΝ σπάει:
// επιτρέπει τη χρήση και σημαδεύει credits_unavailable για να το δει ο ιδιοκτήτης.

import { createClient } from '@/utils/supabase/server';
import { cookies } from 'next/headers';
import { createClient as createAdmin } from '@supabase/supabase-js';

export type Plan = 'free' | 'starter' | 'pro' | 'custom' | 'admin';
export type Features = {
  advise: boolean;        // Συμβουλή σε βάθος
  analytics: boolean;     // Χοάνη / heatmap / χάρτης / radar
  ab: boolean;            // Σύγκριση εκδοχών (A/B)
  csv: boolean;           // Λήψη αποτελεσμάτων σε CSV
  extras: boolean;        // Αγορά έξτρα ερευνών χωρίς αλλαγή πακέτου
  persona: boolean;       // Συνθετικός ερωτώμενος
  persona_msgs: number;   // μηνύματα ανά συνθετικό
  max_n: number;          // μέγιστο δείγμα
  credits_month: number;  // μηνιαία ανανέωση
};

export const PLANS: Record<Plan, Features & { label: string; price: string }> = {
  free:    { label: 'Δοκιμή',  price: 'δωρεάν', advise: false, analytics: false, ab: false, csv: false, extras: false, persona: true, persona_msgs: 5,   max_n: 100,  credits_month: 4 }, // η 1η έρευνα παίρνει Pro (βλ. FREE_TOTAL)
  starter: { label: 'Starter', price: '99€',    advise: false, analytics: false, ab: false, csv: false, extras: true,  persona: true, persona_msgs: 5,   max_n: 1000, credits_month: 30 },
  pro:     { label: 'Pro',     price: '290€',   advise: true,  analytics: true,  ab: true,  csv: true,  extras: true,   persona: true, persona_msgs: 999, max_n: 2000, credits_month: 100 },
  custom:  { label: 'Custom',  price: '—',      advise: true,  analytics: true,  ab: true,  csv: true,  extras: true,   persona: true, persona_msgs: 999, max_n: 5000, credits_month: 2000 },
  admin:   { label: 'Admin',   price: '—',      advise: true,  analytics: true,  ab: true,  csv: true,  extras: true,   persona: true, persona_msgs: 999, max_n: 5000, credits_month: 999999 }
};

export const FREE_TOTAL = 4; // 1 Pro + 3 Starter
export const FREE_MAX_N = 100; // δωρεάν: έως 100 ερωτώμενοι ανά έρευνα (και στην 1η, που έχει όλα τα Pro)

// Τα χαρακτηριστικά που ισχύουν για ΑΥΤΗ την έρευνα (η 1η δωρεάν παίρνει Pro, αλλά με 100 ερωτώμενους)
export function effectiveFeatures(c: Caller, stage: 'run' | 'after'): Features {
  if (trialProActive(c, stage)) return { ...PLANS.pro, max_n: FREE_MAX_N, credits_month: PLANS.free.credits_month, extras: false };
  return c.features;
}

// Δοκιμή: η πρώτη έρευνα τρέχει με όλα τα Pro· μετά Starter-επίπεδο
export function trialProActive(c: Caller, stage: 'run' | 'after'): boolean {
  if (c.plan !== 'free' || !c.user_id) return false;
  const m = c.monthly ?? c.credits;
  return stage === 'run' ? m === FREE_TOTAL : m === FREE_TOTAL - 1;
}

export type Caller = {
  user_id: string | null;
  email: string | null;
  plan: Plan;
  credits: number;          // συνολικό υπόλοιπο = μηνιαίες + έξτρα (admin: 999999)
  monthly?: number;         // πιστώσεις του πακέτου (ανανεώνονται κάθε μήνα)
  extra?: number;           // έξτρα έρευνες που αγοράστηκαν (δεν λήγουν με την ανανέωση)
  extra_orders?: string[];
  features: Features;
  credits_unavailable?: boolean; // οι πίνακες δεν υπάρχουν — επιτρέπουμε, αλλά το λέμε
  plan_until?: string | null;     // προπληρωμένο πακέτο (Polar/τιμολόγιο): ισχύει έως
  prepaid_orders?: string[];      // παραγγελίες που έχουν ήδη ενεργοποιηθεί (για συμφωνία με Polar)
  tester?: boolean;               // λογαριασμός δοκιμών: απεριόριστες έρευνες, διακόπτης Starter/Pro
};

export const TESTER_VIEW_COOKIE = 'hr_view';

// Προπληρωμένο πακέτο (εφάπαξ, χωρίς αυτόματη ανανέωση) — αποθηκεύεται στο app_metadata του χρήστη
function prepaidOf(user: any): { plan: Plan; until: string } | null {
  const p = user?.app_metadata?.hyperadar_prepaid;
  if (!p || !p.until || !(p.plan in PLANS)) return null;
  return new Date(p.until).getTime() > Date.now() ? { plan: p.plan as Plan, until: String(p.until) } : null;
}

// Έξτρα έρευνες (top-up) — app_metadata.hyperadar_extra = { credits, orders }
export function extraOf(user: any): { credits: number; orders: string[] } {
  const e = user?.app_metadata?.hyperadar_extra;
  return { credits: Math.max(0, Number(e?.credits) || 0), orders: Array.isArray(e?.orders) ? e.orders : [] };
}
function srAdmin() {
  return createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL || '', process.env.SUPABASE_SERVICE_ROLE_KEY || '', { auth: { persistSession: false } });
}
// Πρόσθεση (θετικό) ή αφαίρεση (αρνητικό) έξτρα ερευνών. Με orderRef: δεν ξαναμετράει την ίδια παραγγελία.
export async function changeExtra(userId: string, delta: number, orderRef?: string): Promise<{ ok: boolean; credits: number; already?: boolean }> {
  const ad = srAdmin();
  const { data, error } = await ad.auth.admin.getUserById(userId);
  if (error || !data?.user) return { ok: false, credits: 0 };
  const meta: any = data.user.app_metadata ?? {};
  const cur = extraOf(data.user);
  if (orderRef && cur.orders.includes(orderRef)) return { ok: true, credits: cur.credits, already: true };
  const next = cur.credits + delta;
  if (next < 0) return { ok: false, credits: cur.credits };
  const orders = orderRef ? [...cur.orders, orderRef].slice(-100) : cur.orders;
  const { error: e2 } = await ad.auth.admin.updateUserById(userId, { app_metadata: { ...meta, hyperadar_extra: { credits: next, orders } } });
  if (e2) return { ok: false, credits: cur.credits };
  return { ok: true, credits: next };
}

const SR_URL = () => process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SR_KEY = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const srHeaders = (extra: Record<string, string> = {}) => ({
  apikey: SR_KEY(), Authorization: `Bearer ${SR_KEY()}`, 'content-type': 'application/json', ...extra
});

function isAdmin(email: string | null) {
  if (!email) return false;
  const admins = (process.env.NORAYA_ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  return admins.includes(email.toLowerCase());
}

// Πακέτο από ενεργή συνδρομή Stripe (όνομα προϊόντος περιέχει Starter/Pro/Custom)
async function planFromSubscription(userId: string): Promise<Plan | null> {
  try {
    const r = await fetch(
      `${SR_URL()}/rest/v1/subscriptions?select=status,prices(products(name))&user_id=eq.${encodeURIComponent(userId)}&status=in.(active,trialing)&limit=1`,
      { headers: srHeaders(), cache: 'no-store' }
    );
    if (!r.ok) return null;
    const rows = await r.json();
    const name = String(rows?.[0]?.prices?.products?.name ?? '').toLowerCase();
    if (!name) return null;
    if (name.includes('custom') || name.includes('enterprise')) return 'custom';
    if (name.includes('pro')) return 'pro';
    if (name.includes('starter')) return 'starter';
    return null;
  } catch { return null; }
}

function monthKey(d = new Date()) { return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`; }

export async function getCaller(): Promise<Caller> {
  let user: any = null;
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    user = data?.user ?? null;
  } catch { user = null; }

  if (!user) return { user_id: null, email: null, plan: 'free', credits: 0, features: PLANS.free };
  if (isAdmin(user.email)) return { user_id: user.id, email: user.email, plan: 'admin', credits: 999999, features: PLANS.admin };
  // Λογαριασμός δοκιμών (συνεργάτης): βλέπει ακριβώς ό,τι ο πελάτης του Starter ή του Pro, χωρίς όριο ερευνών
  if (user?.app_metadata?.hyperadar_tester) {
    let view: Plan = 'pro';
    try { const v = cookies().get(TESTER_VIEW_COOKIE)?.value; if (v === 'starter' || v === 'pro') view = v; } catch { /* */ }
    return { user_id: user.id, email: user.email, plan: view, credits: 999999, features: PLANS[view], tester: true };
  }

  if (!SR_URL() || !SR_KEY()) return { user_id: user.id, email: user.email, plan: 'free', credits: PLANS.free.credits_month, features: PLANS.free, credits_unavailable: true };

  try {
    const r = await fetch(`${SR_URL()}/rest/v1/hyperadar_credits?select=credits,plan,period_start&user_id=eq.${encodeURIComponent(user.id)}&limit=1`,
      { headers: srHeaders(), cache: 'no-store' });
    if (!r.ok) return { user_id: user.id, email: user.email, plan: 'free', credits: PLANS.free.credits_month, features: PLANS.free, credits_unavailable: true };
    const rows = await r.json();
    let row = Array.isArray(rows) ? rows[0] : null;

    // Πακέτο: συνδρομή Stripe → προπληρωμένο πακέτο → custom (χειροκίνητο) → δωρεάν
    const subPlan = await planFromSubscription(user.id);
    const pre = prepaidOf(user);
    let plan: Plan = (subPlan ?? pre?.plan ?? (row?.plan === 'custom' ? 'custom' : 'free'));
    if (!(plan in PLANS)) plan = 'free';

    if (!row) {
      // Πρώτη φορά: άνοιγμα λογαριασμού με τις δωρεάν πιστώσεις του πακέτου
      const credits = PLANS[plan].credits_month;
      await fetch(`${SR_URL()}/rest/v1/hyperadar_credits`, {
        method: 'POST', headers: srHeaders({ Prefer: 'return=minimal' }),
        body: JSON.stringify({ user_id: user.id, credits, plan, period_start: monthKey() })
      });
      row = { credits, plan, period_start: monthKey() };
    } else if (plan !== 'free' && String(row.period_start ?? '') < monthKey()) {
      // Νέος μήνας σε πληρωμένο πακέτο → ανανέωση
      const credits = PLANS[plan].credits_month;
      await fetch(`${SR_URL()}/rest/v1/hyperadar_credits?user_id=eq.${encodeURIComponent(user.id)}`, {
        method: 'PATCH', headers: srHeaders({ Prefer: 'return=minimal' }),
        body: JSON.stringify({ credits, plan, period_start: monthKey(), updated_at: new Date().toISOString() })
      });
      row = { ...row, credits, plan };
    } else if (row.plan !== plan) {
      await fetch(`${SR_URL()}/rest/v1/hyperadar_credits?user_id=eq.${encodeURIComponent(user.id)}`, {
        method: 'PATCH', headers: srHeaders({ Prefer: 'return=minimal' }),
        body: JSON.stringify({ plan, updated_at: new Date().toISOString() })
      });
    }
    const ex = extraOf(user);
    const monthly = Number(row.credits) || 0;
    return { user_id: user.id, email: user.email, plan, credits: monthly + ex.credits, monthly, extra: ex.credits, extra_orders: ex.orders, features: PLANS[plan], plan_until: !subPlan && pre ? pre.until : null, prepaid_orders: user?.app_metadata?.hyperadar_prepaid?.orders ?? [] };
  } catch {
    return { user_id: user.id, email: user.email, plan: 'free', credits: PLANS.free.credits_month, features: PLANS.free, credits_unavailable: true };
  }
}

// Ξόδεμα 1 πίστωσης — ατομικά (μόνο αν credits >= 1). Επιστρέφει το νέο υπόλοιπο ή null.
export async function spendCredit(caller: Caller, meta: { brief: string; n: number }, amount = 1): Promise<number | null> {
  if (caller.plan === 'admin') return caller.credits;
  if (caller.tester) {
    fetch(`${SR_URL()}/rest/v1/hyperadar_usage`, {
      method: 'POST', headers: srHeaders({ Prefer: 'return=minimal' }),
      body: JSON.stringify({ user_id: caller.user_id, question: meta.brief.slice(0, 300), var: 'survey', match: String(meta.n), result_type: 'run', model: 'tester:' + caller.plan })
    }).catch(() => {});
    return caller.credits;
  }
  if (!caller.user_id || caller.credits_unavailable) return caller.credits; // χωρίς πίνακες: επιτρέπουμε
  const log = () => fetch(`${SR_URL()}/rest/v1/hyperadar_usage`, {
    method: 'POST', headers: srHeaders({ Prefer: 'return=minimal' }),
    body: JSON.stringify({ user_id: caller.user_id, question: meta.brief.slice(0, 300), var: 'survey', match: String(meta.n), result_type: amount > 1 ? 'deep_run' : 'run', model: 'gpt-4.1+mini' })
  }).catch(() => {});
  const monthly = caller.monthly ?? caller.credits;
  const extra = caller.extra ?? 0;
  try {
    // Πρώτα από τις μηνιαίες πιστώσεις του πακέτου· αν δεν φτάνουν, από τις έξτρα έρευνες
    if (monthly < amount) {
      if (extra < amount) return null;
      const x = await changeExtra(caller.user_id, -amount);
      if (!x.ok) return null;
      log();
      return monthly + x.credits;
    }
    const r = await fetch(
      `${SR_URL()}/rest/v1/hyperadar_credits?user_id=eq.${encodeURIComponent(caller.user_id)}&credits=gte.${amount}`,
      { method: 'PATCH', headers: srHeaders({ Prefer: 'return=representation' }),
        body: JSON.stringify({ credits: monthly - amount, updated_at: new Date().toISOString() }) }
    );
    if (!r.ok) return null;
    const rows = await r.json();
    if (!Array.isArray(rows) || !rows.length) return null; // δεν είχε πίστωση
    log();
    return Number(rows[0].credits) + extra;
  } catch { return null; }
}

export function publicCaller(c: Caller) {
  return {
    logged_in: Boolean(c.user_id),
    plan: c.plan,
    plan_label: PLANS[c.plan].label,
    credits: c.plan === 'admin' || c.tester ? null : c.credits,
    tester: Boolean(c.tester),
    features: c.features,
    credits_unavailable: Boolean(c.credits_unavailable),
    plan_until: c.plan_until ?? null,
    extra: c.plan === 'admin' || c.tester ? 0 : (c.extra ?? 0),
    trial_next: trialProActive(c, 'run') // η επόμενη έρευνα τρέχει με όλα τα Pro (1η δωρεάν)
  };
}
