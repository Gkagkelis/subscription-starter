// HYPERADAR 2027 — Φάση 4 · Εργάτης ουράς: τρέχει τις έρευνες στον server, βήμα-βήμα, ανεξάρτητα από τον browser.
// Κάθε κλήση: διεκδικεί ΜΙΑ έρευνα → εκτελεί ΕΝΑ «βαρύ» βήμα (χωράει άνετα στο όριο χρόνου της κλήσης) → αποθηκεύει →
// (αν ακολουθεί η αποθήκευση, την κάνει κι αυτή) → αφήνει την έρευνα για την επόμενη κλήση. Διακοπή οπουδήποτε = συνέχεια
// από το τελευταίο αποθηκευμένο βήμα. Οι μηχανές έρευνας (deep/survey/microdata) περνούν ως «εξαρτήσεις» → τα τεστ
// τρέχουν με ψεύτικες μηχανές, ΧΩΡΙΣ καμία κλήση AI.

import { CHUNK, nextStage, classify, degraded, HEAVY } from './queue';
import { CATALOG, retentionUntil } from './plans2027';
import type { Db } from './ledger';
import type { MeterFail, MeterRow } from './meter';
import { clientSources } from './sources';
import { summarizeUses, type ModelUse } from './models';

export type EngineDeps = {
  deepStart: (i: any) => Promise<any>;
  deepChunk: (job: any, qs: any[], o?: any) => Promise<{ results: any[] }>;
  deepQC: (results: any[], o: any) => Promise<any>;
  assembleFinal: (results: any[], groupLabels: string[], publishedCount: number) => any;
  runSurvey: (i: any) => Promise<any>;
  buildMicrodata: (i: any) => Promise<any>;
  fromMicrodata: (results: any[], m: any) => { results: any[]; report: any };
  officialMeta?: (ids: string[]) => Promise<import('./sources').OfficialMeta[]>;   // τίτλος/έτος των σειρών Eurostat που χρησιμοποιήθηκαν
  // μετρητής κόστους (ο ίδιος της παραγωγής) — στα τεστ ψεύτικος
  meter: <T>(fn: () => Promise<T>) => { result: Promise<T>; rows: () => Promise<MeterRow[]>; fails: () => MeterFail[]; uses?: () => ModelUse[] };
  usd: (rows: MeterRow[]) => number;
  persist?: (rows: MeterRow[], ctx: { op: string; account_id: string; user_id: string; study_id: string; plan_id: string | null; request_ok: boolean }) => Promise<unknown>;
  now?: () => Date;
};
export type TickResult = { processed: number; steps: string[]; reason?: string; more: boolean };

const iso = (d: Date) => d.toISOString();
const clientView = (out: any) => { const { published_internal, qc_internal, ...rest } = out ?? {}; return rest; };
function lockAnalytics(out: any) {
  out.analytics_locked = true; out.funnel = null; out.heatmap = null; out.bubbles = null; out.radar = null;
  for (const r of out.results ?? []) { r.by_age = null; r.by_sex = null; }
}

async function execStage(stage: string, job: any, parts: Record<string, any>, d: EngineDeps): Promise<any> {
  const I = job.input ?? {}; const X = I.extra ?? {};
  if (stage === 'run') {
    const out = await d.runSurvey({ brief: I.brief, goal: I.goal ?? undefined, questions: I.questions, sample: I.sample, category: X.category ?? null, category_label: X.category_label ?? null,
      competitors: X.competitors ?? [], attributes: X.attributes ?? [], variants: (I.variants ?? []).length >= 2 ? I.variants : undefined, web_exclude: X.web_exclude ?? [],
      search_budget: I.search_budget ?? undefined });
    const ids = (out?.published_internal ?? []).filter((p: any) => /eurostat/i.test(String(p?.title ?? '')) && p?.stat).map((p: any) => String(p.stat));
    if (out && d.officialMeta) out.official_meta = ids.length ? await d.officialMeta(ids).catch(() => ids.map((id: string) => ({ id }))) : [];
    return out;
  }
  if (stage === 'start') {
    const st = await d.deepStart({ brief: I.brief, goal: I.goal ?? undefined, questions: I.questions, sample: I.sample, qualifier: I.sample?.audience ?? X.qualifier ?? null,
      web_exclude: X.web_exclude ?? [], no_library: Boolean(X.no_library), search_budget: I.search_budget ?? undefined });
    return { brief: I.brief, goal: I.goal ?? undefined, sample: I.sample, published: st.published, facts: st.facts, context: I.questions.map((q: any) => q.text),
      groupLabels: st.ageGroups, exclude: X.web_exclude ?? [], lib_used: st.libUsed, no_library: Boolean(X.no_library), evidence: st.evidence,
      sample_block: st.sampleBlock, market_ctx: st.marketCard ?? null, official_used: st.officialUsed ?? [],
      official_meta: d.officialMeta && (st.officialUsed ?? []).length ? await d.officialMeta(st.officialUsed).catch(() => st.officialUsed.map((id: string) => ({ id }))) : (st.officialUsed ?? []).map((id: string) => ({ id })) };
  }
  if (stage.startsWith('chunk:')) {
    const k = Number(stage.slice(6));
    const qs = I.questions.slice(k * CHUNK, (k + 1) * CHUNK);
    if (!parts.start) throw new Error('bad_input: missing start');
    const out = await d.deepChunk(parts.start, qs, {});
    return out.results;
  }
  if (stage === 'qc') {
    const chunks = I.stages.filter((s: string) => s.startsWith('chunk:'));
    const results = chunks.flatMap((s: string) => parts[s] ?? []);
    if (results.length !== I.questions.length) throw new Error('bad_input: chunks incomplete');
    const qc = await d.deepQC(results, { brief: I.brief, n: I.sample?.n ?? null, sample: parts.start?.sample_block ?? I.sample, import_check: X.import_check ?? null, budgetMs: 40000 });
    return { results, qc };
  }
  if (stage === 'micro') {
    const base = parts.qc?.results ?? parts.run?.results ?? [];
    const n = Math.min(Number(I.sample?.n) || 1000, 5000);
    const m = await d.buildMicrodata({ brief: I.brief, results: base, sample: I.sample, n });
    return m ?? { none: true };
  }
  throw new Error('bad_input: unknown stage ' + stage);
}

// Τελική συναρμολόγηση (ελαφρύ βήμα, χωρίς AI): ΜΙΑ πηγή αλήθειας → αναλυτικά μόνο όπου το πακέτο τα δίνει → Studio
function assemble(job: any, parts: Record<string, any>, d: EngineDeps) {
  const I = job.input ?? {};
  const micro = parts.micro && !parts.micro.none ? parts.micro : null;
  let out: any; let single: any = null; let qc: any = null;
  if (I.kind === 'deep') {
    let results = parts.qc.results;
    if (micro?.export) { const s = d.fromMicrodata(results, micro.export); results = s.results; single = s.report; }
    out = { ...d.assembleFinal(results, parts.start.groupLabels ?? [], (parts.start.published ?? []).length), sample: parts.start.sample_block ?? null, age_groups: parts.start.groupLabels ?? null, market_ctx: parts.start.market_ctx ?? null };
    qc = parts.qc.qc ?? null;
  } else {
    out = JSON.parse(JSON.stringify(parts.run));
    if (micro?.export) { const s = d.fromMicrodata(out.results ?? [], micro.export); out.results = s.results; single = s.report; }
    qc = out.qc_internal ?? null;
  }
  // D-034: επώνυμες πηγές ΜΟΝΟ όσες χρησιμοποιήθηκαν, με ρόλο και άδεια (πριν φύγουν τα εσωτερικά πεδία)
  const offMeta = I.kind === 'deep' ? (parts.start?.official_meta ?? []) : (parts.run?.official_meta ?? []);
  out.sources = clientSources(out.results ?? [], offMeta);
  delete out.official_meta;
  if (!I.features?.analytics) lockAnalytics(out);
  out.single_source = single ? { from: 'microdata', n: single.n, weighting: single.weighting, recomputed: single.recomputed } : { from: 'aggregates', weighting: 'none' };
  // D-038: ποιο μοντέλο χρησιμοποιήθηκε ΠΡΑΓΜΑΤΙΚΑ σε κάθε λειτουργία της έρευνας (εσωτερικό — admin)
  const uses: ModelUse[] = Object.values(parts).flatMap((p: any) => (p && Array.isArray(p.__models) ? p.__models : []));
  const qcAll = { ...(qc ?? {}), single_source: single, queue: { version: I.v, stages: I.stages }, models: summarizeUses(uses) };
  return { results: clientView(out), qc: qcAll, microdata: micro ? { export: micro.export, analysis: micro.analysis ?? null, meta: micro.meta ?? null, non_user_share: micro.non_user_share ?? null } : null };
}

export async function tick(db: Db, d: EngineDeps, o: { worker: string; budgetMs?: number; maxJobs?: number }): Promise<TickResult> {
  const now = () => (d.now ? d.now() : new Date());
  const t0 = Date.now(); const budget = o.budgetMs ?? 50000;
  const res: TickResult = { processed: 0, steps: [], more: false };
  for (let jobs = 0; jobs < (o.maxJobs ?? 1); jobs++) {
    const c = await db.fn<any>('hyperadar_job_claim', { p_worker: o.worker, p_now: iso(now()) });
    if (!c?.job) { res.reason = c?.reason ?? 'empty'; break; }
    res.processed++;
    const job = c.job; const parts: Record<string, any> = { ...(c.parts ?? {}) };
    const stages: string[] = job.input?.stages ?? [];
    let heavyDone = 0; let stage: string = job.stage;
    for (;;) {
      if (HEAVY(stage) && (heavyDone >= 1 || Date.now() - t0 > budget * 0.4)) {   // ένα βαρύ βήμα ανά κλήση → η επόμενη κλήση συνεχίζει
        await db.fn('hyperadar_job_yield', { p_job: job.id, p_token: job.lease_token, p_now: iso(now()) });
        res.more = true; break;
      }
      if (stage === 'save') {
        const fin = assemble(job, parts, d);
        const plan = (CATALOG as any)[job.plan_id];
        const until = plan ? retentionUntil(plan, { completed_at: iso(now()) }) : null;
        const r = await db.fn<any>('hyperadar_job_complete', { p_job: job.id, p_token: job.lease_token, p: { ...fin, weighting: 'none' }, p_retention_until: until, p_cost: 0, p_now: iso(now()) });
        res.steps.push(`${job.id}:save:${r?.ok ? 'ok' : r?.error}`);
        break;
      }
      const m = d.meter(() => execStage(stage, job, parts, d));
      let out: any = null; let err: unknown = null;
      try { out = await m.result; } catch (e) { err = e; }
      const rows = await m.rows(); const fails = m.fails(); const usd = d.usd(rows);
      const used = m.uses ? m.uses() : [];
      if (out && typeof out === 'object' && !Array.isArray(out) && used.length) out = { ...out, __models: used };
      if (d.persist && rows.length) await d.persist(rows, { op: 'queue_' + stage.split(':')[0], account_id: job.account_id, user_id: job.user_id, study_id: job.study_id, plan_id: job.plan_id, request_ok: !err }).catch(() => {});
      const cls = classify(err, fails, job.attempts ?? 0, Date.now());
      if (cls.pause_ai) await db.fn('hyperadar_queue_ai_pause', { p_seconds: cls.pause_ai, p_reason: 'ai_429', p_now: iso(now()) }).catch(() => {});
      const lastTry = (job.attempts ?? 0) + 1 >= (job.max_attempts ?? 4);
      if (err || (degraded(fails) && !lastTry)) {
        const r = await db.fn<any>('hyperadar_job_retry', { p_job: job.id, p_token: job.lease_token, p_error: err ? cls.error : 'degraded:' + fails.map((f) => f.status).join(','), p_transient: cls.transient, p_delay_seconds: cls.delay, p_cost: usd, p_now: iso(now()) });
        res.steps.push(`${job.id}:${stage}:${r?.status ?? 'retry'}`); res.more = true;
        break;
      }
      const next = nextStage(stages, stage) ?? 'save';
      const a = await db.fn<any>('hyperadar_job_advance', { p_job: job.id, p_token: job.lease_token, p_part: stage, p_data: out, p_next: next, p_stage_no: stages.indexOf(next), p_stage_total: stages.length, p_cost: usd, p_now: iso(now()) });
      res.steps.push(`${job.id}:${stage}:${a?.ok ? 'ok' : a?.error}`);
      if (!a?.ok) break;                                            // ακύρωση / όριο κόστους / χαμένο lease
      parts[stage] = out; heavyDone++; stage = next; job.attempts = 0;
    }
  }
  return res;
}

// Πραγματικές μηχανές (μόνο στον server)
export async function realDeps(persist?: EngineDeps['persist']): Promise<EngineDeps> {
  const [deep, survey, micro, single, meter, cost] = await Promise.all([import('./deep'), import('./survey'), import('./microdata'), import('./single'), import('./meter'), import('./costlog')]);
  return {
    deepStart: deep.deepStart, deepChunk: deep.deepChunk, deepQC: deep.deepQC, assembleFinal: deep.assembleFinal, runSurvey: survey.runSurvey as any,
    buildMicrodata: micro.buildMicrodata as any, fromMicrodata: single.fromMicrodata,
    meter: (fn) => { const w = meter.withMeter(fn); return { result: w.result, rows: () => meter.meterRows(w.bucket), fails: () => meter.meterFails(w.bucket), uses: () => meter.meterUses(w.bucket) }; },
    usd: cost.totalUsd, persist,
    officialMeta: async (ids) => {
      const off = await import('./official'); const data = await off.loadOfficial();
      const byId = new Map((data?.series ?? []).map((x) => [x.id, x] as const));
      return ids.map((id) => { const x = byId.get(id); return x ? { id, ds: x.ds, topic: x.topic, label: x.label, year: x.year, src: x.src } : { id }; });
    }
  };
}
