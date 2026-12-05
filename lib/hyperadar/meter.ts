// Μετρητής κατανάλωσης OpenAI (μόνο για τον διαχειριστή): tokens ανά κλήση → κόστος ανά έρευνα.
// Διαβάζει ένα αντίγραφο της απάντησης — δεν επηρεάζει τη ροή.
export type MeterRow = { kind: string; model: string; in: number; cached: number; out: number; img_in?: number; web?: number; images?: number; ms: number };
export const aiMeter: MeterRow[] = [];
const pending: Promise<void>[] = [];

export async function oaFetch(url: string, init: RequestInit & { signal?: AbortSignal }): Promise<Response> {
  const t0 = Date.now();
  const r = await fetch(url, init);
  if (r.ok) {
    let model = '';
    try { model = JSON.parse(String(init.body ?? '{}')).model ?? ''; } catch { /* */ }
    const kind = url.split('/v1/')[1] ?? url;
    pending.push(r.clone().json().then((j: any) => {
      const u = j?.usage ?? {};
      aiMeter.push({
        kind, model: j?.model || model,
        in: Number(u.prompt_tokens ?? u.input_tokens ?? 0),
        cached: Number(u.prompt_tokens_details?.cached_tokens ?? u.input_tokens_details?.cached_tokens ?? 0),
        out: Number(u.completion_tokens ?? u.output_tokens ?? 0),
        img_in: Number(u.input_tokens_details?.image_tokens ?? 0) || undefined,
        web: Array.isArray(j?.output) ? j.output.filter((o: any) => o?.type === 'web_search_call').length : undefined,
        images: Array.isArray(j?.data) ? j.data.length : undefined,
        ms: Date.now() - t0
      });
    }).catch(() => {}));
  }
  return r;
}

export async function meterSnapshot(): Promise<MeterRow[]> {
  await Promise.allSettled(pending.splice(0));
  return aiMeter.slice();
}
export function meterReset() { aiMeter.length = 0; pending.length = 0; }
