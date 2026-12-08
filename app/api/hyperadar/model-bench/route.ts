// HYPERADAR 2027 — Πάγκος αξιολόγησης μοντέλων (D-038 · προϋπολογισμός ιδιοκτήτη ≤ 3€) — ΜΟΝΟ admin, ΜΟΝΟ εκτός παραγωγής
// Τρέχει τις ΠΡΑΓΜΑΤΙΚΕΣ οδηγίες (prompts) της πλατφόρμας με ΙΔΙΑ είσοδο σε διαφορετικά μοντέλα και επιστρέφει έξοδο + ΜΕΤΡΗΜΕΝΑ
// tokens/κόστος/χρόνο. ΔΕΝ γράφει τίποτα στη βάση, ΔΕΝ χρεώνει credits. Η βαθμολόγηση γίνεται εκτός (scripts/model-bench-score.ts)
// με δεδομένα αναφοράς που υπολογίζονται από κώδικα (πάνελ / Eurostat), όχι από AI.
import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';
import { withMeter, meterRows, meterUses, oaFetch } from '@/lib/hyperadar/meter';
import { totalUsd, rowUsd } from '@/lib/hyperadar/costlog';
import { llmJson, llmText, brainErrors } from '@/lib/hyperadar/brain';
import { fx, MODEL_INFO, TAG_HEADER, type Fn, type Effort, type Profile } from '@/lib/hyperadar/models';
import { DESIGN_SYSTEM, ESTIMATE_SYSTEM, CALIBRATION, PERSONA_SYSTEM, designSurvey, greekify } from '@/lib/hyperadar/survey';
import { OUTLINE_SYSTEM, PARSE_SYSTEM, REVIEW_SYSTEM, PROFILE_SYSTEM } from '@/lib/hyperadar/deep';
import { CONSIST_SYSTEM } from '@/lib/hyperadar/qc';
import { webStat, webErrors } from '@/lib/hyperadar/web';
import { generateInsights, generateAdvisorReport, advisorChatTurn, generateStrategic, type Llm } from '@/lib/hyperadar/intelligence';
import { isLive } from '@/lib/hyperadar/liveEnv';

export const runtime = 'nodejs';
export const maxDuration = 60;

const SYSTEMS: Record<string, () => string> = {
  design: () => DESIGN_SYSTEM, estimate: () => ESTIMATE_SYSTEM + '\n' + CALIBRATION, outline: () => OUTLINE_SYSTEM, parse: () => PARSE_SYSTEM,
  review: () => REVIEW_SYSTEM, profile: () => PROFILE_SYSTEM, qc: () => CONSIST_SYSTEM, persona: () => PERSONA_SYSTEM
};

async function example(id: number) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '', key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=id,created_at,question&result_type=eq.example&id=eq.${Number(id)}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
  const rows = r.ok ? await r.json() : [];
  if (!rows[0]) return null;
  const j = JSON.parse(rows[0].question);
  const n = (j.run?.results ?? []).length;
  return { id: `ex${id}`, title: String(j.brief ?? '').slice(0, 80), brief: j.brief, goal: j.design?.goal ?? null, research_type: n > 20 ? 'deep' : n > 10 ? 'plus' : 'basic',
    engine_version: 'legacy-2026', created_at: rows[0].created_at, status: 'completed', results: j.run, qc: null };
}

async function handle(b: any) {
  const fn = String(b.fn ?? '') as Fn;
  const model = String(b.model ?? '');
  if (!MODEL_INFO[model]) return { error: 'unknown_model' };
  const legacy = MODEL_INFO[model].family === 'gpt4';
  const kase = String(b.case ?? 'prompt');
  const t0 = Date.now();
  brainErrors.length = 0; webErrors.length = 0;
  const tag = fx(fn, legacy ? model : 'gpt-4.1-mini');
  let out: any = null;
  if (kase === 'prompt') {
    const sys = SYSTEMS[String(b.system)]?.();
    if (!sys) return { error: 'unknown_system' };
    const k = Math.max(1, Math.min(3, Number(b.k) || 1));
    out = await Promise.all(Array.from({ length: k }, () => llmJson(sys + (b.system_suffix ? '\n' + String(b.system_suffix).slice(0, 400) : ''), String(b.user ?? '').slice(0, 60000), Number(b.max_tokens) || 2000, 55000, Number(b.temperature ?? 0), tag)));
  } else if (kase === 'compat') {
    out = await llmJson('Απάντησε ΜΟΝΟ JSON {"answer": "...", "n": αριθμός}.', 'Πόσες είναι οι μέρες της εβδομάδας; Γράψε την απάντηση στα ελληνικά.', 300, 30000, Number(b.temperature ?? 0), tag);
  } else if (kase === 'web') {
    // ΛΕΙΤΟΥΡΓΙΑ ΔΟΚΙΜΗΣ (exclude): ΧΩΡΙΣ μνήμη αναζητήσεων και ΧΩΡΙΣ βιβλιοθήκη → καμία εγγραφή στη βάση
    out = await webStat(String(b.question ?? ''), String(b.topic ?? ''), { exclude: ['hyperadar-model-bench'] });
  } else if (kase === 'chat_text') {
    out = await llmText(String(b.system ?? '').slice(0, 8000), (Array.isArray(b.messages) ? b.messages : []).slice(-8), Number(b.max_tokens) || 500, 40000, tag);
  } else if (kase === 'design_full') {
    return { error: 'disabled: γράφει μνήμη αναζητήσεων στη βάση' };
    out = await designSurvey(String(b.brief ?? ''), b.region ?? undefined, { max_q: b.max_q ?? null });
  } else if (kase === 'image') {
    const key = process.env.HYPERADAR_OPENAI_KEY || process.env.OPENAI_API_KEY || '';
    const r = await oaFetch('https://api.openai.com/v1/images/generations', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, prompt: String(b.prompt ?? '').slice(0, 1500), size: '1024x1024', quality: 'medium', output_format: 'webp', output_compression: 72, n: 1 }) });
    const j = await r.json().catch(() => null);
    out = { status: r.status, ok: r.ok, bytes: j?.data?.[0]?.b64_json ? Math.round(j.data[0].b64_json.length * 0.75) : 0, error: r.ok ? null : JSON.stringify(j).slice(0, 300), b64_head: j?.data?.[0]?.b64_json ? String(j.data[0].b64_json).slice(0, 64) : null, usage: j?.usage ?? null };
  } else if (['insights', 'advisor', 'chat', 'strategic', 'comparison'].includes(kase)) {
    const ids: number[] = (Array.isArray(b.ids) ? b.ids : []).slice(0, 10).map(Number);
    const studies = (await Promise.all(ids.map(example))).filter(Boolean) as any[];
    if (!studies.length) return { error: 'no_examples' };
    const llm: Llm = (system, user, o) => llmJson(system, user, o.maxTokens, 55000, 0, o.model);
    if (kase === 'insights') out = await generateInsights({ study: studies[0], level: 'full', llm, polish: greekify, model: tag });
    else if (kase === 'advisor') out = await generateAdvisorReport({ study: studies[0], llm, polish: greekify, model: tag });
    else if (kase === 'chat') out = await advisorChatTurn({ study: studies[0], report: b.report ?? null, history: [], message: String(b.message ?? '').slice(0, 1500), llm, polish: greekify, model: tag });
    else out = await generateStrategic({ mode: kase as any, studies, llm, polish: greekify, model: tag, maxStudies: kase === 'strategic' ? 10 : 3 });
  } else return { error: 'unknown_case' };
  return { ok: true, case: kase, fn, model, ms: Date.now() - t0, out, errors: [...brainErrors, ...webErrors].slice(0, 6) };
}

export async function POST(req: NextRequest) {
  if (isLive(req.headers.get('host'))) return NextResponse.json({ error: 'not_found' }, { status: 404 });   // ποτέ στο ζωντανό site (το hyperadar.eu είναι Preview του gsrl-build)
  const c = await getCaller();
  if (c.plan !== 'admin') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  let b: any; try { b = await req.json(); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  const fn = String(b?.fn ?? '') as Fn; const model = String(b?.model ?? '');
  const prof: Partial<Profile> = { primary: model, fallback: null, effort: (b?.effort ?? null) as Effort | null, temperature: b?.profile_temperature ?? null, max_cost_usd: Math.min(2, Number(b?.max_cost_usd) || 0.6), retries: 0 };
  const legacy = MODEL_INFO[model]?.family === 'gpt4';
  const m = withMeter(() => handle(b), legacy ? { v2: false } : { v2: true, overrides: { [fn]: prof } as any });
  const res = await m.result.catch((e: any) => ({ error: 'exception', message: String(e?.message ?? e).slice(0, 300) }));
  const rows = await meterRows(m.bucket);
  return NextResponse.json({ ...res, uses: meterUses(m.bucket), cost: { usd: totalUsd(rows), basis: 'measured_usage', calls: rows.map((r) => ({ model: r.model, fn: r.fn, in: r.in, cached: r.cached, out: r.out, reasoning: r.reasoning ?? 0, web: r.web ?? 0, ms: r.ms, usd: rowUsd(r).usd })) } });
}
