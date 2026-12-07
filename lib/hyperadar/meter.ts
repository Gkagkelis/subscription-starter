// Μετρητής κατανάλωσης OpenAI (μόνο για τον διαχειριστή): tokens ανά κλήση → κόστος ανά έρευνα.
// Ξεχωριστός «κουβάς» ανά αίτημα (AsyncLocalStorage) — ταυτόχρονες κλήσεις δεν μπλέκονται.
import { AsyncLocalStorage } from 'node:async_hooks';
import { liveAdapt } from './liveModels';

export type MeterRow = { kind: string; model: string; in: number; cached: number; out: number; web?: number; images?: number; ms: number };
type Bucket = { rows: MeterRow[]; pending: Promise<void>[] };
const als = new AsyncLocalStorage<Bucket>();

export function withMeter<T>(fn: () => Promise<T>): { bucket: Bucket; result: Promise<T> } {
  const bucket: Bucket = { rows: [], pending: [] };
  return { bucket, result: als.run(bucket, fn) };
}

export async function oaFetch(url: string, init: RequestInit): Promise<Response> {
  const t0 = Date.now();
  init = { ...init, body: liveAdapt(url, init.body as any) as any };   // μετάβαση μοντέλων 2027 — μόνο με HYPERADAR_LIVE_MODELS_2027=1
  const r = await fetch(url, init);
  const b = als.getStore();
  if (r.ok && b) {
    let model = '';
    try { model = JSON.parse(String(init.body ?? '{}')).model ?? ''; } catch { /* */ }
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
        ms: Date.now() - t0
      });
    }).catch(() => {}));
  }
  return r;
}

export async function meterRows(b: Bucket): Promise<MeterRow[]> {
  await Promise.allSettled(b.pending);
  return b.rows.slice();
}
