// HYPERADAR 2027 — Φάση 3 · API του Hyperadar Intelligence (Insights · Advisor · Strategic / συγκρίσεις)
// ΚΛΕΙΣΤΟ από προεπιλογή: απαντά μόνο με HYPERADAR_INTEL=1 ΚΑΙ HYPERADAR_LEDGER=1 (χρειάζονται οι migrations 002 + 004).
// Με κλειστά flags επιστρέφει 404 — η παραγωγή δεν αλλάζει σε τίποτα.
// Όλοι οι έλεγχοι δικαιωμάτων/ορίων γίνονται ΕΔΩ και στη βάση — ποτέ στον browser.
import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';
import { withMeter, meterRows } from '@/lib/hyperadar/meter';
import { flags, serviceDb, entitlementsOf } from '@/lib/hyperadar/engine2027';
import { mainPlan, lots, summary, sumBucket, authorizeAdvisorMessage } from '@/lib/hyperadar/ledger';
import { persistCosts } from '@/lib/hyperadar/costlog';
import { llmJson } from '@/lib/hyperadar/brain';
import { greekify } from '@/lib/hyperadar/survey';
import { resolveCtx, permits } from '@/lib/hyperadar/workspaces';
import { memoryFor } from '@/lib/hyperadar/corporate';
import { ensureInsights, ensureAdvisorReport, advisorMessage, runAnalysis, intelRights, type Llm, type IntelCtx } from '@/lib/hyperadar/intelligence';

export const maxDuration = 60;
const enabled = () => flags.intel() && flags.ledger();
const llm: Llm = (system, user, o) => llmJson(system, user, o.maxTokens, 45000, 0, o.model);
const bad = (error: string, message?: string, status = 400) => NextResponse.json({ error, message }, { status });

async function handle(body: any) {
  const caller = await getCaller();
  if (!caller.user_id) return bad('login', 'Χρειάζεται σύνδεση.', 401);
  const db = serviceDb();
  const ents = await entitlementsOf(caller.user_id);
  const plan = mainPlan(ents);
  if (!plan) return bad('no_plan', 'Δεν υπάρχει ενεργό πακέτο.', 402);
  const c: IntelCtx = { db, llm, account: caller.user_id, user: caller.user_id, plan, polish: greekify };
  const action = String(body?.action ?? '');
  const study = typeof body?.study === 'string' ? body.study : '';
  const clientId = typeof body?.client_id === 'string' && body.client_id.length >= 8 ? body.client_id.slice(0, 80) : '';

  if (action === 'rights') {
    const ls = await lots(db, caller.user_id);
    return NextResponse.json({ ok: true, rights: intelRights(plan), balances: summary(ls), advisor_study: study ? sumBucket(ls, 'advisor_study', study) : null });
  }
  if (action === 'insights') {
    const r = await ensureInsights(c, study);
    return r.ok ? NextResponse.json({ ok: true, study_id: study, insights: r.content }) : bad(r.error, (r as any).message, r.error === 'in_progress' ? 202 : 400);
  }
  if (action === 'advisor_report') {
    const r = await ensureAdvisorReport(c, study);
    return r.ok ? NextResponse.json({ ok: true, study_id: study, report: r.content }) : bad(r.error, (r as any).message, r.error === 'in_progress' ? 202 : r.error === 'not_included' ? 402 : 400);
  }
  if (action === 'advisor_message') {
    if (!clientId) return bad('client_id');
    const r = await advisorMessage(c, { study, message: String(body?.message ?? '').slice(0, 1500), client_id: clientId,
      authorize: (key, type, sp) => authorizeAdvisorMessage(db, { account: caller.user_id!, plan: sp, study, type, key }) });
    if (!r.ok) return bad(r.error, (r as any).message, r.error === 'no_messages' || r.error === 'not_included' ? 402 : 400);
    const ls = await lots(db, caller.user_id);
    return NextResponse.json({ ok: true, study_id: study, reply: r.content, replay: (r as any).replay ?? false, counter: { monthly: summary(ls).advisor_msgs, this_study: sumBucket(ls, 'advisor_study', study) } });
  }
  if (action === 'analysis') {
    if (!clientId) return bad('client_id');
    const mode = body?.mode === 'strategic' ? 'strategic' : 'comparison';
    let corporate = Array.isArray(body?.corporate) ? body.corporate.slice(0, 5).map((d: any) => ({ name: String(d?.name ?? '').slice(0, 80), text: String(d?.text ?? '').slice(0, 20000) })) : undefined;
    // Φάση 4: εταιρική μνήμη του χώρου (Business) — σχετικά αποσπάσματα εταιρικών αρχείων, πάντα «μη επαληθευμένα»
    if (flags.workspaces() && body?.use_memory && typeof body?.workspace_id === 'string') {
      const wctx = await resolveCtx(db, caller.user_id, body.workspace_id, (a) => entitlementsOf(a));
      if (!wctx || !permits(wctx.role, 'corporate_memory', wctx)) return bad('forbidden', 'Η εταιρική μνήμη είναι διαθέσιμη στα μέλη εταιρικού χώρου Business.', 403);
      const mem = await memoryFor(db, { ws: body.workspace_id, user: caller.user_id, query: String(body?.title ?? body?.memory_query ?? '').slice(0, 300), limit: 5 });
      if (mem.ok) corporate = [...(corporate ?? []), ...mem.corporate].slice(0, 8);
    }
    const r = await runAnalysis(c, { mode, studies: Array.isArray(body?.studies) ? body.studies.slice(0, 60).map(String) : [], corporate, client_id: clientId, title: body?.title ? String(body.title) : undefined });
    return r.ok ? NextResponse.json({ ok: true, analysis_id: r.id, analysis: r.content, replay: r.replay }) : bad(r.error, (r as any).message, r.error === 'not_included' ? 402 : r.error === 'in_progress' ? 202 : 400);
  }
  return bad('unknown_action');
}

export async function POST(req: NextRequest) {
  if (!enabled()) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  let body: any;
  try { body = await req.json(); } catch { return bad('invalid_json'); }
  const m = withMeter(() => handle(body));
  const res = await m.result;
  if (flags.costlog()) {
    try {
      const rows = await meterRows(m.bucket);
      if (rows.length) {
        const who = await getCaller();
        const op = body?.action === 'analysis' ? (body?.mode === 'strategic' ? 'strategic' : 'comparison') : body?.action === 'advisor_message' ? 'advisor_chat' : String(body?.action ?? 'intel');
        await persistCosts(serviceDb(), rows, { op, user_id: who.user_id, account_id: who.user_id, plan_id: who.plan, study_id: typeof body?.study === 'string' ? body.study : null, request_ok: res.ok });
      }
    } catch { /* η καταγραφή κόστους δεν ρίχνει ποτέ το αίτημα */ }
  }
  return res;
}
