// HYPERADAR 2027 — Φάση 3 · Πάγκος δοκιμών Intelligence (ΜΟΝΟ admin, ΜΟΝΟ εκτός παραγωγής)
// Τρέχει Insights / Advisor / Strategic με ΠΡΑΓΜΑΤΙΚΟ μοντέλο πάνω σε ΥΠΑΡΧΟΥΣΕΣ έρευνες-παραδείγματα της πλατφόρμας
// (ανάγνωση μόνο). ΔΕΝ γράφει τίποτα στη βάση, ΔΕΝ χρεώνει credits. Επιστρέφει το αποτέλεσμα + το ΜΕΤΡΗΜΕΝΟ κόστος της κλήσης
// (tokens από την απάντηση του OpenAI × επίσημες τιμές 7/12) ώστε να τηρείται το όριο των 4€ των δοκιμών.
import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';
import { withMeter, meterRows } from '@/lib/hyperadar/meter';
import { totalUsd, rowUsd } from '@/lib/hyperadar/costlog';
import { llmJson } from '@/lib/hyperadar/brain';
import { greekify } from '@/lib/hyperadar/survey';
import { generateInsights, generateAdvisorReport, advisorChatTurn, generateStrategic, buildPack, type Llm } from '@/lib/hyperadar/intelligence';
import { isLive } from '@/lib/hyperadar/liveEnv';

export const maxDuration = 60;
const llm: Llm = (system, user, o) => llmJson(system, user, o.maxTokens, 55000, 0, o.model);

async function example(id: number) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '', key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=id,created_at,question&result_type=eq.example&id=eq.${Number(id)}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
  const rows = r.ok ? await r.json() : [];
  if (!rows[0]) return null;
  const j = JSON.parse(rows[0].question);
  const n = (j.run?.results ?? []).length;
  return { id: `ex${id}`, title: String(j.brief ?? '').slice(0, 80), brief: j.brief, goal: j.design?.goal ?? null, research_type: n > 20 ? 'deep' : n > 10 ? 'plus' : 'basic',
    engine_version: 'legacy-2026', created_at: rows[0].created_at, status: 'completed', results: j.run, qc: null, legacy_advise: j.advise ?? null };
}

// Δωρεάν (χωρίς AI): πόσοι αριθμοί της ΣΗΜΕΡΙΝΗΣ συμβουλής (adviseSurvey) δεν βρίσκονται σε κανένα αποτέλεσμα της έρευνας
function auditLegacy(study: any) {
  const pack = buildPack(study);
  const vals = pack.facts.map((f) => f.value).filter((v): v is number => v != null);
  const texts: string[] = [];
  const a = study.legacy_advise ?? {};
  for (const k of ['findings', 'segments', 'risks', 'recommendations', 'next_steps']) for (const t of a[k] ?? []) texts.push(String(t));
  let nums = 0; const unmatched: { text: string; n: number }[] = [];
  // μόνο ΠΟΣΟΣΤΑ (αριθμός + %): οι τιμές του αιτήματος (π.χ. 450€) δεν μετράνε εδώ
  for (const t of texts) for (const m of Array.from(t.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g))) {
    const v = Number(m[1].replace(',', '.'));
    nums++;
    if (!vals.some((x) => Math.abs(x - v) <= 0.051 || (Number.isInteger(v) && Math.round(x) === v))) unmatched.push({ text: t.slice(0, 160), n: v });
  }
  return { sentences: texts.length, numbers: nums, unmatched: unmatched.length, examples: unmatched.slice(0, 8) };
}

async function handle(body: any) {
  const caller = await getCaller();
  if (caller.plan !== 'admin') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const ids: number[] = (Array.isArray(body?.ids) ? body.ids : []).slice(0, 10).map(Number);
  const studies = (await Promise.all(ids.map(example))).filter(Boolean) as any[];
  // admin: και έρευνα που μόλις έτρεξε στην προεπισκόπηση (π.χ. Strategic 100×5.000) — περνά ως αντικείμενο, δεν αποθηκεύεται
  for (const s of (Array.isArray(body?.study_objects) ? body.study_objects : []).slice(0, 3))
    if (s && s.results && Array.isArray(s.results.results)) studies.push({ id: 'run', title: String(s.title ?? 'Δοκιμή').slice(0, 80), brief: String(s.brief ?? ''), goal: s.goal ?? null, research_type: s.research_type ?? 'strategic', engine_version: '2027-preview', created_at: new Date().toISOString(), status: 'completed', results: s.results, qc: s.qc ?? null });
  if (!studies.length) return NextResponse.json({ error: 'no_examples' }, { status: 400 });
  const kase = String(body?.case ?? '');
  const t0 = Date.now();
  let out: any;
  if (kase === 'audit_legacy') out = studies.map(auditLegacy);
  else if (kase === 'insights_full' || kase === 'insights_intro') out = await generateInsights({ study: studies[0], level: kase === 'insights_full' ? 'full' : 'intro', llm, polish: greekify });
  else if (kase === 'advisor') out = await generateAdvisorReport({ study: studies[0], llm, polish: greekify });
  else if (kase === 'chat') out = await advisorChatTurn({ study: studies[0], report: body?.report ?? null, history: Array.isArray(body?.history) ? body.history.slice(-6) : [], message: String(body?.message ?? '').slice(0, 1500), llm, polish: greekify });
  else if (kase === 'strategic' || kase === 'comparison') out = await generateStrategic({ mode: kase, studies, corporate: kase === 'strategic' && Array.isArray(body?.corporate) ? body.corporate.slice(0, 3) : undefined, llm, polish: greekify, maxStudies: kase === 'strategic' ? 10 : 3 });
  else return NextResponse.json({ error: 'unknown_case' }, { status: 400 });
  return NextResponse.json({ ok: true, case: kase, ms: Date.now() - t0, out });
}

export async function POST(req: NextRequest) {
  if (isLive(req.headers.get('host'))) return NextResponse.json({ error: 'not_found' }, { status: 404 });   // ποτέ στο ζωντανό site (το hyperadar.eu είναι Preview του gsrl-build)
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  const m = withMeter(() => handle(body));
  const res = await m.result;
  const rows = await meterRows(m.bucket);
  try {
    const j = await res.clone().json();
    return NextResponse.json({ ...j, cost: { usd: totalUsd(rows), basis: 'measured_usage', calls: rows.map((r) => ({ model: r.model, in: r.in, cached: r.cached, out: r.out, usd: rowUsd(r).usd })) } }, { status: res.status });
  } catch { return res; }
}
