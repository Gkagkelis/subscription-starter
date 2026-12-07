// HYPERADAR 2027 — Σύνδεση του νέου Credit Engine / Studio / κόστους AI με τον server (Φάση 2)
// ΟΛΑ πίσω από flags, ΚΛΕΙΣΤΑ από προεπιλογή. Με κλειστά flags η παραγωγή συμπεριφέρεται ακριβώς όπως σήμερα (credits.ts).
//   HYPERADAR_LEDGER=1   → χρεώσεις μέσω λογιστηρίου (δέσμευση → χρέωση/αποδέσμευση) + αποθήκευση ερευνών στο Studio
//   HYPERADAR_COSTLOG=1  → μόνιμη καταγραφή κόστους AI ανά κλήση (P-02: ενεργοποίηση στην παραγωγή ΜΟΝΟ με «ναι» ιδιοκτήτη)
//   HYPERADAR_INTEL=1    → Φάση 3: /api/hyperadar/intel (Insights · Advisor · Strategic) — χρειάζεται LEDGER=1 και migration 004
// Προϋπόθεση και για τα δύο: η migration 002 εφαρμοσμένη στη βάση (σήμερα: ΟΧΙ).

import type { Db } from './ledger';

export const flags = {
  ledger: () => process.env.HYPERADAR_LEDGER === '1',
  costlog: () => process.env.HYPERADAR_COSTLOG === '1',
  intel: () => process.env.HYPERADAR_INTEL === '1',     // Φάση 3: Insights / Advisor / Strategic (χρειάζεται και LEDGER + migration 004)
  queue: () => process.env.HYPERADAR_QUEUE === '1',     // Φάση 4: ουρά ερευνών + εργάτης στο παρασκήνιο (χρειάζεται LEDGER + migration 005)
  workspaces: () => process.env.HYPERADAR_WORKSPACES === '1', // Φάση 4: εταιρικοί χώροι, μέλη, ρόλοι (χρειάζεται LEDGER + migration 006)
  modelsV2: () => process.env.HYPERADAR_MODELS_V2 === '1',     // D-038: μοντέλα ανά λειτουργία (GPT-6) αντί για τα σημερινά
  modelsDb: () => process.env.HYPERADAR_MODELS_DB === '1',     // D-038: ρυθμίσεις μοντέλων από τον admin (migration 008)
  billing: () => process.env.HYPERADAR_BILLING_2027 === '1',   // Φάση 5: συνδρομές/πακέτα 2027 μέσω Polar (ΜΟΝΟ sandbox μέχρι ρητό «ναι»)
  pricing: () => process.env.HYPERADAR_PRICING_2027 === '1',   // Φάση 6: νέα σελίδα τιμών & dashboard
  admin2027: () => process.env.HYPERADAR_ADMIN_2027 === '1'    // Φάση 7: νέο admin (κατάλογος, μοντέλα, ουρά, κόστος, flags, audit)
};

// Supabase (service role) μέσω REST /rpc — μόνο στον server. Τα κλειδιά μένουν στις μεταβλητές του Vercel.
export function serviceDb(): Db {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '', key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST', cache: 'no-store',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify(args)
    });
    if (!r.ok) throw new Error(`hyperadar rpc ${name}: ${r.status} ${(await r.text()).slice(0, 200)}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  };
  return {
    fn: async (name, args) => call(name, args),
    rows: async (name, args) => { const v = await call(name, args); return Array.isArray(v) ? v : v == null ? [] : [v]; }
  };
}

// Δικαιώματα λογαριασμού (ανάγνωση με service role — ποτέ από τον browser)
export async function entitlementsOf(account: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '', key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const r = await fetch(`${url}/rest/v1/hyperadar_entitlements?select=id,account_id,plan_id,plan_version,family,status,source,source_ref,starts_at,ends_at,period_start,period_end,cancel_at_period_end,meta&account_id=eq.${encodeURIComponent(account)}`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
  return r.ok ? r.json() : [];
}
