// HYPERADAR 2027 — Δοκιμές Model Management (D-038). ΚΑΜΙΑ κλήση AI: ψεύτικο fetch που καταγράφει τι θα στελνόταν.
import * as M from '../lib/hyperadar/models';
import { withMeter, meterUses, meterRows, setFetch, setOverridesLoader } from '../lib/hyperadar/meter';
import { llmJson, llmText } from '../lib/hyperadar/brain';
import { rowUsd } from '../lib/hyperadar/costlog';

let pass = 0, fail = 0;
const ok = (id: string, c: boolean, d = '') => { if (c) { pass++; console.log('✓ ' + id); } else { fail++; console.log('✗ ' + id + ' ' + d); } };
const NOW = new Date('2026-12-07T20:00:00Z').getTime();
const AFTER = new Date('2027-01-20T00:00:00Z').getTime();

type Sent = { url: string; body: any; headers: Record<string, string> };
let sent: Sent[] = [];
let script: ((s: Sent) => Response) | null = null;
const okJson = (model: string, content = '{"a":1}') => new Response(JSON.stringify({ model, choices: [{ message: { content } }], usage: { prompt_tokens: 1000, completion_tokens: 200, completion_tokens_details: { reasoning_tokens: 50 } } }), { status: 200 });
setFetch((async (url: any, init: any) => {
  const s: Sent = { url: String(url), body: JSON.parse(String(init.body)), headers: { ...(init.headers ?? {}) } };
  sent.push(s);
  return script ? script(s) : okJson(s.body.model);
}) as any);
process.env.HYPERADAR_OPENAI_KEY = 'test-key-not-real';
const reset = () => { sent = []; script = null; };

(async () => {
  // ── 1. Ετικέτες ──
  ok('M1 fx/parseFx', M.parseFx(M.fx('estimate', 'gpt-4.1-mini'))?.fn === 'estimate' && M.parseFx(M.fx('estimate', 'gpt-4.1-mini'))?.legacy === 'gpt-4.1-mini');
  ok('M2 fx ιδεμποτεντικό', M.fx('qc', M.fx('qc', 'gpt-4.1')) === 'fn:qc:gpt-4.1');
  ok('M3 άγνωστη λειτουργία → null', M.parseFx('fn:hack:gpt-4.1') === null && M.parseFx('gpt-4.1') === null);

  // ── 2. Legacy = ακριβώς σήμερα ──
  delete process.env.HYPERADAR_MODELS_V2;
  const L1 = M.resolve({ fn: 'design', legacy: 'gpt-4.1' }, { now: NOW });
  ok('M4 legacy: ίδιο μοντέλο + γρήγορο εφεδρικό (σημερινή συμπεριφορά)', L1.mode === 'legacy' && L1.chain.join() === 'gpt-4.1,gpt-4o-mini');
  const L2 = M.resolve({ fn: 'ask', legacy: 'gpt-4o-mini' }, { now: NOW });
  ok('M5 legacy γρήγορο: χωρίς εφεδρικό', L2.chain.join() === 'gpt-4o-mini');
  reset();
  let w = withMeter(() => llmJson('sys', 'user', 900, 5000, 0.1, M.fx('estimate', 'gpt-4.1-mini')));
  await w.result;
  ok('M6 legacy αίτημα αμετάβλητο (μοντέλο, temperature, όριο, json)', sent.length === 1 && sent[0].body.model === 'gpt-4.1-mini' && sent[0].body.temperature === 0.1 && sent[0].body.max_completion_tokens === 900 && sent[0].body.response_format?.type === 'json_object' && !('reasoning_effort' in sent[0].body));
  ok('M7 η ετικέτα ΔΕΝ φεύγει προς τον πάροχο', !(M.TAG_HEADER in sent[0].headers));
  const u1 = meterUses(w.bucket);
  ok('M8 καταγραφή χρήσης μοντέλου', u1.length === 1 && u1[0].fn === 'estimate' && u1[0].used === 'gpt-4.1-mini' && !u1[0].fallback);
  const rows1 = await meterRows(w.bucket);
  ok('M9 γραμμή κόστους με λειτουργία + reasoning tokens', rows1[0]?.fn === 'estimate' && rows1[0]?.reasoning === 50);
  // legacy: σε «μη διαθέσιμο μοντέλο» → γρήγορο (όπως σήμερα)
  reset(); script = (s) => s.body.model === 'gpt-4.1' ? new Response('{"error":{"message":"The model `gpt-4.1` does not exist","code":"model_not_found"}}', { status: 404 }) : okJson(s.body.model);
  w = withMeter(() => llmJson('s', 'u', 500, 5000, 0, M.fx('design', 'gpt-4.1')));
  const r7 = await w.result;
  ok('M10 legacy εφεδρεία σε 404 (όπως σήμερα) + καταγραφή', r7?.a === 1 && sent.map((s) => s.body.model).join() === 'gpt-4.1,gpt-4o-mini' && meterUses(w.bucket).some((u) => u.fallback && u.used === 'gpt-4o-mini'));
  // HYPERADAR_MODEL_MAP εξακολουθεί να ισχύει
  process.env.HYPERADAR_MODEL_MAP = JSON.stringify({ 'gpt-4.1-mini': 'gpt-6-luna' });
  reset(); w = withMeter(() => llmJson('s', 'u', 900, 5000, 0.1, M.fx('estimate', 'gpt-4.1-mini'))); await w.result;
  ok('M11 μετονομασία legacy → gpt-6-luna με σωστές παραμέτρους (effort none, temperature κρατιέται)', sent[0].body.model === 'gpt-6-luna' && sent[0].body.reasoning_effort === 'none' && sent[0].body.temperature === 0.1);
  delete process.env.HYPERADAR_MODEL_MAP;

  // ── 3. v2 ──
  process.env.HYPERADAR_MODELS_V2 = '1';
  for (const fn of M.ALL_FNS) {
    const p = M.DEFAULTS_V2[fn];
    const e = M.validateProfile(fn, p, NOW);
    if (e.length) ok('M12 προεπιλογή v2 έγκυρη: ' + fn, false, e.join('; '));
  }
  ok('M12 όλες οι προεπιλογές v2 έγκυρες', M.ALL_FNS.every((fn) => M.validateProfile(fn, M.DEFAULTS_V2[fn], NOW).length === 0));
  ok('M13 v2: κανένα μοντέλο που αποσύρεται/αποσύρθηκε στις προεπιλογές', M.ALL_FNS.every((fn) => { const i = M.MODEL_INFO[M.DEFAULTS_V2[fn].primary]; return i && i.status === 'active'; }));
  ok('M14 v2: ισχύουν και ΜΕΤΑ τις 14/1/2027', M.ALL_FNS.every((fn) => M.resolve({ fn, legacy: 'x' }, { now: AFTER, v2: true }).chain.length > 0));
  ok('M15 legacy ΜΕΤΑ τις 14/1/2027 → η αναφορά αποσύρσεων το δείχνει', M.deprecationReport('2027-01-20', { } as any).filter((r) => r.risk === 'stopped').length >= 20);

  reset(); w = withMeter(() => llmJson('sys', 'user', 900, 5000, 0.1, M.fx('estimate', 'gpt-4.1-mini'))); await w.result;
  ok('M16 v2 εκτίμηση → gpt-6-luna, effort low (αξιολόγηση 8/12), χωρίς temperature, +περιθώριο', sent[0].body.model === 'gpt-6-luna' && sent[0].body.reasoning_effort === 'low' && !('temperature' in sent[0].body) && sent[0].body.max_completion_tokens === 900 + 1500);
  reset(); w = withMeter(() => llmJson('sys', 'user', 3200, 5000, 0, M.fx('design', 'gpt-4.1'))); await w.result;
  ok('M17 v2 σχεδιασμός → gpt-6.2-sol, effort low, ΧΩΡΙΣ temperature, +περιθώριο reasoning', sent[0].body.model === 'gpt-6.2-sol' && sent[0].body.reasoning_effort === 'low' && !('temperature' in sent[0].body) && sent[0].body.max_completion_tokens === 3200 + 1500);
  ok('M18 v2: json_object διατηρείται', sent[0].body.response_format?.type === 'json_object');
  // Responses API (αναζήτηση)
  const ad = M.adaptBody({ model: 'x', tools: [{ type: 'web_search' }], input: 'q' }, 'gpt-6-luna', M.DEFAULTS_V2.web, 'responses');
  ok('M19 Responses: reasoning.effort, max_output_tokens, εργαλείο αμετάβλητο', ad.body.reasoning?.effort === 'low' && ad.body.max_output_tokens > 0 && !('max_completion_tokens' in ad.body) && ad.body.tools[0].type === 'web_search');
  // astra δεν δέχεται none
  ok('M20 astra: effort none → low', M.effectiveEffort('gpt-6.2-astra', 'none') === 'low' && M.effectiveEffort('gpt-6-luna', 'none') === 'none');
  // όριο κόστους
  const big = 'α'.repeat(2_000_000);
  const cc = M.adaptBody({ messages: [{ role: 'user', content: big }], max_completion_tokens: 8000 }, 'gpt-6.2-sol', M.DEFAULTS_V2.design, 'chat');
  ok('M21 όριο κόστους κλήσης: πολύ μεγάλο αίτημα δεν στέλνεται', cc.error === 'cost_cap_input' || cc.error === 'cost_cap');
  const c2 = M.adaptBody({ messages: [{ role: 'user', content: 'x' }], max_completion_tokens: 100000 }, 'gpt-6.2-sol', { ...M.DEFAULTS_V2.design, max_cost_usd: 0.2 }, 'chat');
  ok('M22 όριο κόστους κόβει την έξοδο ώστε χειρότερη περίπτωση ≤ όριο', !c2.error && (c2.worst_usd ?? 9) <= 0.2 && c2.body.max_completion_tokens <= 20000);
  reset(); w = withMeter(() => llmJson('s', big, 8000, 5000, 0, M.fx('design', 'gpt-4.1'))); const rcap = await w.result;
  ok('M23 υπέρβαση ορίου → καμία κλήση, null, καταγραφή', rcap === null && sent.length === 0 && meterUses(w.bucket)[0]?.error?.startsWith('cost_cap') === true);

  // καμία αθόρυβη υποβάθμιση
  reset(); script = (s) => new Response('{"error":{"code":"model_not_found","message":"model_not_found"}}', { status: 404 });
  w = withMeter(() => llmJson('s', 'u', 500, 5000, 0, M.fx('design', 'gpt-4.1'))); const r12 = await w.result;
  ok('M24 v2 χωρίς εφεδρικό: δεν πέφτει σιωπηλά σε φθηνότερο μοντέλο', r12 === null && sent.length === 1 && sent[0].body.model === 'gpt-6.2-sol');
  // εφεδρικό κατώτερης βαθμίδας χωρίς allow_downgrade → απορρίπτεται στην επικύρωση και αγνοείται στην επίλυση
  const vd = M.validateOverrides({ design: { fallback: 'gpt-6-luna' } }, NOW);
  ok('M25 επικύρωση: εφεδρικό κατώτερης βαθμίδας χωρίς ρητή άδεια → λάθος', !vd.ok && vd.errors.some((e) => /κατώτερης/.test(e)));
  const rd = M.resolve({ fn: 'design', legacy: 'gpt-4.1' }, { v2: true, overrides: { design: { fallback: 'gpt-6-luna' } }, now: NOW });
  ok('M26 επίλυση: κατώτερο εφεδρικό αγνοείται', rd.chain.join() === 'gpt-6.2-sol');
  const ra = M.resolve({ fn: 'design', legacy: 'gpt-4.1' }, { v2: true, overrides: { design: { fallback: 'gpt-6-luna', allow_downgrade: true } }, now: NOW });
  ok('M27 ρητή άδεια υποβάθμισης → επιτρέπεται (και καταγράφεται)', ra.chain.join() === 'gpt-6.2-sol,gpt-6-luna');
  // εφεδρικό ανώτερης βαθμίδας σε 404 → χρησιμοποιείται και καταγράφεται
  setOverridesLoader(async () => ({ estimate: { fallback: 'gpt-6.2-sol' } }));
  reset(); script = (s) => s.body.model === 'gpt-6-luna' ? new Response('{"error":{"code":"model_not_found","message":"The model gpt-6-luna does not exist"}}', { status: 404 }) : okJson(s.body.model);
  w = withMeter(() => llmJson('s', 'u', 900, 5000, 0.1, M.fx('estimate', 'gpt-4.1-mini'))); const r13 = await w.result;
  const u13 = meterUses(w.bucket);
  ok('M28 εφεδρικό ίδιας/ανώτερης βαθμίδας σε 404 + καταγραφή fallback', r13?.a === 1 && sent.map((s) => s.body.model).join() === 'gpt-6-luna,gpt-6.2-sol' && u13.some((u) => u.fallback && u.used === 'gpt-6.2-sol'));
  ok('M29 το εφεδρικό sol δεν κουβαλά temperature (effort low)', !('temperature' in sent[1].body) && sent[1].body.reasoning_effort === 'low');
  reset(); w = withMeter(() => llmText('s', [{ role: 'user', content: 'γεια' }], 300, 5000, M.fx('persona_chat', 'gpt-4o-mini'))); await w.result;
  ok('M29b Persona: luna effort none + temperature 0.8 (ποικιλία χαρακτήρα)', sent[0]?.body.model === 'gpt-6-luna' && sent[0]?.body.reasoning_effort === 'none' && sent[0]?.body.temperature === 0.8);
  // 429 → ΟΧΙ εφεδρικό (περιμένει η ουρά)
  reset(); script = () => new Response('{"error":{"message":"rate limit"}}', { status: 429, headers: { 'retry-after': '7' } });
  w = withMeter(() => llmJson('s', 'u', 900, 5000, 0.1, M.fx('estimate', 'gpt-4.1-mini'))); await w.result;
  ok('M30 429: ούτε εφεδρικό ούτε άμεσες επαναλήψεις (η ουρά κάνει παύση)', sent.length === 1);
  // 503 → 1 άμεση επανάληψη (retries=1)
  let n503 = 0; reset(); script = (s) => (n503++ === 0 ? new Response('busy', { status: 503 }) : okJson(s.body.model));
  w = withMeter(() => llmJson('s', 'u', 900, 5000, 0.1, M.fx('estimate', 'gpt-4.1-mini'))); const r16 = await w.result;
  ok('M31 503 → μία άμεση επανάληψη και επιτυχία', r16?.a === 1 && sent.length === 2);
  setOverridesLoader(null);
  // απενεργοποιημένη λειτουργία
  const vdis = M.validateOverrides({ estimate: { enabled: false } }, NOW);
  ok('M32 βασικές λειτουργίες έρευνας δεν απενεργοποιούνται', !vdis.ok);
  setOverridesLoader(async () => ({ persona_chat: { enabled: false } }));
  reset(); const t17 = await llmText('s', [{ role: 'user', content: 'γεια' }], 300, 5000, M.fx('persona_chat', 'gpt-4o-mini'));
  ok('M33 απενεργοποιημένη λειτουργία → καμία κλήση', t17 === null && sent.length === 0);
  setOverridesLoader(null);
  // επικύρωση: αποσυρμένα / άγνωστα / Anthropic / effort / temperature
  ok('M34 v2 απορρίπτει μοντέλα που αποσύρονται', !M.validateOverrides({ insights: { primary: 'gpt-4.1-mini' } }, NOW).ok);
  ok('M35 v2 απορρίπτει αποσυρμένο εφεδρικό εικόνας gpt-image-1', !M.validateOverrides({ image: { fallback: 'gpt-image-1' } }, NOW).ok);
  ok('M36 Anthropic δεν γίνεται εφεδρικό (μη διαθέσιμος πάροχος)', !M.validateOverrides({ advisor: { fallback: 'claude-haiku-5-5' } }, NOW).ok);
  ok('M37 astra με effort none → λάθος', !M.validateOverrides({ strategic: { primary: 'gpt-6.2-astra', effort: 'none' } }, NOW).ok);
  ok('M38 temperature χωρίς effort none → λάθος', !M.validateOverrides({ insights: { temperature: 0.5 } }, NOW).ok);
  ok('M39 έγκυρη αλλαγή: Strategic → astra medium', M.validateOverrides({ strategic: { primary: 'gpt-6.2-astra', effort: 'medium', max_cost_usd: 2 } }, NOW).ok);
  ok('M40 άγνωστο πεδίο/λειτουργία → λάθος', !M.validateOverrides({ insights: { model: 'x' } }, NOW).ok && !M.validateOverrides({ foo: {} }, NOW).ok);
  ok('M41 εικόνα: v2 αλυσίδα χωρίς gpt-image-1', M.resolve({ fn: 'image', legacy: 'gpt-image-2.6-flare' }, { v2: true, now: NOW }).chain.join() === 'gpt-image-2.6-flare');
  ok('M42 Anthropic κλειστό χωρίς ρητή ενεργοποίηση', M.anthropicEnabled({ ANTHROPIC_API_KEY: 'x' } as any) === false && M.anthropicEnabled({ ANTHROPIC_API_KEY: 'x', HYPERADAR_ANTHROPIC_ENABLED: '1' } as any) === true);
  // σύνοψη χρήσεων
  const sum = M.summarizeUses([{ fn: 'design', requested: 'gpt-6.2-sol', used: 'gpt-6-luna', fallback: true, ok: true, mode: 'v2' }, { fn: 'estimate', requested: 'gpt-6-luna', used: 'gpt-6-luna', fallback: false, ok: true, mode: 'v2' }]);
  ok('M43 σύνοψη: εντοπίζει υποβάθμιση', sum.any_downgrade && sum.by_fn.design.fallback === 1);
  // κόστος
  const cl = rowUsd({ kind: 'chat/completions', model: 'gpt-6-luna', in: 1_000_000, cached: 0, out: 1_000_000, ms: 1 });
  const cs = rowUsd({ kind: 'chat/completions', model: 'gpt-6.2-sol', in: 1_000_000, cached: 500_000, out: 100_000, ms: 1 });
  ok('M44 κόστος GPT-6 από επίσημες τιμές (luna 0,60$ · sol 2,05$)', cl.usd === 0.6 && cl.known && cs.usd === 2.05);
  const ci = rowUsd({ kind: 'images/generations', model: 'gpt-image-2.6-flare', in: 100, cached: 0, out: 1000, images: 1, ms: 1 });
  ok('M45 κόστος εικόνας από tokens (2.6-flare)', ci.known && Math.abs(ci.usd - (100 * 5 + 1000 * 30) / 1e6) < 1e-9);
  delete process.env.HYPERADAR_MODELS_V2;

  console.log(`\nModel Management: ${pass}/${pass + fail} ${fail ? '✗' : '✓'}`);
  if (fail) process.exit(1);
})();
