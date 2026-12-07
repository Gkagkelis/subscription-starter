// HYPERADAR 2027 — Model Management API (ΜΟΝΟ admin) · D-038
// GET  → κατάσταση: ενεργό σύνολο (legacy/v2), προφίλ ανά λειτουργία, αναφορά αποσύρσεων, ιστορικό εκδόσεων (αν υπάρχει η 008)
// POST → { action: 'validate' | 'set' | 'rollback', config?, note?, version? }
//        set: επικύρωση στον server (καμία αποσυρμένη/άγνωστη/μη διαθέσιμη επιλογή, κανένα κατώτερο εφεδρικό χωρίς ρητή άδεια) → νέα έκδοση + audit log
//        rollback: ενεργοποίηση παλαιότερης έκδοσης (ή 0 = προεπιλογές κώδικα) + audit log
import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';
import { serviceDb, flags } from '@/lib/hyperadar/engine2027';
import { ALL_FNS, FN_LABEL, DEFAULTS_V2, LEGACY_DEFAULT, MODEL_INFO, deprecationReport, validateOverrides, resolve, v2Enabled, PRICE_CHECKED, type Fn } from '@/lib/hyperadar/models';

export const runtime = 'nodejs';

async function adminOnly() {
  const c = await getCaller();
  return c.plan === 'admin' ? c : null;
}

export async function GET() {
  const c = await adminOnly(); if (!c) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  let active: any = { version: 0, config: {} }; let history: any[] = []; let db = false;
  if (flags.modelsDb()) {
    try { const d = serviceDb(); active = await d.fn('hyperadar_model_config_active', {}); history = await d.fn('hyperadar_model_config_history', { p_limit: 30 }); db = true; } catch { db = false; }
  }
  const v = validateOverrides(active?.config ?? {});
  const now = new Date().toISOString();
  const fns = ALL_FNS.map((fn) => {
    const r = resolve({ fn, legacy: LEGACY_DEFAULT[fn] }, { overrides: v.ok ? v.clean : {} });
    return { fn, label: FN_LABEL[fn], mode: r.mode, chain: r.chain, profile: r.profile, error: r.error ?? null, legacy: LEGACY_DEFAULT[fn], v2_default: DEFAULTS_V2[fn] };
  });
  return NextResponse.json({
    mode: v2Enabled() ? 'v2' : 'legacy', db, price_checked: PRICE_CHECKED,
    active: { version: active?.version ?? 0, valid: v.ok, errors: v.errors, activated_at: active?.activated_at ?? null, note: active?.note ?? null },
    functions: fns, models: MODEL_INFO, deprecations: deprecationReport(now), history,
    anthropic: { enabled: process.env.HYPERADAR_ANTHROPIC_ENABLED === '1', note: 'Αρχιτεκτονική δυνατότητα — δεν είναι λειτουργικό εφεδρικό χωρίς εγκεκριμένο υπόλοιπο.' }
  });
}

export async function POST(req: NextRequest) {
  const c = await adminOnly(); if (!c) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  let b: any; try { b = await req.json(); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  const action = String(b?.action ?? '');
  if (action === 'validate' || action === 'set') {
    const v = validateOverrides(b?.config);
    if (action === 'validate' || !v.ok) return NextResponse.json({ ok: v.ok, errors: v.errors, clean: v.clean }, { status: v.ok ? 200 : 400 });
    if (!flags.modelsDb()) return NextResponse.json({ error: 'models_db_disabled', hint: 'HYPERADAR_MODELS_DB=1 + migration 008' }, { status: 409 });
    const r = await serviceDb().fn('hyperadar_model_config_set', { p_config: v.clean, p_actor: c.user_id, p_note: String(b?.note ?? '').slice(0, 500) || null });
    return NextResponse.json(r);
  }
  if (action === 'rollback') {
    if (!flags.modelsDb()) return NextResponse.json({ error: 'models_db_disabled' }, { status: 409 });
    const version = Number(b?.version);
    if (!Number.isInteger(version) || version < 0) return NextResponse.json({ error: 'bad_version' }, { status: 400 });
    if (version > 0) {
      // η παλιά έκδοση πρέπει να είναι ΑΚΟΜΑ έγκυρη (π.χ. όχι μοντέλο που αποσύρθηκε στο μεταξύ)
      const hist: any[] = await serviceDb().fn('hyperadar_model_config_history', { p_limit: 200 });
      const h = hist.find((x) => Number(x.version) === version);
      if (!h) return NextResponse.json({ error: 'not_found' }, { status: 404 });
      const v = validateOverrides(h.config);
      if (!v.ok) return NextResponse.json({ ok: false, error: 'version_no_longer_valid', errors: v.errors }, { status: 400 });
    }
    return NextResponse.json(await serviceDb().fn('hyperadar_model_config_rollback', { p_version: version, p_actor: c.user_id }));
  }
  return NextResponse.json({ error: 'unknown_action' }, { status: 400 });
}

export type ModelsAdminView = { functions: { fn: Fn }[] };
