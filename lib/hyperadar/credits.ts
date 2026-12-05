// Hyperadar — πιστώσεις & πακέτα (server-side μόνο)
// 1 πίστωση = 1 ολοκληρωμένη έρευνα. Τα όρια ανά πακέτο είναι ΕΔΩ η μία αλήθεια·
// το UI απλώς δείχνει ό,τι του επιστρέφει το API.
// Πίνακες: hyperadar_credits (balance/plan/period) + hyperadar_usage (καταγραφή).
// Αν οι πίνακες δεν υπάρχουν ακόμα (migration δεν τρέχει), το σύστημα ΔΕΝ σπάει:
// επιτρέπει τη χρήση και σημαδεύει credits_unavailable για να το δει ο ιδιοκτήτης.

import { createClient } from '@/utils/supabase/server';
import { cookies } from 'next/headers';

export type Plan = 'free' | 'starter' | 'pro' | 'custom' | 'admin';
export type Features = {
  advise: boolean;        // Συμβουλή σε βάθος
  analytics: boolean;     // Χοάνη / heatmap / χάρτης / radar
  persona: boolean;       // Συνθετικός ερωτώμενος
  persona_msgs: number;   // μηνύματα ανά συνθετικό
  max_n: number;          // μέγιστο δείγμα
  credits_month: number;  // μηνιαία ανανέωση
};

export const PLANS: Record<Plan, Features & { label: string; price: string }> = {
  free:    { label: 'Δοκιμή',  price: 'δωρεάν', advise: false, analytics: false, persona: true, persona_msgs: 5,   max_n: 1000, credits_month: 4 }, // η 1η έρευνα παίρνει Pro (βλ. FREE_TOTAL)
  starter: { label: 'Starter', price: '99€',    advise: false, analytics: false, persona: true, persona_msgs: 5,   max_n: 1000, credits_month: 200 },
  pro:     { label: 'Pro',     price: '290€',   advise: true,  analytics: true,  persona: true, persona_msgs: 999, max_n: 2000, credits_month: 600 },
  custom:  { label: 'Custom',  price: '—',      advise: true,  analytics: true,  persona: true, persona_msgs: 999, max_n: 5000, credits_month: 2000 },
  admin:   { label: 'Admin',   price: '—',      advise: true,  analytics: true,  persona: true, persona_msgs: 999, max_n: 5000, credits_month: 999999 }
};

export const FREE_TOTAL = 4; // 1 Pro + 3 Starter

// Δοκιμή: η πρώτη έρευνα τρέχει με όλα τα Pro· μετά Starter-επίπεδο
export function trialProActive(c: Caller, stage: 'run' | 'after'): boolean {
  if (c.plan !== 'free' || !c.user_id) return false;
  return stage === 'run' ? c.credits === FREE_TOTAL : c.credits === FREE_TOTAL - 1;
}

export type Caller = {
  user_id: string | null;
  email: string | null;
  plan: Plan;
  credits: number;          // υπόλοιπο (admin: 999999)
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
    return { user_id: user.id, email: user.email, plan, credits: Number(row.credits) || 0, features: PLANS[plan], plan_until: !subPlan && pre ? pre.until : null, prepaid_orders: user?.app_metadata?.hyperadar_prepaid?.orders ?? [] };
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
  try {
    const r = await fetch(
      `${SR_URL()}/rest/v1/hyperadar_credits?user_id=eq.${encodeURIComponent(caller.user_id)}&credits=gte.${amount}`,
      { method: 'PATCH', headers: srHeaders({ Prefer: 'return=representation' }),
        body: JSON.stringify({ credits: caller.credits - amount, updated_at: new Date().toISOString() }) }
    );
    if (!r.ok) return null;
    const rows = await r.json();
    if (!Array.isArray(rows) || !rows.length) return null; // δεν είχε πίστωση
    // Καταγραφή χρήσης (δεν μπλοκάρει)
    fetch(`${SR_URL()}/rest/v1/hyperadar_usage`, {
      method: 'POST', headers: srHeaders({ Prefer: 'return=minimal' }),
      body: JSON.stringify({ user_id: caller.user_id, question: meta.brief.slice(0, 300), var: 'survey', match: String(meta.n), result_type: amount > 1 ? 'deep_run' : 'run', model: 'gpt-4.1+mini' })
    }).catch(() => {});
    return Number(rows[0].credits);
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
    plan_until: c.plan_until ?? null
  };
}
