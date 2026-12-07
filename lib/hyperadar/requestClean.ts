// HYPERADAR — καθάρισμα εισόδων αιτήματος (κοινό για /survey και /queue — ίδιοι κανόνες, μία φορά γραμμένοι)
import { normRegion } from './survey';
import type { SurveyQ } from './survey';
import { normalizeYesNo } from './scale';

// δείγμα: «Ποιοι απαντούν» για όλους· «σαν τότε» (as_of) και «τυφλό» (web_exclude) ΜΟΝΟ για admin (δοκιμές ακρίβειας)
export function cleanAudience(sample: any, caller: any) {
  const a = String(sample?.audience ?? '').trim().slice(0, 120);
  sample.audience = a && !/^(όλοι|ολοι|all)/i.test(a) ? a : null;
  const sh = Number(sample?.audience_share);
  sample.audience_share = sample.audience && sh > 0 && sh < 100 ? Math.round(sh) : null;
  sample.as_of = caller?.plan === 'admin' && sample?.as_of ? String(sample.as_of).slice(0, 40) : null;
  if (sample.region != null) sample.region = normRegion(String(sample.region).slice(0, 80));
  return sample;
}
export const webExclude = (body: any, caller: any) => (caller?.plan === 'admin' && Array.isArray(body?.web_exclude) ? body.web_exclude.slice(0, 10).map((x: any) => String(x).slice(0, 60)).filter(Boolean) : []);
export const DEEP_TYPES = ['likert', 'single', 'binary', 'multi', 'grid', 'open', 'numeric', 'sum'];
export function cleanQ(x: any, i: number): SurveyQ | null {
  if (!x || !x.text || !DEEP_TYPES.includes(x.type)) return null;
  const arr = (v: any, n: number, len: number) => (Array.isArray(v) ? v.slice(0, n).map((o: any) => String(o).slice(0, len)).filter(Boolean) : []);
  return normalizeYesNo({
    id: String(x.id ?? 'd' + (i + 1)).replace(/[^a-z0-9_-]/gi, '').slice(0, 12) || 'd' + (i + 1),
    text: String(x.text).slice(0, 400), type: x.type, purpose: String(x.purpose ?? '').slice(0, 200),
    options: arr(x.options, 20, 80), rows: arr(x.rows, 20, 90), unit: x.unit ? String(x.unit).slice(0, 12) : null,
    max_choices: Number(x.max_choices) > 0 ? Number(x.max_choices) : null, base: x.base ? String(x.base).slice(0, 160) : null,
    stimulus: x.stimulus ? String(x.stimulus).slice(0, 1200) : null, screener: Boolean(x.screener), section: x.section ? String(x.section).slice(0, 80) : null,
    link_var: null, web: false, funnel_stage: ['awareness', 'interest', 'intent', 'purchase'].includes(x.funnel_stage) ? x.funnel_stage : null
  } as SurveyQ);
}
