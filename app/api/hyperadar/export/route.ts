// HYPERADAR 2027 — Φάση 4 · Εξαγωγές από τα ΑΠΟΘΗΚΕΥΜΕΝΑ δεδομένα της έρευνας (μία πηγή αλήθειας — D-035 Γ)
// Καμία νέα κλήση AI, καμία χρέωση (SPEC §15). Δικαίωμα = το πακέτο με το οποίο ΕΚΤΕΛΕΣΤΗΚΕ η έρευνα + ρόλος στον χώρο.
// ΚΛΕΙΣΤΟ από προεπιλογή: HYPERADAR_QUEUE=1 + HYPERADAR_LEDGER=1 (migrations 002/005/006/007).
import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';
import { flags, serviceDb, entitlementsOf } from '@/lib/hyperadar/engine2027';
import { CATALOG, can, type ExportKind } from '@/lib/hyperadar/plans2027';
import { resolveCtx, permits } from '@/lib/hyperadar/workspaces';
import { buildRowFiles, buildAggCsv } from '@/lib/hyperadar/exportFiles';
import { buildReport } from '@/lib/hyperadar/reports';

export const runtime = 'nodejs';
const bad = (error: string, message: string, status = 400) => NextResponse.json({ error, message }, { status });
async function handle(body: any) {
  const caller: any = await getCaller();
  if (!caller.user_id) return bad('login', 'Χρειάζεται σύνδεση.', 401);
  const db = serviceDb();
  const s = await db.fn<any>('hyperadar_study_for_export', { p_study: String(body?.study ?? ''), p_user: caller.user_id });
  if (!s) return bad('not_found', 'Δεν βρέθηκε ολοκληρωμένη έρευνα.', 404);
  if (s.account !== caller.user_id) {
    const ctx = await resolveCtx(db, caller.user_id, s.account, (a) => entitlementsOf(a));
    if (!ctx || !permits(ctx.role, 'export', ctx)) return bad('forbidden', 'Δεν έχεις δικαίωμα εξαγωγής σε αυτόν τον χώρο.', 403);
  }
  const plan = (CATALOG as any)[s.plan_id];
  const kind = String(body?.kind ?? '') as ExportKind | 'microdata';
  const rowsOk = plan && (can(plan, 'export:csv_rows') || can(plan, 'export:spss'));
  const results = s.results?.results ?? [];
  const weighting = s.microdata?.weighting ?? 'none';
  if (kind === 'csv_agg') {
    if (!plan || !can(plan, 'export:csv_agg')) return bad('not_included', `Η εξαγωγή CSV δεν περιλαμβάνεται στο πακέτο με το οποίο έγινε η έρευνα.`, 402);
    return NextResponse.json({ ok: true, files: [{ name: 'hyperadar_apotelesmata.csv', content: buildAggCsv(results, { weighting, n: s.microdata?.n ?? null }) }] });
  }
  if (kind === 'microdata' || kind === 'csv_rows' || kind === 'spss') {
    if (!rowsOk) return bad('not_included', 'Τα δεδομένα ανά ερωτώμενο (CSV/SPSS) περιλαμβάνονται στο Pro και στο Business.', 402);
    const m = s.microdata?.data;
    if (!m?.export || !m?.meta) return bad('no_microdata', 'Για αυτή την έρευνα δεν υπάρχουν αποθηκευμένα δεδομένα ανά ερωτώμενο.', 404);
    if (kind === 'microdata') return NextResponse.json({ ok: true, meta: m.meta, export: m.export, analysis: m.analysis ?? m.export, non_user_share: m.non_user_share ?? null, weighting, single_source: true });
    const f = buildRowFiles({ meta: m.meta, export: m.export }, String(s.brief ?? s.title ?? ''), { weighting });
    return NextResponse.json({ ok: true, files: [{ name: 'hyperadar_data.csv', content: f.csv }, { name: 'hyperadar_labels.sps', content: f.sps }, { name: 'hyperadar_codebook.csv', content: f.book }] });
  }
  if (kind === 'executive' || kind === 'white_label') {
    if (!plan || !can(plan, `export:${kind}`)) return bad('not_included', 'Οι εταιρικές αναφορές (Executive / White-label) περιλαμβάνονται στο Business και στο Enterprise.', 402);
    const brand = kind === 'white_label' && body?.brand ? { name: String(body.brand.name ?? '').slice(0, 80), logo_url: body.brand.logo_url ? String(body.brand.logo_url).slice(0, 400) : null, color: body.brand.color ? String(body.brand.color).slice(0, 7) : null } : null;
    return NextResponse.json({ ok: true, files: [{ name: `hyperadar_${kind}.html`, content: buildReport({ title: s.title, brief: s.brief, results: s.results, insights: s.insights ?? null, completed_at: s.completed_at ?? null }, { kind, brand }) }] });
  }
  return bad('unknown_kind', 'Άγνωστο είδος εξαγωγής.');
}
export async function POST(req: NextRequest) {
  if (!(flags.queue() && flags.ledger())) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  let body: any = {}; try { body = await req.json(); } catch { return bad('bad_json', 'Λάθος αίτημα.'); }
  try { return await handle(body); } catch (e) { console.error('hyperadar export', e); return bad('server_error', 'Κάτι πήγε στραβά.', 500); }
}
