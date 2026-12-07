// HYPERADAR 2027 — Φάση 4 · Εταιρικά δεδομένα & εταιρική μνήμη (Business/Enterprise)
// ΚΛΕΙΣΤΟ από προεπιλογή: HYPERADAR_WORKSPACES=1 + HYPERADAR_LEDGER=1 (migrations 002/006/007). Τα όρια αρχείων είναι ΠΡΟΤΑΣΗ (ρύθμιση admin).
import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';
import { flags, serviceDb, entitlementsOf } from '@/lib/hyperadar/engine2027';
import { resolveCtx, permits } from '@/lib/hyperadar/workspaces';
import { addDocument, addFile, memoryFor, CORP_ERR } from '@/lib/hyperadar/corporate';

export const runtime = 'nodejs';
const bad = (error: string, status = 400, extra: any = {}) => NextResponse.json({ error, message: CORP_ERR[error] ?? 'Κάτι πήγε στραβά.', ...extra }, { status });
async function limits(db: any) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '', key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  try { const r = await fetch(`${url}/rest/v1/hyperadar_settings?select=value&key=eq.corporate_limits`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' }); const j = r.ok ? await r.json() : []; return j?.[0]?.value ?? {}; } catch { return {}; }
}
async function handle(body: any) {
  const caller: any = await getCaller();
  if (!caller.user_id) return NextResponse.json({ error: 'login', message: 'Χρειάζεται σύνδεση.' }, { status: 401 });
  const db = serviceDb();
  const ctx = await resolveCtx(db, caller.user_id, typeof body?.workspace_id === 'string' ? body.workspace_id : null, (a) => entitlementsOf(a));
  if (!ctx?.workspace) return bad('forbidden', 403);
  const action = String(body?.action ?? '');
  if (action === 'list') {
    if (!permits(ctx.role, 'corporate_memory', ctx)) return bad('forbidden', 403);
    return NextResponse.json({ ok: true, docs: await db.fn('hyperadar_corporate_list', { p_ws: ctx.workspace }), notice: 'Τα εταιρικά δεδομένα μένουν μόνο στον χώρο σου, δεν χρησιμοποιούνται για εκπαίδευση κοινών μοντέλων και σημειώνονται ως «μη επαληθευμένα» όπου χρησιμοποιούνται.' });
  }
  if (action === 'upload') {
    if (!permits(ctx.role, 'corporate_data', ctx)) return bad('forbidden', 403);
    // PDF/Word/Excel: base64 (έλεγχος μεγέθους πριν την αποκωδικοποίηση· το Vercel δέχεται έως ~4,5 MB ανά αίτημα)
    if (typeof body?.file_b64 === 'string') {
      if (body.file_b64.length > 6_000_000) return bad('file_too_large', 400);
      const r = await addFile(db, { ws: ctx.workspace, by: caller.user_id, name: String(body?.name ?? 'αρχείο'), buf: Buffer.from(body.file_b64, 'base64'), mime: body?.mime ?? null, limits: await limits(db) });
      return r?.ok ? NextResponse.json(r) : bad(r?.error ?? 'error', 400, r);
    }
    const text = String(body?.text ?? '');
    const r = await addDocument(db, { ws: ctx.workspace, by: caller.user_id, name: String(body?.name ?? 'αρχείο.txt'), text, bytes: Buffer.byteLength(text, 'utf8'), mime: body?.mime ?? null, limits: await limits(db) });
    return r?.ok ? NextResponse.json(r) : bad(r?.error ?? 'error', 400, r);
  }
  if (action === 'delete') {
    if (!permits(ctx.role, 'corporate_data', ctx)) return bad('forbidden', 403);
    const r = await db.fn<any>('hyperadar_corporate_delete', { p_doc: String(body?.doc ?? ''), p_by: caller.user_id });
    return r?.ok ? NextResponse.json(r) : bad(r?.error ?? 'error', 400);
  }
  if (action === 'memory') {
    if (!permits(ctx.role, 'corporate_memory', ctx)) return bad('forbidden', 403);
    const r = await memoryFor(db, { ws: ctx.workspace, user: caller.user_id, query: String(body?.query ?? '').slice(0, 300) });
    return r.ok ? NextResponse.json({ ok: true, corporate: r.corporate, studies: r.studies }) : bad(r.error, 400);
  }
  return bad('unknown_action');
}
export async function POST(req: NextRequest) {
  if (!(flags.workspaces() && flags.ledger())) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  let body: any = {}; try { body = await req.json(); } catch { return bad('bad_json'); }
  try { return await handle(body); } catch (e) { console.error('hyperadar corporate', e); return bad('server_error', 500); }
}
