// HYPERADAR 2027 — My Hyperadar Studio API (Φάση 6 · SPEC §25) — ΜΟΝΟ ανάγνωση, καμία κλήση AI.
// POST { action: 'overview' }                 → πακέτο, υπόλοιπα (credits/δικαιώματα/μηνύματα) με λήξεις, έρευνες σε εξέλιξη
//      { action: 'studies', q?, type?, status?, page? } → βιβλιοθήκη ερευνών (χωρίς QC/κόστος — ο πελάτης δεν τα βλέπει)
//      { action: 'study', id }                 → μία έρευνα (αποθηκευμένα αποτελέσματα + Insights· επαναπροβολή χωρίς χρέωση)
// Δικαιώματα: λογαριασμός του χρήστη ή χώρος εργασίας όπου έχει ρόλο (resolveCtx) — έλεγχος στο backend.
import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';
import { flags, serviceDb, entitlementsOf } from '@/lib/hyperadar/engine2027';
import { resolveCtx } from '@/lib/hyperadar/workspaces';
import * as L from '@/lib/hyperadar/ledger';
import { RESEARCH_TYPES } from '@/lib/hyperadar/plans2027';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const bad = (error: string, status = 400, message?: string) => NextResponse.json({ error, message }, { status });
const SR = () => ({ url: process.env.NEXT_PUBLIC_SUPABASE_URL || '', key: process.env.SUPABASE_SERVICE_ROLE_KEY || '' });
async function rest(path: string) {
  const { url, key } = SR();
  const r = await fetch(`${url}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'count=exact' }, cache: 'no-store' });
  if (!r.ok) throw new Error('rest ' + r.status);
  return { rows: await r.json(), total: Number((r.headers.get('content-range') ?? '').split('/')[1] ?? 0) };
}
const COLS = 'id,title,status,research_type,plan_id,brief,sample,created_at,completed_at,retention_until,project_id,folder_id';

export async function POST(req: NextRequest) {
  if (!flags.ledger()) return bad('not_found', 404);
  let b: any; try { b = await req.json(); } catch { return bad('invalid_json'); }
  const caller: any = await getCaller();
  if (!caller.user_id) return bad('login', 401, 'Χρειάζεται σύνδεση.');
  const db = serviceDb();
  const ctx = await resolveCtx(db, caller.user_id, typeof b?.workspace_id === 'string' ? b.workspace_id : null, (a) => entitlementsOf(a) as any);
  if (!ctx) return bad('forbidden', 403);
  const acc = ctx.account;
  const action = String(b?.action ?? '');
  if (action === 'overview') {
    const now = new Date().toISOString();
    const ents = await entitlementsOf(ctx.payer ?? acc) as any[];
    const lots = await L.lots(db, ctx.payer ?? acc, now);
    const main = L.mainPlan(ents as any, now);
    const active = L.activeEntitlements(ents as any, now).map((e: any) => ({ plan: e.plan_id, family: e.family, status: e.status, ends_at: e.ends_at, period_end: e.period_end ?? null, cancel_at_period_end: Boolean(e.cancel_at_period_end) }));
    const jobs: any[] = flags.queue() ? ((await db.fn<any>('hyperadar_jobs_active', { p_accounts: [acc], p_since: new Date(Date.now() - 864e5).toISOString() })) ?? []) : [];
    return NextResponse.json({ ok: true, plan: main ? { id: main.id, name: main.name, family: main.family, types: main.types } : null, entitlements: active,
      balances: L.summary(lots), costs: Object.fromEntries(Object.entries(RESEARCH_TYPES).map(([k, v]) => [k, v.credits])), role: ctx.role, workspace: ctx.workspace,
      jobs: jobs.map((j) => ({ id: j.id, study_id: j.study_id, status: j.status, stage: j.stage, stage_no: j.stage_no, stage_total: j.stage_total, created_at: j.created_at })) });
  }
  if (action === 'studies') {
    const page = Math.max(0, Math.min(200, Number(b?.page) || 0)); const per = 24;
    const f: string[] = [`account_id=eq.${acc}`, 'deleted_at=is.null'];
    if (typeof b?.type === 'string' && b.type in RESEARCH_TYPES) f.push(`research_type=eq.${b.type}`);
    if (['draft', 'running', 'completed', 'failed', 'queued', 'cancelled'].includes(b?.status)) f.push(`status=eq.${b.status}`);
    const q = typeof b?.q === 'string' ? b.q.replace(new RegExp('[^\\p{L}\\p{N}\\s-]', 'gu'), ' ').trim().slice(0, 60) : '';
    if (q) f.push(`or=(title.ilike.*${encodeURIComponent(q)}*,brief.ilike.*${encodeURIComponent(q)}*)`);
    const r = await rest(`hyperadar_studies?select=${COLS}&${f.join('&')}&order=created_at.desc&offset=${page * per}&limit=${per}`);
    // περιορισμένα projects χώρου: μόνο όσα επιτρέπει το can_read_study (ίδιος κανόνας με το RLS)
    const rows = ctx.workspace ? (await Promise.all(r.rows.map(async (s: any) => (s.project_id ? ((await db.fn<boolean>('hyperadar_can_read_study_for', { p_user: caller.user_id, p_acc: acc, p_project: s.project_id }).catch(() => false)) ? s : null) : s)))).filter(Boolean) : r.rows;
    return NextResponse.json({ ok: true, total: r.total, page, per, studies: rows.map((s: any) => ({ ...s, n: s.sample?.n ?? null, sample: undefined })) });
  }
  if (action === 'study') {
    const id = String(b?.id ?? ''); if (!/^[0-9a-f-]{36}$/i.test(id)) return bad('bad_id');
    const r = await rest(`hyperadar_studies?select=${COLS},goal,questionnaire,results,insights&id=eq.${id}&account_id=eq.${acc}&deleted_at=is.null`);
    const s = r.rows[0]; if (!s) return bad('not_found', 404);
    return NextResponse.json({ ok: true, study: s });   // QC/κόστος ΔΕΝ επιστρέφονται (μόνο admin)
  }
  return bad('unknown_action');
}
