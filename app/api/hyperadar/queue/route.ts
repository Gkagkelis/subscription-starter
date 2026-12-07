// HYPERADAR 2027 — Φάση 4 · API ουράς ερευνών: «βάλε την έρευνα στην ουρά» · «πού βρίσκεται;» · «ακύρωσε»
// ΚΛΕΙΣΤΟ από προεπιλογή: απαντά μόνο με HYPERADAR_QUEUE=1 ΚΑΙ HYPERADAR_LEDGER=1 (migrations 002 + 005). Αλλιώς 404.
// Η έρευνα τρέχει στον server (εργάτης /api/hyperadar/worker) — ο browser μπορεί να κλείσει χωρίς απώλεια έρευνας ή χρέωσης.
import { NextRequest, NextResponse } from 'next/server';
import { getCaller, trialProActive } from '@/lib/hyperadar/credits';
import { flags, serviceDb, entitlementsOf } from '@/lib/hyperadar/engine2027';
import { enqueueResearch, viewOf, jobStatus, cancelJob, kickWorker, BASIC_TYPES } from '@/lib/hyperadar/queue';
import { resolveCtx, permits } from '@/lib/hyperadar/workspaces';
import { cleanAudience, webExclude, cleanQ } from '@/lib/hyperadar/requestClean';
import { normalizeYesNo } from '@/lib/hyperadar/scale';

export const runtime = 'nodejs';
export const maxDuration = 30;
const enabled = () => flags.queue() && flags.ledger();
const bad = (error: string, message?: string, status = 400) => NextResponse.json({ error, message }, { status });

async function handle(req: NextRequest, body: any) {
  const caller: any = await getCaller();
  if (!caller.user_id) return bad('login', 'Χρειάζεται σύνδεση.', 401);
  if (caller.plan === 'admin' || caller.tester) return bad('legacy_account', 'Οι λογαριασμοί διαχείρισης/δοκιμών τρέχουν με τον παλιό μηχανισμό.', 409);
  const db = serviceDb();
  const ws = flags.workspaces() && typeof body?.workspace_id === 'string' ? body.workspace_id : null;
  const ctx = await resolveCtx(db, caller.user_id, ws, (a) => entitlementsOf(a));
  if (!ctx) return bad('forbidden', 'Δεν είσαι μέλος αυτού του χώρου.', 403);
  const action = String(body?.action ?? '');

  if (action === 'enqueue') {
    if (!permits(ctx.role, 'run', ctx)) return bad('forbidden', 'Ο ρόλος σου επιτρέπει μόνο ανάγνωση σε αυτόν τον χώρο.', 403);
    const brief = String(body?.brief ?? '').slice(0, 800);
    const raw = Array.isArray(body?.questions) ? body.questions : [];
    // Ερωτηματολόγιο από τον σχεδιαστή (≤12 βασικές) → όπως η απλή έρευνα · εισαγόμενο / μεγάλο → όπως η Βαθιά (χωρίς φίλτρα-screeners)
    const designed = body?.mode !== 'import' && raw.length <= 12 && raw.every((q: any) => BASIC_TYPES.includes(String(q?.type)));
    const questions = designed ? raw.slice(0, 12).map((q: any) => (q && typeof q === 'object' ? normalizeYesNo(q) : q)).filter((q: any) => q?.text)
      : raw.map(cleanQ).filter(Boolean).filter((q: any) => !q.screener).slice(0, 100);
    if (questions.length < 3) return bad('need_questions', 'Χρειάζονται τουλάχιστον 3 ερωτήσεις.');
    const sample = cleanAudience({ ...(body?.sample ?? { n: 1000 }) }, caller);
    sample.n = Math.min(Math.max(Number(sample.n) || 1000, 100), 5000);
    const variants = (Array.isArray(body?.variants) ? body.variants : []).map((v: any) => ({ name: String(v?.name ?? '').trim().slice(0, 60), text: String(v?.text ?? '').trim().slice(0, 600) }))
      .filter((v: any) => v.name || v.text).map((v: any, i: number) => ({ name: v.name || `Εκδοχή ${String.fromCharCode(65 + i)}`, text: v.text || v.name })).slice(0, 4);
    if (variants.length === 1) return bad('ab_one', 'Για σύγκριση χρειάζονται τουλάχιστον 2 εκδοχές.');
    const idem = typeof body?.idempotency_key === 'string' && body.idempotency_key.length >= 8 ? body.idempotency_key.slice(0, 80) : crypto.randomUUID();
    const micro = Boolean(ctx.plan?.exports.some((e) => e === 'csv_rows' || e === 'spss'));
    const r = await enqueueResearch(db, {
      account: ctx.account, payer: ctx.payer, user: caller.user_id, ents: ctx.ents, idem, brief, goal: body?.goal ? String(body.goal).slice(0, 1000) : null,
      title: body?.title ? String(body.title).slice(0, 140) : null, questions, sample, variants,
      extra: { category: body?.category ?? null, category_label: body?.category_label ? String(body.category_label).slice(0, 60) : null,
        competitors: Array.isArray(body?.competitors) ? body.competitors.slice(0, 5).map(String) : [], attributes: Array.isArray(body?.attributes) ? body.attributes.slice(0, 5).map(String) : [],
        web_exclude: webExclude(body, caller), qualifier: body?.qualifier ? String(body.qualifier).slice(0, 200) : null },
      features: { analytics: Boolean(caller.features?.analytics || trialProActive(caller, 'run')), micro },
      project_id: body?.project_id ?? null, folder_id: body?.folder_id ?? null
    });
    if (!r.ok) return NextResponse.json({ error: 'paywall', message: r.msg, upgrade: '/simulator/pricing' }, { status: 402 });
    if (!r.replay) await kickWorker(req.nextUrl.origin).catch(() => 0);
    const s = await jobStatus(db, r.job);
    return NextResponse.json({ ok: true, replay: r.replay, type: r.type, ...viewOf(s, r.stages) });
  }

  // Κατάσταση / ακύρωση: μόνο για τα μέλη του λογαριασμού στον οποίο ανήκει η έρευνα
  const job = typeof body?.job === 'string' ? body.job : '';
  const s = job ? await jobStatus(db, job) : null;
  if (action === 'status' || action === 'cancel') {
    if (!s || s.account !== ctx.account) return bad('not_found', 'Δεν βρέθηκε.', 404);
    if (action === 'status') return NextResponse.json({ ok: true, ...viewOf(s) });
    const mayCancel = s.user === caller.user_id ? permits(ctx.role, 'cancel_own', ctx) : permits(ctx.role, 'cancel_any', ctx);
    if (!mayCancel) return bad('forbidden', 'Μόνο όποιος ξεκίνησε την έρευνα (ή διαχειριστής του χώρου) μπορεί να την ακυρώσει.', 403);
    const c = await cancelJob(db, job);
    return NextResponse.json({ ok: Boolean(c?.ok), status: c?.status ?? c?.error, message: c?.ok ? (c.status === 'cancelled' ? 'Η έρευνα ακυρώθηκε — δεν χρεώθηκες.' : 'Η έρευνα σταματά μόλις τελειώσει το τρέχον βήμα — δεν θα χρεωθείς.') : 'Η έρευνα έχει ήδη ολοκληρωθεί.' });
  }
  if (action === 'list') {
    const list: any[] = (await db.fn<any>('hyperadar_jobs_active', { p_accounts: [ctx.account], p_since: new Date(Date.now() - 864e5).toISOString() })) ?? [];
    return NextResponse.json({ ok: true, jobs: list.map((x) => viewOf(x)) });
  }
  return bad('unknown_action');
}

export async function POST(req: NextRequest) {
  if (!enabled()) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  let body: any = {};
  try { body = await req.json(); } catch { return bad('bad_json'); }
  try { return await handle(req, body); } catch (e) { console.error('hyperadar queue', e); return bad('server_error', 'Κάτι πήγε στραβά — δοκίμασε ξανά.', 500); }
}
