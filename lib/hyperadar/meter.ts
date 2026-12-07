// Μετρητής κατανάλωσης OpenAI (μόνο για τον διαχειριστή): tokens ανά κλήση → κόστος ανά έρευνα.
// Ξεχωριστός «κουβάς» ανά αίτημα (AsyncLocalStorage) — ταυτόχρονες κλήσεις δεν μπλέκονται.
// D-038: ΕΔΩ γίνεται κεντρικά η επιλογή μοντέλου ανά λειτουργία (Model Management, models.ts):
//   κάθε κλήση που φέρει ετικέτα λειτουργίας (header x-hyperadar-fn) → προφίλ → μοντέλο/παράμετροι/όριο κόστους →
//   εφεδρικό ΜΟΝΟ αν το μοντέλο δεν είναι διαθέσιμο και ΜΟΝΟ ίδιας/ανώτερης βαθμίδας → καταγραφή του μοντέλου που χρησιμοποιήθηκε.
import { AsyncLocalStorage } from 'node:async_hooks';
import { modelMap, TAG_HEADER, parseFx, resolve, adaptBody, isModelUnavailable, validateOverrides, v2Enabled, type ModelUse, type Overrides } from './models';

export type MeterRow = { kind: string; model: string; in: number; cached: number; out: number; web?: number; images?: number; ms: number; web_preview?: boolean; fn?: string; reasoning?: number };
// fails: αποτυχημένες απαντήσεις του παρόχου (429 όριο, 5xx, δίκτυο=0) — η ουρά τις χρησιμοποιεί για παύση/νέα προσπάθεια
export type MeterFail = { status: number; retry_after?: number };
type Bucket = { rows: MeterRow[]; pending: Promise<void>[]; fails?: MeterFail[]; uses?: ModelUse[]; opts?: { v2?: boolean; overrides?: Overrides } };
const als = new AsyncLocalStorage<Bucket>();

// opts (ΜΟΝΟ πάγκος αξιολόγησης admin): ρυθμίσεις μοντέλων για ΑΥΤΟ το αίτημα — δεν επηρεάζουν ταυτόχρονα αιτήματα
export function withMeter<T>(fn: () => Promise<T>, opts?: { v2?: boolean; overrides?: Overrides }): { bucket: Bucket; result: Promise<T> } {
  const bucket: Bucket = { rows: [], pending: [], fails: [], uses: [], opts };
  return { bucket, result: als.run(bucket, fn) };
}

// Ρυθμίσεις admin για τα μοντέλα (βάση, migration 008) — φορτώνονται από τον server με cache (models.v2 μόνο)
let overridesLoader: (() => Promise<Overrides>) | null = null;
let ovCache: { at: number; v: Overrides } | null = null;
export function setOverridesLoader(f: (() => Promise<Overrides>) | null) { overridesLoader = f; ovCache = null; }
// Προεπιλογή στον server: ενεργή έκδοση από τη βάση (migration 008) — ΜΟΝΟ με v2 + HYPERADAR_MODELS_DB=1
async function dbOverrides(): Promise<Overrides> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '', key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) return {};
  const r = await fetch(`${url}/rest/v1/rpc/hyperadar_model_config_active`, { method: 'POST', cache: 'no-store', headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: '{}' });
  if (!r.ok) throw new Error('model_config ' + r.status);
  const j = await r.json();
  const v = validateOverrides(j?.config ?? {});
  return v.ok ? v.clean : {};      // μη έγκυρη ενεργή ρύθμιση (π.χ. μοντέλο αποσύρθηκε) → προεπιλογές κώδικα, όχι σπασμένες κλήσεις
}
async function overrides(): Promise<Overrides> {
  if (!overridesLoader && v2Enabled() && process.env.HYPERADAR_MODELS_DB === '1') overridesLoader = dbOverrides;
  if (!overridesLoader) return {};
  if (ovCache && Date.now() - ovCache.at < 60000) return ovCache.v;
  try { const v = await overridesLoader(); ovCache = { at: Date.now(), v }; return v; } catch { return ovCache?.v ?? {}; }
}
// Για τεστ: αντικατάσταση του fetch
let fetchImpl: typeof fetch = (...a) => fetch(...a);
export function setFetch(f: typeof fetch | null) { fetchImpl = f ?? ((...a) => fetch(...a)); }

function record(b: Bucket | undefined, u: ModelUse) { b?.uses?.push(u); }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const errResponse = (status: number, code: string, msg: string) => new Response(JSON.stringify({ error: { code, message: msg } }), { status, headers: { 'content-type': 'application/json' } });

export async function oaFetch(url: string, init: RequestInit): Promise<Response> {
  const b = als.getStore();
  const headers: Record<string, string> = { ...((init.headers as any) ?? {}) };
  const tagRaw = headers[TAG_HEADER]; delete headers[TAG_HEADER];
  init = { ...init, headers };
  let bodyJ: any = null;
  try { bodyJ = typeof init.body === 'string' ? JSON.parse(init.body) : null; } catch { bodyJ = null; }
  const tag = parseFx(tagRaw);
  const api: 'chat' | 'responses' | 'images' = /\/images\//.test(url) ? 'images' : /\/responses/.test(url) ? 'responses' : 'chat';

  // Χωρίς ετικέτα λειτουργίας: σημερινή συμπεριφορά (μόνο HYPERADAR_MODEL_MAP)
  if (!tag || !bodyJ) {
    const map = modelMap();
    if (bodyJ?.model && map[bodyJ.model]) { bodyJ.model = map[bodyJ.model]; init = { ...init, body: JSON.stringify(bodyJ) }; }
    return send(url, init, b, undefined);
  }

  const res = resolve(tag, { v2: b?.opts?.v2, overrides: { ...(await overrides()), ...(b?.opts?.overrides ?? {}) } });
  if (res.error) {
    record(b, { fn: tag.fn, requested: res.profile.primary, used: null, fallback: false, ok: false, mode: res.mode, error: res.error });
    b?.fails?.push({ status: 503 });
    return errResponse(503, res.error, `${res.error}: ${tag.fn}`);
  }
  let last: Response | null = null;
  for (let i = 0; i < res.chain.length; i++) {
    const model = res.chain[i];
    const ad = adaptBody(bodyJ, model, res.profile, api);
    if (ad.error) {
      record(b, { fn: tag.fn, requested: res.chain[0], used: null, fallback: i > 0, ok: false, mode: res.mode, error: ad.error });
      return errResponse(413, ad.error, `${ad.error}: ${tag.fn} (${model})`);
    }
    const one = { ...init, body: JSON.stringify(ad.body) };
    for (let a = 0; a <= res.profile.retries; a++) {
      const r = await send(url, one, b, tag.fn);
      if (r.ok) { record(b, { fn: tag.fn, requested: res.chain[0], used: model, fallback: i > 0, ok: true, mode: res.mode }); return r; }
      last = r;
      if ([500, 502, 503].includes(r.status) && a < res.profile.retries) { await sleep(300 * 2 ** a); continue; }
      break;
    }
    const txt = await last!.text();
    if (i < res.chain.length - 1 && isModelUnavailable(last!.status, txt)) {
      record(b, { fn: tag.fn, requested: res.chain[0], used: null, fallback: i > 0, ok: false, mode: res.mode, error: `unavailable:${model}` });
      continue;
    }
    record(b, { fn: tag.fn, requested: res.chain[0], used: model, fallback: i > 0, ok: false, mode: res.mode, error: `http_${last!.status}` });
    return new Response(txt, { status: last!.status, headers: last!.headers });
  }
  return last ?? errResponse(503, 'model_unavailable', tag.fn);
}

async function send(url: string, init: RequestInit, b: Bucket | undefined, fn: string | undefined): Promise<Response> {
  const t0 = Date.now();
  let r: Response;
  try { r = await fetchImpl(url, init); } catch (e) { b?.fails?.push({ status: 0 }); throw e; }
  if (!r.ok && b?.fails) { const ra = Number(r.headers.get('retry-after')); b.fails.push({ status: r.status, retry_after: Number.isFinite(ra) && ra > 0 ? ra : undefined }); }
  if (r.ok && b) {
    let model = ''; let webPreview = false;
    try { const bj = JSON.parse(String(init.body ?? '{}')); model = bj.model ?? ''; webPreview = Array.isArray(bj.tools) && bj.tools.some((t: any) => t?.type === 'web_search_preview'); } catch { /* */ }
    const kind = url.split('/v1/')[1] ?? url;
    b.pending.push(r.clone().json().then((j: any) => {
      const u = j?.usage ?? {};
      b.rows.push({
        kind, model: j?.model || model, fn,
        in: Number(u.prompt_tokens ?? u.input_tokens ?? 0),
        cached: Number(u.prompt_tokens_details?.cached_tokens ?? u.input_tokens_details?.cached_tokens ?? 0),
        out: Number(u.completion_tokens ?? u.output_tokens ?? 0),
        reasoning: Number(u.completion_tokens_details?.reasoning_tokens ?? u.output_tokens_details?.reasoning_tokens ?? 0) || undefined,
        web: Array.isArray(j?.output) ? j.output.filter((o: any) => o?.type === 'web_search_call').length : undefined,
        images: Array.isArray(j?.data) ? j.data.length : undefined,
        ms: Date.now() - t0,
        web_preview: webPreview || undefined
      });
    }).catch(() => {}));
  }
  return r;
}

export async function meterRows(b: Bucket): Promise<MeterRow[]> {
  await Promise.allSettled(b.pending);
  return b.rows.slice();
}

export function meterFails(b: Bucket): MeterFail[] { return (b.fails ?? []).slice(); }
export function meterUses(b: Bucket): ModelUse[] { return (b.uses ?? []).slice(); }
// Τρέχων κουβάς (για όσους χρειάζονται τις καταγραφές χωρίς να τον κρατούν)
export function currentUses(): ModelUse[] { return (als.getStore()?.uses ?? []).slice(); }
