// HYPERADAR 2027 — Admin & Analytics API (Φάση 7) — ΜΟΝΟ admin. Κάθε αλλαγή με ταυτότητα admin → audit log (πριν/μετά).
// GET  → κατάσταση πλατφόρμας: πελάτες/συνδρομές/credits/κόστος AI/ουρά/βάση, κατάλογος & συμφωνία, μοντέλα & αποσύρσεις, flags, ειδοποιήσεις, ιστορικό
// POST → { action: 'setting', key, value } · { action: 'alert_resolve', id } · { action: 'credit_adjust', account, bucket, delta, note }
import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';
import { serviceDb, flags } from '@/lib/hyperadar/engine2027';
import { CATALOG, catalogIssues, RESEARCH_TYPES } from '@/lib/hyperadar/plans2027';
import { deprecationReport, v2Enabled } from '@/lib/hyperadar/models';
import { productSpecs } from '@/lib/hyperadar/billing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const FLAGS = ['HYPERADAR_LEDGER', 'HYPERADAR_COSTLOG', 'HYPERADAR_INTEL', 'HYPERADAR_QUEUE', 'HYPERADAR_WORKSPACES', 'HYPERADAR_MODELS_V2', 'HYPERADAR_MODELS_DB', 'HYPERADAR_BILLING_2027', 'HYPERADAR_PRICING_2027', 'HYPERADAR_ADMIN_2027', 'HYPERADAR_ANTHROPIC_ENABLED'];
// Περιθώριο συνεισφοράς (εκτίμηση): καθαρά έσοδα = τιμή ÷ 1,24 (ΦΠΑ) − Polar 5% + 0,50$ — το κόστος AI από τα πραγματικά κόστη
const net = (eur: number, sub: boolean) => Math.round(((eur / 1.24) * (1 - 0.05 - (sub ? 0.005 : 0)) - 0.5) * 100) / 100;

async function admin() { const c: any = await getCaller(); return c.plan === 'admin' ? c : null; }
const safe = async <T,>(p: Promise<T>, d: T) => { try { return await p; } catch { return d; } };

export async function GET() {
  const c = await admin(); if (!c) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const db = serviceDb();
  const dbReady = flags.ledger();
  const overview = dbReady ? await safe(db.fn<any>('hyperadar_admin_overview', {}), null) : null;
  const audit = dbReady ? await safe(db.fn<any>('hyperadar_audit_recent', { p_limit: 60 }), []) : [];
  const alerts = dbReady ? await safe(db.fn<any>('hyperadar_billing_alerts_open', { p_limit: 50 }), []) : [];
  const plans = Object.values(CATALOG).filter((p) => p.family !== 'legacy').map((p) => ({ id: p.id, name: p.name, family: p.family, prices: p.prices, credits_month: p.credits_month ?? null, types: p.types, public: p.public,
    net_eur: p.prices.once ? net(p.prices.once, false) : p.prices.month ? net(p.prices.month, true) : null }));
  return NextResponse.json({
    ok: true, now: new Date().toISOString(), db_ready: dbReady, overview, audit, alerts,
    catalog: { version: CATALOG.one.version, plans, issues: catalogIssues(), products: productSpecs().length, research_types: RESEARCH_TYPES },
    models: { mode: v2Enabled() ? 'v2' : 'legacy', deprecations: deprecationReport(new Date().toISOString()).filter((r) => r.risk !== 'ok') },
    flags: Object.fromEntries(FLAGS.map((f) => [f, process.env[f] === '1'])),
    env: { vercel: process.env.VERCEL_ENV ?? 'local', polar: process.env.HYPERADAR_BILLING_2027_PRODUCTION === '1' ? 'production' : 'sandbox' }
  });
}

export async function POST(req: NextRequest) {
  const c = await admin(); if (!c) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  if (!flags.ledger()) return NextResponse.json({ error: 'db_not_ready' }, { status: 409 });
  let b: any; try { b = await req.json(); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  const db = serviceDb(); const action = String(b?.action ?? '');
  if (action === 'setting') {
    const key = String(b?.key ?? ''); const value = b?.value;
    if (value === undefined || JSON.stringify(value).length > 20000) return NextResponse.json({ error: 'bad_value' }, { status: 400 });
    if (key === 'launch_date' && !(typeof value === 'string' && !Number.isNaN(new Date(value).getTime()))) return NextResponse.json({ error: 'bad_date' }, { status: 400 });
    if (key === 'queue' && !(value && Number.isInteger(value.global_max_running) && value.global_max_running >= 1 && value.global_max_running <= 200)) return NextResponse.json({ error: 'bad_queue' }, { status: 400 });
    return NextResponse.json(await db.fn('hyperadar_setting_set', { p_key: key, p_value: value, p_actor: c.user_id }));
  }
  if (action === 'alert_resolve') return NextResponse.json(await db.fn('hyperadar_billing_alert_resolve', { p_id: Number(b?.id), p_actor: c.user_id }));
  if (action === 'credit_adjust') {
    const delta = Number(b?.delta); const bucket = String(b?.bucket ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(String(b?.account ?? '')) || !Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1000 || !['month', 'extra', 'advisor'].includes(bucket) || String(b?.note ?? '').length < 5)
      return NextResponse.json({ error: 'bad_input', message: 'Λογαριασμός, κουβάς (month/extra/advisor), ακέραιη μεταβολή έως ±1000 και αιτιολογία (≥5 χαρακτήρες).' }, { status: 400 });
    return NextResponse.json(await db.fn('hyperadar_adjust', { p_account: b.account, p_bucket: bucket, p_delta: delta, p_key: `admin:${c.user_id}:${String(b?.idem ?? Date.now())}`, p_actor: c.user_id, p_note: String(b.note).slice(0, 300), p_expires: null }));
  }
  return NextResponse.json({ error: 'unknown_action' }, { status: 400 });
}
