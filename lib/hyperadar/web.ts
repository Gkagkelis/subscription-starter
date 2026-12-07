import { oaFetch } from './meter';
import { libraryAddWeb } from './library';
import { fx, TAG_HEADER } from './models';
// Hyperadar ζωντανό ψάξιμο: πραγματικές δημοσιευμένες έρευνες/στατιστικά
// την ώρα της ερώτησης, μέσω του web search της OpenAI.
// ΚΑΝΟΝΑΣ: νούμερο από εδώ εμφανίζεται ΜΟΝΟ με πηγή (τίτλος + link).
// Χωρίς αξιόπιστο εύρημα → found:false και το UI το δείχνει ως υπόθεση.

export type WebStat = {
  found: boolean;
  stat_text: string;
  pct: number | null;
  source_title: string;
  source_url: string;
  year: string | null;
};

export const webErrors: string[] = [];

function parse(text: string): WebStat | null {
  try {
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return null;
    const j = JSON.parse(m[0]);
    const url = String(j.source_url ?? '');
    return {
      found: Boolean(j.found) && /^https?:\/\//.test(url),
      stat_text: String(j.stat_text ?? '').slice(0, 400),
      pct: j.pct != null && !Number.isNaN(Number(j.pct)) ? Number(j.pct) : null,
      source_title: String(j.source_title ?? '').slice(0, 200),
      source_url: url.slice(0, 500),
      year: j.year ? String(j.year).slice(0, 12) : null
    };
  } catch {
    return null;
  }
}

// Το /v1/responses της OpenAI βγάζει τα κείμενα σε output[].content[].text
function extractText(j: any): string {
  if (typeof j?.output_text === 'string' && j.output_text) return j.output_text;
  let s = '';
  for (const item of j?.output ?? []) {
    for (const c of item?.content ?? []) {
      if (typeof c?.text === 'string') s += c.text + '\n';
    }
  }
  return s;
}

async function withTimeout(p: Promise<Response>, ms: number): Promise<Response> {
  return (await Promise.race([
    p,
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error('web_timeout')), ms))
  ])) as Response;
}

// opt (ΜΟΝΟ δοκιμές admin): exclude = λέξεις/domains που ΔΕΝ επιτρέπονται (π.χ. η ίδια η έρευνα που ελέγχουμε) · until = «σκέψου σαν τότε»
// Μνήμη ευρημάτων (90 μέρες): ίδια ερώτηση + ίδιο θέμα → ίδιο εύρημα, ώστε η ίδια έρευνα να μη βγάζει άλλα νούμερα κάθε φορά.
// Δεν χρησιμοποιείται στη λειτουργία δοκιμής (exclude/until), για να μη «μολύνει» την κανονική μνήμη.
const WEB_CACHE_DAYS = 90;
const SBW = () => ({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY });
const webKey = (question: string, topic: string) => {
  const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim();
  let h = 2166136261; const str = norm(question) + '|' + norm(topic).slice(0, 120);
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'ws_' + (h >>> 0).toString(36);
};
async function webCacheGet(k: string): Promise<{ hit: true; value: WebStat | null } | null> {
  const { url, key } = SBW(); if (!url || !key) return null;
  try {
    const since = new Date(Date.now() - WEB_CACHE_DAYS * 864e5).toISOString();
    const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=question&result_type=eq.web_stat&var=eq.${encodeURIComponent(k)}&created_at=gte.${since}&order=created_at.desc&limit=1`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
    const rows = await r.json();
    if (!rows?.[0]?.question) return null;
    const v = JSON.parse(rows[0].question);
    return { hit: true, value: v && v.found ? v : null };
  } catch { return null; }
}
async function webCachePut(k: string, data: WebStat | null) {
  const { url, key } = SBW(); if (!url || !key) return;
  await fetch(`${url}/rest/v1/hyperadar_usage`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ var: k, result_type: 'web_stat', model: 'web', question: JSON.stringify(data ?? { found: false }) }) }).catch(() => {});
}

export async function webStat(question: string, topic: string, opt?: { exclude?: string[]; until?: string | null }): Promise<WebStat | null> {
  const key = (process.env.HYPERADAR_OPENAI_KEY || process.env.OPENAI_API_KEY);
  if (!key) return null;
  const testMode = Boolean(opt?.exclude?.length || opt?.until);
  const ck = testMode ? null : webKey(question, topic);
  if (ck) { const c = await webCacheGet(ck); if (c) return c.value; }
  const out = await webStatLive(question, topic, key, opt);
  if (ck) await webCachePut(ck, out);
  // ό,τι βρίσκει μπαίνει στη βιβλιοθήκη (αυτόματα μόνο αν περάσει τους ελέγχους· αλλιώς «περιμένει έλεγχο»)
  if (!testMode && out && (out as any).found) await libraryAddWeb(question, out as any).catch(() => {});
  return out;
}

async function webStatLive(question: string, topic: string, key: string, opt?: { exclude?: string[]; until?: string | null }): Promise<WebStat | null> {
  const prompt = `Είσαι βοηθός ερευνητή αγοράς. Ψάξε στο διαδίκτυο για ΠΡΑΓΜΑΤΙΚΟ, πρόσφατο, δημοσιευμένο στατιστικό ή έρευνα (προτίμηση: Ελλάδα· αλλιώς ΕΕ ή διεθνές) που απαντά στην ερώτηση: «${question}» (θέμα: ${topic}).
Απάντησε ΜΟΝΟ με JSON:
{"found": true/false, "stat_text": "μία πρόταση στα ελληνικά με το εύρημα και το νούμερο, και πού αφορά (Ελλάδα/ΕΕ/διεθνές)", "pct": κεντρικό ποσοστό ως αριθμός ή null, "source_title": "όνομα πηγής/έρευνας", "source_url": "πλήρες https link", "year": "έτος"}
Αν δεν βρεις κάτι αξιόπιστο με συγκεκριμένη πηγή, βάλε found:false. ΜΗΝ εφεύρεις νούμερα ή πηγές.${opt?.until ? `\nΧρησιμοποίησε ΜΟΝΟ στοιχεία που είχαν δημοσιευτεί ΠΡΙΝ από: ${opt.until}.` : ''}${opt?.exclude?.length ? `\nΜΗΝ χρησιμοποιήσεις: ${opt.exclude.join(', ')}.` : ''}`;

  const call = (toolType: string) =>
    withTimeout(
      oaFetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json', [TAG_HEADER]: fx('web', process.env.HYPERADAR_WEB_MODEL || 'gpt-4o-mini') },
        body: JSON.stringify({
          model: process.env.HYPERADAR_WEB_MODEL || 'gpt-4o-mini',
          tools: [{ type: toolType }],
          input: prompt
        })
      }),
      25000
    );

  try {
    let r = await call('web_search');
    if (!r.ok) {
      const t = await r.text();
      if (r.status === 400 && t.includes('web_search')) r = await call('web_search_preview');
      else {
        webErrors.push('websearch_' + r.status + '_' + t.slice(0, 160));
        return null;
      }
    }
    if (!r.ok) {
      webErrors.push('websearch2_' + r.status + '_' + (await r.text()).slice(0, 160));
      return null;
    }
    const out = parse(extractText(await r.json()));
    if (!out) webErrors.push('websearch_parse_fail');
    // «τυφλή» δοκιμή: αν η πηγή είναι αυτή που ελέγχουμε (ή μεταγενέστερη) → πετιέται
    if (out && opt?.exclude?.length) {
      const blob = JSON.stringify(out).toLowerCase();
      if (opt.exclude.some((k) => k && blob.includes(k.toLowerCase()))) { webErrors.push('blind_drop'); return null; }
    }
    if (out && opt?.until) {
      const uy = Number((opt.until.match(/(20\d\d)/) ?? [])[1]); const y = Number((String((out as any).year ?? '').match(/(20\d\d)/) ?? [])[1]);
      if (uy && y && y > uy) { webErrors.push('after_drop'); return null; }
    }
    return out;
  } catch (e: any) {
    webErrors.push('websearch_err_' + String(e?.message ?? e));
    return null;
  }
}

// ---------- Γείωση ομάδων (segments): ποιοι είναι μέσα σε κάθε ομάδα ----------
// Ψάχνει δημοσιευμένο προφίλ (ηλικία/φύλο) για κάθε επιλογή μιας ερώτησης — Ελλάδα πρώτα, αλλιώς χώρα με παρόμοιο προφίλ.
// Κρατάμε ΜΟΝΟ το «σχήμα» (ποιοι είναι νεότεροι/μεγαλύτεροι, περισσότεροι άνδρες/γυναίκες)· τα μεγέθη μένουν της έρευνας.
export type SegProfile = { found: boolean; where: string; source_title: string; source_url: string; year: string | null;
  options: Record<string, { age?: Record<string, number> | null; age_skew?: string | null; male_share?: number | null }> };
export async function segmentProfile(question: string, options: string[], topic: string): Promise<SegProfile | null> {
  const key = (process.env.HYPERADAR_OPENAI_KEY || process.env.OPENAI_API_KEY);
  if (!key) return null;
  const prompt = `Είσαι βοηθός ερευνητή αγοράς. Ψάξε στο διαδίκτυο ΔΗΜΟΣΙΕΥΜΕΝΑ στοιχεία για το ΠΡΟΦΙΛ (ηλικία, φύλο) των ανθρώπων που ανήκουν σε κάθε μία από αυτές τις ομάδες:
Ερώτηση: «${question}» (θέμα: ${topic})
Ομάδες: ${options.map((o) => `«${o}»`).join(', ')}
Προτίμηση: στοιχεία για την ΕΛΛΑΔΑ. Αν δεν υπάρχουν, από χώρα με παρόμοιο προφίλ (Κύπρος, Ιταλία, Ισπανία, Πορτογαλία, Κροατία, Σλοβενία) — γράψε ποια.
Απάντησε ΜΟΝΟ με JSON:
{"found": true/false, "where": "Ελλάδα" ή η χώρα, "source_title": "...", "source_url": "πλήρες https link", "year": "...",
 "options": {"<ομάδα, όπως δόθηκε>": {"age": {"<25": %, "25–39": %, "40–54": %, "55+": %} ή null, "age_skew": "younger" | "older" | "average" | null, "male_share": % ανδρών ή null}}}
Βάλε ΜΟΝΟ ό,τι στηρίζεται σε πηγή· όπου δεν βρίσκεις, null. Αν δεν βρεις τίποτα αξιόπιστο, found:false. ΜΗΝ εφεύρεις νούμερα.`;
  const call = (toolType: string) => withTimeout(oaFetch('https://api.openai.com/v1/responses', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json', [TAG_HEADER]: fx('web', process.env.HYPERADAR_WEB_MODEL || 'gpt-4o-mini') },
    body: JSON.stringify({ model: process.env.HYPERADAR_WEB_MODEL || 'gpt-4o-mini', tools: [{ type: toolType }], input: prompt })
  }), 40000);
  try {
    let r = await call('web_search');
    if (!r.ok) { const t = await r.text(); if (r.status === 400 && t.includes('web_search')) r = await call('web_search_preview'); else { webErrors.push('seg_' + r.status); return null; } }
    if (!r.ok) return null;
    const text = extractText(await r.json());
    const m = text.match(/\{[\s\S]*\}/); if (!m) { webErrors.push('seg_nojson'); return null; }
    const j = JSON.parse(m[0]);
    const url = String(j.source_url ?? '');
    if (!j.found || !/^https?:\/\//.test(url)) webErrors.push('seg_notfound');
    return { found: Boolean(j.found) && /^https?:\/\//.test(url), where: String(j.where ?? '').slice(0, 40), source_title: String(j.source_title ?? '').slice(0, 200),
      source_url: url.slice(0, 500), year: j.year ? String(j.year).slice(0, 12) : null, options: j.options && typeof j.options === 'object' ? j.options : {} };
  } catch (e: any) { webErrors.push('seg_err_' + String(e?.message ?? e)); return null; }
}
