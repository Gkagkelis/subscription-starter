// HYPERADAR 2027 — Φάση 4 · Research Job Queue (κανόνες + σύνδεση με τη βάση)
// Η έρευνα μπαίνει στην ουρά → την τρέχουν «εργάτες» στον server (lib/hyperadar/worker.ts) βήμα-βήμα → αποθήκευση στο Studio
// + χρέωση στην ίδια συναλλαγή. Ο browser ΜΟΝΟ ρωτά «πού βρίσκεται;». Πίσω από HYPERADAR_QUEUE=1 (+ LEDGER=1, migration 005).
// Καμία νέα χρέωση, καμία αλλαγή τιμών/πακέτων: η δέσμευση γίνεται με τον ΥΠΑΡΧΟΝΤΑ Credit Engine (authorizeRun / authorizeAB).

import { CATALOG, countQuestions, limitsOf, RESEARCH_TYPES, searchBudget, type PlanDef, type PlanId, type ResearchType } from './plans2027';
import { authorizeRun, authorizeAB, mainPlan, release, type Db, type Entitlement } from './ledger';
import type { MeterFail } from './meter';

export const QUEUE_VERSION = '2027.4-phase4';
export const CHUNK = 8;                          // ερωτήσεις ανά βήμα εκτίμησης (ίδιο με τον browser σήμερα)
export const BASIC_TYPES = ['likert', 'single', 'binary', 'multi'];

// Ανώτατο μετρημένο κόστος AI ανά έρευνα (USD) — ~5× το μετρημένο της Φάσης 3 (Strategic 100×5.000 ≈ $0,56).
// Πάνω από αυτό η έρευνα σταματά, αποδεσμεύεται (καμία χρέωση) και ειδοποιείται ο admin: προστασία από βρόχους/λάθη.
export const COST_CEILING_USD: Record<ResearchType, number> = { quick: 0.25, basic: 0.4, plus: 0.8, deep: 1.5, strategic: 3 };
export function ceilingFor(type: ResearchType | null, variants = 0): number {
  return Math.round((COST_CEILING_USD[type ?? 'strategic'] * Math.max(1, variants)) * 100) / 100;
}
// Ταυτόχρονες εκτελέσεις ανά λογαριασμό (οι υπόλοιπες περιμένουν τη σειρά τους — ποτέ απόρριψη)
export function maxParallelFor(plan: PlanDef | null): number {
  if (!plan) return 1;
  const by: Partial<Record<PlanId, number>> = { starter: 1, pro: 2, business: 3, enterprise: 5, legacy_pro: 2, legacy_custom: 3 };
  return by[plan.id] ?? 1;
}
// Προτεραιότητα μόνο ΜΕΤΑ τη δίκαιη σειρά (λιγότερες εκτελέσεις πρώτα): Business/Enterprise έχουν «προτεραιότητα υποστήριξης»
export function priorityFor(plan: PlanDef | null): number { return plan?.priority_support ? 1 : 0; }

// ---------- Βήματα (πραγματικά — όχι ψεύτικη πρόοδος) ----------
export type Kind = 'run' | 'deep';
export function kindFor(questions: { type?: string }[], variants: number): Kind {
  if (variants >= 2) return 'run';
  return questions.length <= 12 && questions.every((q) => BASIC_TYPES.includes(String(q.type))) ? 'run' : 'deep';
}
export function planStages(kind: Kind, nQuestions: number, micro: boolean): string[] {
  if (kind === 'run') return ['run', ...(micro ? ['micro'] : []), 'save'];
  const k = Math.max(1, Math.ceil(nQuestions / CHUNK));
  return ['start', ...Array.from({ length: k }, (_, i) => `chunk:${i}`), 'qc', ...(micro ? ['micro'] : []), 'save'];
}
export function nextStage(stages: string[], cur: string): string | null { const i = stages.indexOf(cur); return i >= 0 && i < stages.length - 1 ? stages[i + 1] : null; }
export function stageLabel(stage: string, stages: string[] = []): string {
  if (stage.startsWith('chunk:')) { const k = Number(stage.slice(6)); const K = stages.filter((s) => s.startsWith('chunk:')).length || k + 1; return `Εκτιμήσεις απαντήσεων — ομάδα ${k + 1} από ${K}`; }
  return ({
    queued: 'Στην ουρά — ξεκινά σύντομα', start: 'Προετοιμασία: κοινό, επίσημα στατιστικά, αναζήτηση στοιχείων', run: 'Εκτέλεση έρευνας',
    qc: 'Έλεγχος ποιότητας και συνέπειας', micro: 'Δημιουργία προφίλ ερωτώμενων και διασταυρώσεων', save: 'Αποθήκευση στο My Hyperadar Studio',
    done: 'Ολοκληρώθηκε', failed: 'Δεν ολοκληρώθηκε — δεν χρεώθηκες', cancelled: 'Ακυρώθηκε — δεν χρεώθηκες'
  } as Record<string, string>)[stage] ?? 'Σε εξέλιξη';
}
export const HEAVY = (stage: string) => stage !== 'save';

// ---------- Αποτυχίες: προσωρινές (νέα προσπάθεια με αναμονή) ή μόνιμες ----------
export type Classified = { transient: boolean; delay: number; pause_ai?: number; error: string };
export function backoff(attempt: number, salt = 0): number {
  return Math.min(600, 15 * 2 ** Math.max(0, attempt)) + (Math.abs(salt) % 7);
}
export function classify(err: unknown, fails: MeterFail[], attempt: number, salt = 0): Classified {
  const msg = String((err as any)?.message ?? err ?? '').slice(0, 200);
  const rl = fails.filter((f) => f.status === 429);
  const ra = Math.max(0, ...rl.map((f) => f.retry_after ?? 0));
  const delay = Math.max(backoff(attempt, salt), ra);
  if (/^bad_input|^not_allowed/.test(msg)) return { transient: false, delay: 0, error: msg };
  if (rl.length) return { transient: true, delay, pause_ai: Math.max(20, Math.min(300, ra || 20)), error: msg || 'ai_rate_limit' };
  if (fails.some((f) => f.status >= 500 || f.status === 0) || /timeout|ETIMEDOUT|ECONNRESET|fetch failed|socket|aborted|50\d/i.test(msg)) return { transient: true, delay, error: msg || 'ai_unavailable' };
  return { transient: true, delay, error: msg || 'error' };    // άγνωστο: λίγες προσπάθειες (max_attempts) και μετά αποτυχία + αποδέσμευση
}
// Το βήμα «πέρασε» αλλά ο πάροχος AI έδωσε σφάλματα → πιθανώς λιγότερες εκτιμήσεις (θα γίνονταν «υποθέσεις»). Ξαναδοκιμάζουμε
// πριν δεχτούμε φτωχότερο αποτέλεσμα· στην τελευταία προσπάθεια το δεχόμαστε (με τίμια σήμανση ανά ερώτηση).
export function degraded(fails: MeterFail[]): boolean { return fails.some((f) => f.status === 429 || f.status >= 500 || f.status === 0); }

// ---------- Εισαγωγή στην ουρά ----------
export type EnqueueReq = {
  account: string;                                // σε ποιον ανήκει η έρευνα: ο χρήστης ή ο εταιρικός χώρος (το βλέπουν όλα τα μέλη)
  payer?: string;                                 // ποιος πληρώνει (κάτοχος συνδρομής του χώρου)· προεπιλογή = account
  user: string; ents: Entitlement[]; idem: string; // ents = δικαιώματα του payer
  brief: string; goal?: string | null; title?: string | null; questions: any[]; sample: any; variants?: { name: string; text: string }[];
  extra?: Record<string, unknown>;                // πεδία της απλής έρευνας (category, competitors…) / ρυθμίσεις admin
  features: { analytics: boolean; micro: boolean };
  project_id?: string | null; folder_id?: string | null; engine_version?: string | null;
};
export type EnqueueRes = { ok: true; job: string; study: string; status: string; replay: boolean; kind: Kind; type: ResearchType | null; stages: string[] }
  | { ok: false; msg: string };
export async function enqueueResearch(db: Db, r: EnqueueReq): Promise<EnqueueRes> {
  const variants = (r.variants ?? []).length >= 2 ? r.variants! : [];
  const qn = countQuestions(r.questions);
  const n = Number(r.sample?.n) || 1000;
  const payer = r.payer ?? r.account;
  const key = `run:${r.account}:${r.user}:${r.idem}`;
  let hold: string; let plan: PlanDef; let type: ResearchType | null;
  if (variants.length >= 2) {
    const p = mainPlan(r.ents);
    const t = p?.types.find((x) => { const l = limitsOf(p, x); return qn <= l.max_q && n <= l.max_n; }) ?? null;
    if (!p || !t) return { ok: false, msg: 'Το πακέτο σου δεν καλύπτει αυτή τη σύγκριση εκδοχών.' };
    const ab = await authorizeAB(db, { account: payer, plan: p, variants: variants.length, type: t, key: 'ab:' + key });
    if (!ab.ok) return { ok: false, msg: ab.message ?? 'Δεν φτάνει το υπόλοιπο για τη σύγκριση.' };
    hold = ab.hold_id; plan = p; type = t;
  } else {
    const a = await authorizeRun(db, { account: payer, ents: r.ents, questions: qn, n, key });
    if (!a.ok) return { ok: false, msg: a.check.message ?? 'Το πακέτο σου δεν καλύπτει αυτή την έρευνα.' };
    hold = a.hold_id; plan = a.plan; type = a.check.type;
  }
  const kind = kindFor(r.questions, variants.length);
  const stages = planStages(kind, r.questions.length, r.features.micro);
  const input = {
    v: QUEUE_VERSION, kind, stages, brief: r.brief, goal: r.goal ?? null, questions: r.questions, sample: r.sample, variants,
    extra: r.extra ?? {}, features: r.features, search_budget: type ? searchBudget(type) : null
  };
  try {
    const out = await db.fn<any>('hyperadar_job_enqueue', { p: {
      idem_key: key, account_id: r.account, user_id: r.user, hold_id: hold, kind, research_type: type, plan_id: plan.id, plan_version: plan.version,
      engine_version: r.engine_version ?? QUEUE_VERSION, title: r.title || r.brief, brief: r.brief, goal: r.goal ?? null, sample: r.sample,
      questionnaire: r.questions, project_id: r.project_id ?? null, folder_id: r.folder_id ?? null, input, stage: stages[0], stage_total: stages.length,
      priority: priorityFor(plan), max_parallel: maxParallelFor(plan), cost_ceiling_usd: ceilingFor(type, variants.length)
    } });
    return { ok: true, job: out.job, study: out.study, status: out.status, replay: Boolean(out.replay), kind, type, stages };
  } catch (e) {
    await release(db, hold, 'enqueue_failed').catch(() => {});   // καμία δέσμευση χωρίς έρευνα
    throw e;
  }
}

// ---------- Κατάσταση για τον πελάτη ----------
export type JobView = { job: string; study: string; status: string; stage: string; label: string; step: number; steps: number; position: number | null;
  waiting: string | null; can_cancel: boolean; charged: boolean; message: string };
export function viewOf(s: any, stages: string[] = []): JobView {
  const st = String(s?.status ?? '');
  const stage = st === 'completed' ? 'done' : st === 'failed' ? 'failed' : st === 'cancelled' ? 'cancelled' : (st === 'queued' || st === 'retry_wait') && !s?.started_at ? 'queued' : String(s?.stage ?? 'queued');
  const waiting = s?.waiting ?? (st === 'retry_wait' ? 'retry' : null);
  const message = st === 'completed' ? 'Η έρευνα είναι έτοιμη στο My Hyperadar Studio.'
    : st === 'failed' ? 'Η έρευνα δεν ολοκληρώθηκε για τεχνικό λόγο. Η δέσμευση επέστρεψε — δεν χρεώθηκες.'
    : st === 'cancelled' ? 'Η έρευνα ακυρώθηκε. Δεν χρεώθηκες.'
    : waiting === 'ai_rate_limit' || waiting === 'retry' ? 'Μεγάλη ζήτηση αυτή τη στιγμή — η έρευνά σου συνεχίζει αυτόματα σε λίγο. Μπορείς να κλείσεις τη σελίδα.'
    : waiting === 'paused' ? 'Προσωρινή παύση για συντήρηση — η έρευνά σου κρατά τη σειρά της.'
    : 'Η έρευνα τρέχει στον server. Μπορείς να κλείσεις τη σελίδα — θα τη βρεις έτοιμη στο Studio.';
  return {
    job: s?.job, study: s?.study, status: st, stage, label: stageLabel(stage, stages), step: Number(s?.stage_no) || 0, steps: Number(s?.stage_total) || stages.length || 1,
    position: s?.position ?? null, waiting, can_cancel: ['queued', 'retry_wait', 'running'].includes(st) && !s?.cancel_requested, charged: st === 'completed', message
  };
}
export const jobStatus = (db: Db, job: string) => db.fn<any>('hyperadar_job_status', { p_job: job, p_now: new Date().toISOString() });
export const cancelJob = (db: Db, job: string) => db.fn<any>('hyperadar_job_cancel', { p_job: job, p_now: new Date().toISOString() });
export const queueReady = (db: Db) => db.fn<any>('hyperadar_queue_ready', { p_now: new Date().toISOString() });

// ---------- «Σκούντημα» εργάτη (αλυσίδα κλήσεων· το Supabase Cron κάθε λεπτό είναι το δίχτυ ασφαλείας) ----------
// Στέλνει το αίτημα και ΔΕΝ περιμένει απάντηση (ο εργάτης συνεχίζει μόνος του). Το μυστικό μένει στις μεταβλητές του server.
export async function kickWorker(base?: string | null, n = 1): Promise<number> {
  const url = process.env.HYPERADAR_WORKER_URL || (base ? base.replace(/\/$/, '') + '/api/hyperadar/worker' : '');
  const secret = process.env.HYPERADAR_WORKER_SECRET || '';
  if (!url || !secret) return 0;
  let sent = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(4, n)) }, async () => {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 1500);
    try { await fetch(url, { method: 'POST', headers: { 'x-hyperadar-worker': secret, 'content-type': 'application/json' }, body: '{"source":"kick"}', signal: ac.signal, cache: 'no-store' }); sent++; }
    catch { sent++; /* αποστάλθηκε· η απάντηση δεν μας ενδιαφέρει */ } finally { clearTimeout(t); }
  }));
  return sent;
}
export { CATALOG, RESEARCH_TYPES };
