import { oaFetch } from './meter';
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

export async function webStat(question: string, topic: string): Promise<WebStat | null> {
  const key = (process.env.HYPERADAR_OPENAI_KEY || process.env.OPENAI_API_KEY);
  if (!key) return null;
  const prompt = `Είσαι βοηθός ερευνητή αγοράς. Ψάξε στο διαδίκτυο για ΠΡΑΓΜΑΤΙΚΟ, πρόσφατο, δημοσιευμένο στατιστικό ή έρευνα (προτίμηση: Ελλάδα· αλλιώς ΕΕ ή διεθνές) που απαντά στην ερώτηση: «${question}» (θέμα: ${topic}).
Απάντησε ΜΟΝΟ με JSON:
{"found": true/false, "stat_text": "μία πρόταση στα ελληνικά με το εύρημα και το νούμερο, και πού αφορά (Ελλάδα/ΕΕ/διεθνές)", "pct": κεντρικό ποσοστό ως αριθμός ή null, "source_title": "όνομα πηγής/έρευνας", "source_url": "πλήρες https link", "year": "έτος"}
Αν δεν βρεις κάτι αξιόπιστο με συγκεκριμένη πηγή, βάλε found:false. ΜΗΝ εφεύρεις νούμερα ή πηγές.`;

  const call = (toolType: string) =>
    withTimeout(
      oaFetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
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
    return out;
  } catch (e: any) {
    webErrors.push('websearch_err_' + String(e?.message ?? e));
    return null;
  }
}
