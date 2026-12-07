// HYPERADAR 2027 — Φάση 4 · Χώροι εργασίας (Pro: βασικός κοινόχρηστος 3 χρηστών · Business: εταιρικός 10 χρηστών με ρόλους)
// Ο server ελέγχει ΚΑΘΕ ενέργεια εδώ (το κρυμμένο κουμπί δεν είναι ασφάλεια — SPEC §26). Η βάση ξαναελέγχει ρόλους/θέσεις (006).
// Πληρώνει ο κάτοχος της συνδρομής: κοινό υπόλοιπο για όλο τον χώρο (SPEC §18 «τα όρια είναι συνολικά για το workspace»).

import { createHash, randomBytes } from 'node:crypto';
import type { PlanDef } from './plans2027';
import { mainPlan, type Db, type Entitlement } from './ledger';

export type Role = 'owner' | 'admin' | 'member' | 'viewer';
export type WsKind = 'personal' | 'shared_basic' | 'company';
export type Action = 'view' | 'export' | 'run' | 'advisor' | 'persona' | 'corporate_memory' | 'strategic' | 'cancel_own'
  | 'cancel_any' | 'manage_members' | 'invite_admin' | 'corporate_data' | 'project_access' | 'billing' | 'delete_workspace';

// Πίνακας δικαιωμάτων ρόλων (πρόταση Φάσης 4 — βλ. DECISION_LOG T-031)
const MATRIX: Record<Role, Action[]> = {
  owner: ['view', 'export', 'run', 'advisor', 'persona', 'corporate_memory', 'strategic', 'cancel_own', 'cancel_any', 'manage_members', 'invite_admin', 'corporate_data', 'project_access', 'billing', 'delete_workspace'],
  admin: ['view', 'export', 'run', 'advisor', 'persona', 'corporate_memory', 'strategic', 'cancel_own', 'cancel_any', 'manage_members', 'corporate_data', 'project_access'],
  member: ['view', 'export', 'run', 'advisor', 'persona', 'corporate_memory', 'strategic', 'cancel_own'],
  viewer: ['view', 'export']
};
export const ROLE_LABEL: Record<Role, string> = { owner: 'Κάτοχος', admin: 'Διαχειριστής', member: 'Ερευνητής', viewer: 'Αναγνώστης' };
export const ROLES_BY_KIND: Record<Exclude<WsKind, 'personal'>, Role[]> = { shared_basic: ['owner', 'member'], company: ['owner', 'admin', 'member', 'viewer'] };
const READ_ONLY: Action[] = ['view', 'export'];

export function kindOf(plan: PlanDef | null): WsKind { return plan?.studio.workspace ?? 'personal'; }
export function seatsOf(plan: PlanDef | null, ent?: Entitlement | null): number {
  if (!plan) return 1;
  if (plan.users === 'custom') return Math.max(1, Math.min(500, Number((ent?.meta as any)?.seats) || 10));   // Enterprise: από τη σύμβαση
  return plan.users;
}
// Μπορεί ο ρόλος να κάνει την ενέργεια; (+ το πακέτο του κατόχου πρέπει ΑΚΟΜΑ να περιλαμβάνει κοινόχρηστο χώρο — αλλιώς μόνο ανάγνωση)
export function permits(role: Role | null, action: Action, ctx: { kind: WsKind; entitled: boolean; plan?: PlanDef | null }): boolean {
  if (!role) return false;
  if (!ctx.entitled) return READ_ONLY.includes(action);                  // υποβάθμιση/λήξη: τίποτα δεν σβήνεται, όλα για ανάγνωση (D-005)
  if (ctx.kind === 'shared_basic' && !ROLES_BY_KIND.shared_basic.includes(role)) return READ_ONLY.includes(action);
  if (!MATRIX[role].includes(action)) return false;
  const p = ctx.plan;
  if (action === 'corporate_data' || action === 'corporate_memory') return Boolean(p?.corporate_data);
  if (action === 'strategic') return Boolean(p?.strategic || p?.comparisons);
  if (action === 'persona') return Boolean(p?.personas);
  if (action === 'project_access') return ctx.kind === 'company';
  return true;
}

// Πού «ανήκει» και ποιος πληρώνει μια ενέργεια του χρήστη (προσωπικός χώρος ή εταιρικός στον οποίο είναι ενεργό μέλος)
export type Ctx = { account: string; payer: string; role: Role; kind: WsKind; workspace: string | null; plan: PlanDef | null; ents: Entitlement[]; entitled: boolean };
export async function resolveCtx(db: Db, user: string, workspace: string | null | undefined, entsOf: (account: string) => Promise<Entitlement[]>): Promise<Ctx | null> {
  if (!workspace) {
    const ents = await entsOf(user); const plan = mainPlan(ents);
    return { account: user, payer: user, role: 'owner', kind: 'personal', workspace: null, plan, ents, entitled: true };
  }
  const mine: any[] = (await db.fn<any>('hyperadar_my_workspaces', { p_user: user })) ?? [];
  const w = mine.find((x) => x.workspace === workspace);
  if (!w) return null;                                                     // όχι μέλος → καμία πρόσβαση
  const ents = await entsOf(w.payer); const plan = mainPlan(ents);
  const entitled = Boolean(plan) && kindOf(plan) !== 'personal';
  return { account: workspace, payer: w.payer, role: w.role as Role, kind: w.kind as WsKind, workspace, plan, ents, entitled };
}

// Προσκλήσεις: ο σύνδεσμος δίνεται ΜΙΑ φορά (για το email)· στη βάση μόνο το hash του
export function newInviteToken(): { token: string; hash: string } {
  const token = randomBytes(24).toString('base64url');
  return { token, hash: hashToken(token) };
}
export const hashToken = (t: string) => createHash('sha256').update(String(t)).digest('hex');
export const ERR: Record<string, string> = {
  forbidden: 'Δεν έχεις δικαίωμα για αυτή την ενέργεια.', no_seats: 'Δεν υπάρχουν ελεύθερες θέσεις χρηστών στο πακέτο σου.',
  already_member: 'Το άτομο είναι ήδη μέλος.', already_invited: 'Υπάρχει ήδη ενεργή πρόσκληση για αυτό το email.', bad_email: 'Μη έγκυρο email.',
  role_not_in_plan: 'Αυτός ο ρόλος υπάρχει στο Business (εταιρικός χώρος).', expired: 'Η πρόσκληση έληξε — ζήτα νέα.', revoked: 'Η πρόσκληση ακυρώθηκε.',
  accepted: 'Η πρόσκληση έχει ήδη χρησιμοποιηθεί.', email_mismatch: 'Η πρόσκληση είναι για άλλο email — συνδέσου με το email που προσκλήθηκε.',
  not_found: 'Δεν βρέθηκε.', owner_fixed: 'Ο κάτοχος δεν αλλάζει από εδώ.', not_member: 'Δεν είναι μέλος.', bad_role: 'Μη έγκυρος ρόλος.', bad_kind: 'Το πακέτο δεν περιλαμβάνει κοινόχρηστο χώρο.'
};
export const errMsg = (e?: string) => ERR[e ?? ''] ?? 'Κάτι πήγε στραβά.';

export async function createWorkspace(db: Db, o: { owner: string; name: string; plan: PlanDef | null; ent?: Entitlement | null }) {
  const kind = kindOf(o.plan);
  if (kind === 'personal') return { ok: false, error: 'bad_kind' };
  return db.fn<any>('hyperadar_workspace_create', { p_owner: o.owner, p_name: o.name, p_kind: kind, p_seats: seatsOf(o.plan, o.ent), p_now: new Date().toISOString() });
}
export async function invite(db: Db, o: { ws: string; email: string; role: Role; by: string; seats: number }) {
  const t = newInviteToken();
  const r = await db.fn<any>('hyperadar_invite', { p_ws: o.ws, p_email: o.email, p_role: o.role, p_by: o.by, p_token_hash: t.hash, p_seats: o.seats, p_days: 7, p_now: new Date().toISOString() });
  return r?.ok ? { ...r, token: t.token } : r;
}
export const acceptInvite = (db: Db, o: { token: string; user: string; email: string; seats: number }) =>
  db.fn<any>('hyperadar_invite_accept', { p_token_hash: hashToken(o.token), p_user: o.user, p_email: o.email, p_seats: o.seats, p_now: new Date().toISOString() });
