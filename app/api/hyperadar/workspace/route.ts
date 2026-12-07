// HYPERADAR 2027 — Φάση 4 · API χώρων εργασίας (Pro: 3 χρήστες · Business: 10 με ρόλους · Enterprise: κατά σύμβαση)
// ΚΛΕΙΣΤΟ από προεπιλογή: HYPERADAR_WORKSPACES=1 + HYPERADAR_LEDGER=1 (migrations 002 + 006). Αλλιώς 404.
// Τα email πρόσκλησης στέλνονται από τον server (Φάση 6)· εδώ ο σύνδεσμος επιστρέφεται ΜΟΝΟ σε όποιον έκανε την πρόσκληση.
import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';
import { flags, serviceDb, entitlementsOf } from '@/lib/hyperadar/engine2027';
import { mainPlan, activeEntitlements } from '@/lib/hyperadar/ledger';
import { resolveCtx, permits, createWorkspace, invite, acceptInvite, hashToken, seatsOf, errMsg, ROLES_BY_KIND, type Role } from '@/lib/hyperadar/workspaces';

export const runtime = 'nodejs';
const enabled = () => flags.workspaces() && flags.ledger();
const bad = (error: string, status = 400) => NextResponse.json({ error, message: errMsg(error) }, { status });
const res = (r: any) => (r?.ok ? NextResponse.json(r) : bad(r?.error ?? 'error', r?.error === 'forbidden' ? 403 : 400));

async function handle(req: NextRequest, body: any) {
  const caller: any = await getCaller();
  if (!caller.user_id) return NextResponse.json({ error: 'login', message: 'Χρειάζεται σύνδεση.' }, { status: 401 });
  const db = serviceDb(); const me = caller.user_id as string;
  const action = String(body?.action ?? '');
  const seatsFor = async (payer: string) => { const ents = await entitlementsOf(payer); const plan = mainPlan(ents); return seatsOf(plan, activeEntitlements(ents).find((e: any) => e.plan_id === plan?.id) ?? null); };

  if (action === 'mine') return NextResponse.json({ ok: true, workspaces: await db.fn<any>('hyperadar_my_workspaces', { p_user: me }) });
  if (action === 'create') {
    const ents = await entitlementsOf(me); const plan = mainPlan(ents);
    if (!plan || plan.studio.workspace === 'personal') return NextResponse.json({ error: 'paywall', message: 'Ο κοινόχρηστος χώρος περιλαμβάνεται στο Pro (3 χρήστες) και στο Business (10 χρήστες).', upgrade: '/simulator/pricing' }, { status: 402 });
    return res(await createWorkspace(db, { owner: me, name: String(body?.name ?? ''), plan, ent: activeEntitlements(ents).find((e: any) => e.plan_id === plan.id) ?? null }));
  }
  if (action === 'accept') {
    const token = String(body?.token ?? '').slice(0, 100);
    const peek = token ? await db.fn<any>('hyperadar_invite_peek', { p_token_hash: hashToken(token) }) : null;
    if (!peek) return bad('not_found', 404);
    return res(await acceptInvite(db, { token, user: me, email: String(caller.email ?? ''), seats: await seatsFor(peek.payer) }));
  }
  // Όλα τα υπόλοιπα αφορούν συγκεκριμένο χώρο στον οποίο ο χρήστης είναι ενεργό μέλος
  const ctx = await resolveCtx(db, me, typeof body?.workspace_id === 'string' ? body.workspace_id : null, (a) => entitlementsOf(a));
  if (!ctx || !ctx.workspace) return bad('forbidden', 403);
  if (action === 'members') {
    const m = await db.fn<any>('hyperadar_ws_members', { p_ws: ctx.workspace, p_now: new Date().toISOString() });
    return NextResponse.json({ ok: true, role: ctx.role, roles: ROLES_BY_KIND[ctx.kind as 'shared_basic' | 'company'] ?? [], seats: seatsOf(ctx.plan, null), members: m.members,
      invitations: permits(ctx.role, 'manage_members', ctx) ? m.invitations : [], read_only: !ctx.entitled });
  }
  if (action === 'invite') {
    if (!permits(ctx.role, 'manage_members', ctx)) return bad('forbidden', 403);
    const role = (['admin', 'member', 'viewer'].includes(body?.role) ? body.role : 'member') as Role;
    if (role === 'admin' && !permits(ctx.role, 'invite_admin', ctx)) return bad('forbidden', 403);
    const r = await invite(db, { ws: ctx.workspace, email: String(body?.email ?? '').slice(0, 200), role, by: me, seats: await seatsFor(ctx.payer) });
    if (!r?.ok) return res(r);
    const link = `${req.nextUrl.origin}/simulator/join?token=${encodeURIComponent(r.token)}`;
    return NextResponse.json({ ok: true, invitation: r.invitation, link, seats: r.seats, used: r.used });
  }
  if (action === 'revoke') return res(await db.fn<any>('hyperadar_invite_revoke', { p_invitation: String(body?.invitation ?? ''), p_by: me }));
  if (action === 'set_role') {
    if (!permits(ctx.role, 'manage_members', ctx)) return bad('forbidden', 403);
    return res(await db.fn<any>('hyperadar_member_set_role', { p_ws: ctx.workspace, p_user: String(body?.user ?? ''), p_role: String(body?.role ?? ''), p_by: me }));
  }
  if (action === 'remove') {
    const target = String(body?.user ?? '');
    if (target !== me && !permits(ctx.role, 'manage_members', ctx)) return bad('forbidden', 403);
    return res(await db.fn<any>('hyperadar_member_remove', { p_ws: ctx.workspace, p_user: target, p_by: me }));
  }
  if (action === 'restrict_project') {
    if (!permits(ctx.role, 'project_access', ctx)) return bad('forbidden', 403);
    const users = Array.isArray(body?.users) ? body.users.slice(0, 50).map(String) : null;
    return res(await db.fn<any>('hyperadar_project_restrict', { p_project: String(body?.project ?? ''), p_users: users, p_by: me }));
  }
  return bad('unknown_action');
}

export async function POST(req: NextRequest) {
  if (!enabled()) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  let body: any = {};
  try { body = await req.json(); } catch { return bad('bad_json'); }
  try { return await handle(req, body); } catch (e) { console.error('hyperadar workspace', e); return NextResponse.json({ error: 'server_error', message: 'Κάτι πήγε στραβά.' }, { status: 500 }); }
}
