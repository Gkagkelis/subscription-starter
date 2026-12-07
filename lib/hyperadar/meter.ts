// Μετρητής κατανάλωσης OpenAI (μόνο για τον διαχειριστή): tokens ανά κλήση → κόστος ανά έρευνα.
// Ξεχωριστός «κουβάς» ανά αίτημα (AsyncLocalStorage) — ταυτόχρονες κλήσεις δεν μπλέκονται.
import { AsyncLocalStorage } from 'node:async_hooks';
import { modelMap } from './models';

export type MeterRow = { kind: string; model: string; in: number; cached: number; out: number; web?: number; images?: number; ms: number; web_preview?: boolean };
// fails: αποτυχημένες απαντήσεις του παρόχου (429 όριο, 5xx, δίκτυο=0) — η ουρά τις χρησιμοποιεί για παύση/νέα προσπάθεια
export type MeterFail = { status: number; retry_after?: number };
type Bucket = { rows: MeterRow[]; pending: Promise<void>[]; fails?: MeterFail[] };
const als = new AsyncLocalStorage<Bucket>();

export function withMeter<T>(fn: () => Promise<T>): { bucket: Bucket; result: Promise<T> } {
  const bucket: Bucket = { rows: [], pending: [], fails: [] };
  return { bucket, result: als.run(bucket, fn) };
}

export async function oaFetch(url: string, init: RequestInit): Promise<Response> {
  const t0 = Date.now();
  const b = als.getStore();
  // D-037: κεντρική αντιστοίχιση μοντέλων (HYPERADAR_MODEL_MAP) — κενή = καμία αλλαγή
  const map = modelMap();
  if (Object.keys(map).length && typeof init.body === 'string') {
    try { const bj = JSON.parse(init.body); if (bj?.model && map[bj.model]) { bj.model = map[bj.model]; init = { ...init, body: JSON.stringify(bj) }; } } catch { /* όχι JSON */ }
  }
  let r: Response;
  try { r = await fetch(url, init); } catch (e) { b?.fails?.push({ status: 0 }); throw e; }
  if (!r.ok && b?.fails) { const ra = Number(r.headers.get('retry-after')); b.fails.push({ status: r.status, retry_after: Number.isFinite(ra) && ra > 0 ? ra : undefined }); }
  if (r.ok && b) {
    let model = ''; let webPreview = false;
    try { const bj = JSON.parse(String(init.body ?? '{}')); model = bj.model ?? ''; webPreview = Array.isArray(bj.tools) && bj.tools.some((t: any) => t?.type === 'web_search_preview'); } catch { /* */ }
    const kind = url.split('/v1/')[1] ?? url;
    b.pending.push(r.clone().json().then((j: any) => {
      const u = j?.usage ?? {};
      b.rows.push({
        kind, model: j?.model || model,
        in: Number(u.prompt_tokens ?? u.input_tokens ?? 0),
        cached: Number(u.prompt_tokens_details?.cached_tokens ?? u.input_tokens_details?.cached_tokens ?? 0),
        out: Number(u.completion_tokens ?? u.output_tokens ?? 0),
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
