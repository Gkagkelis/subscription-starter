// Hyperadar — γείωση ομάδων (segments): ΠΟΙΟΙ είναι μέσα σε κάθε επιλογή μιας ερώτησης (ηλικία/φύλο).
// Σκάλα: Ελλάδα → όμοιες χώρες → ΕΕ → μεγάλες αγορές (μόνο «σχήμα») → κοντινή κατηγορία.
// Ψάχνει όλες μαζί ΚΑΙ κάθε επιλογή χωριστά (παράλληλα), 2η προσπάθεια όπου λείπει, και κρατά μνήμη στη βάση
// ώστε η ίδια ερώτηση να δίνει πάντα το ίδιο αποτέλεσμα (και να μην ξαναπληρώνεται).
// Κρατάμε ΜΟΝΟ το σχήμα· τα μεγέθη (ποσοστά της ερώτησης) μένουν της έρευνας.
import { oaFetch } from './meter';
import { llmJson } from './brain';
import { webErrors } from './web';
import { hashStr, NONUSER_RE } from './microcore';

export type Level = 'gr' | 'similar' | 'eu' | 'intl' | 'proxy' | 'model';
export type OptProf = { age: number[] | null; skew: 'younger' | 'older' | 'average' | null; male: number | null; level: Level; where: string;
  src?: { title: string; url: string; year: string | null } | null };
export type Grounding = { options: Record<string, OptProf>; cached: boolean; calls: number; trace: string[] };

const RANK: Record<Level, number> = { gr: 6, similar: 5, eu: 4, intl: 3, proxy: 2, model: 1 };
const GENERIC_OPT = /^(άλλ|αλλ|κανέν|κανεν|κανένα|δεν\s|δε\s|δ\/γ|ούτε|ουτε|τίποτα|τιποτα|other|none)/i;
const CACHE_DAYS = 180;
const SB = () => ({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY });

const LADDER = `ΣΚΑΛΑ ΠΗΓΩΝ (με αυτή τη σειρά — σταμάτα στο πρώτο σκαλί που έχει στοιχεία):
1) ΕΛΛΑΔΑ (level "gr")
2) χώρα με παρόμοιο προφίλ: Κύπρος, Ιταλία, Ισπανία, Πορτογαλία, Κροατία, Σλοβενία (level "similar")
3) ευρωπαϊκά στοιχεία — ΕΕ ή άλλη ευρωπαϊκή χώρα (level "eu")
4) άλλη μεγάλη αγορά, π.χ. ΗΠΑ, Ηνωμένο Βασίλειο, Ιαπωνία (level "intl") — εδώ μας νοιάζει ΜΟΝΟ η κατεύθυνση (νεότεροι/μεγαλύτεροι, περισσότεροι άνδρες/γυναίκες)
5) αν για τη συγκεκριμένη επιλογή δεν υπάρχει τίποτα πουθενά, το προφίλ της ΠΙΟ ΚΟΝΤΙΝΗΣ κατηγορίας ή ανάλογου (π.χ. για νέο ενεργειακό ποτό → όσοι πίνουν ενεργειακά ποτά· για μικρή μάρκα → αγοραστές αντίστοιχης κατηγορίας/τιμής) (level "proxy", και γράψε στο "proxy_of" τι χρησιμοποίησες)
Πηγές: έρευνες αγοράς, στατιστικές υπηρεσίες, εκθέσεις εταιρειών/ενώσεων, δημοσιεύματα με νούμερα. Βάλε ΜΟΝΟ ό,τι στηρίζεται σε πηγή που βρήκες· ΜΗΝ εφεύρεις νούμερα.`;

const FORMAT = `"age": {"<25": %, "25–39": %, "40–54": %, "55+": %} (κατανομή των ανθρώπων της ομάδας στις ηλικίες) ή null,
"age_skew": "younger" | "older" | "average" | null (αν δεν υπάρχει κατανομή αλλά η πηγή λέει κατεύθυνση),
"male_share": % ανδρών στην ομάδα ή null,
"level": "gr" | "similar" | "eu" | "intl" | "proxy", "where": "χώρα/περιοχή", "proxy_of": "..." ή null,
"source_title": "...", "source_url": "πλήρες https link", "year": "..."`;

function extractText(j: any): string {
  if (typeof j?.output_text === 'string' && j.output_text) return j.output_text;
  let s = '';
  for (const item of j?.output ?? []) for (const c of item?.content ?? []) if (typeof c?.text === 'string') s += c.text + '\n';
  return s;
}

async function webJson(prompt: string, model: string, ms: number): Promise<any | null> {
  const key = process.env.HYPERADAR_OPENAI_KEY || process.env.OPENAI_API_KEY;
  if (!key) return null;
  const call = (tool: string) => Promise.race([
    oaFetch('https://api.openai.com/v1/responses', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, tools: [{ type: tool }], input: prompt }) }),
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))
  ]) as Promise<Response>;
  try {
    let r = await call('web_search');
    if (!r.ok) { const t = await r.text(); if (r.status === 400 && t.includes('web_search')) r = await call('web_search_preview'); else { webErrors.push('seg_' + r.status); return null; } }
    if (!r.ok) { webErrors.push('seg2_' + r.status); return null; }
    const text = extractText(await r.json());
    const m = text.match(/\{[\s\S]*\}/); if (!m) { webErrors.push('seg_nojson'); return null; }
    return JSON.parse(m[0]);
  } catch (e: any) { webErrors.push('seg_err_' + String(e?.message ?? e).slice(0, 40)); return null; }
}

// ηλικία: δέχεται κλειδιά "<25", "25-39", "25–39", "18-24" κ.λπ. → [<25, 25–39, 40–54, 55+] (άθροισμα 100)
function ageVec(a: any): number[] | null {
  if (!a || typeof a !== 'object') return null;
  const v = [0, 0, 0, 0]; let any = false;
  for (const [k, val] of Object.entries(a)) {
    const x = Number(val); if (!Number.isFinite(x) || x < 0) continue;
    const nums = String(k).match(/\d+/g)?.map(Number) ?? [];
    if (!nums.length) continue;
    const lo = /^\s*</.test(k) ? 0 : nums[0];
    const g = lo < 25 ? 0 : lo < 40 ? 1 : lo < 55 ? 2 : 3;
    v[g] += x; any = true;
  }
  const s = v.reduce((p, q) => p + q, 0);
  if (!any || s <= 0) return null;
  // χρειάζονται τουλάχιστον 2 ομάδες με τιμή για να έχει «σχήμα»
  if (v.filter((x) => x > 0).length < 2) return null;
  return v.map((x) => (x / s) * 100);
}

function toProf(x: any, fallbackLevel: Level, needUrl = true): OptProf | null {
  if (!x || typeof x !== 'object') return null;
  const url = String(x.source_url ?? '');
  if (needUrl && !/^https?:\/\//.test(url)) return null;
  const age = ageVec(x.age);
  const skew = ['younger', 'older', 'average'].includes(x.age_skew) ? x.age_skew : null;
  const m = Number(x.male_share); const male = Number.isFinite(m) && m > 0 && m < 100 ? m : null;
  if (!age && !skew && male == null) return null;
  let level: Level = (['gr', 'similar', 'eu', 'intl', 'proxy'] as Level[]).includes(x.level) ? x.level : fallbackLevel;
  // έλεγχος: το σκαλί να ταιριάζει με τη χώρα που δηλώνει
  const w = String(x.where ?? '').toLowerCase();
  if (level === 'gr' && !/ελλ|greece|greek/.test(w)) level = 'eu';
  if (level === 'similar' && !/κύπρ|κυπρ|ιταλ|ισπαν|πορτογ|κροατ|σλοβεν|cyprus|ital|spain|portug|croat|sloven/.test(w)) level = 'eu';
  if (level === 'eu' && /ηπα|αμερικ|usa|united states|ιαπων|japan|κίνα|china|αυστραλ|καναδ|canada/.test(w)) level = 'intl';
  return { age, skew, male, level, where: String(x.where ?? '').slice(0, 40) + (x.proxy_of ? ` · κοντινό: ${String(x.proxy_of).slice(0, 60)}` : ''),
    src: url ? { title: String(x.source_title ?? '').slice(0, 200), url: url.slice(0, 500), year: x.year ? String(x.year).slice(0, 12) : null } : null };
}

const better = (a: OptProf | undefined | null, b: OptProf | null) => (!b ? a ?? null : !a ? b : RANK[b.level] > RANK[a.level] ? b : a);

function findOpt(obj: any, o: string): any {
  if (!obj || typeof obj !== 'object') return null;
  if (obj[o]) return obj[o];
  const lo = o.toLowerCase().trim();
  const hit = Object.entries(obj).find(([k]) => k.toLowerCase().trim() === lo || k.toLowerCase().includes(lo) || lo.includes(k.toLowerCase().trim()));
  return hit ? hit[1] : null;
}

// ---------- μνήμη ----------
async function cacheGet(key: string): Promise<Record<string, OptProf> | null> {
  const { url, key: k } = SB(); if (!url || !k) return null;
  try {
    const since = new Date(Date.now() - CACHE_DAYS * 864e5).toISOString();
    const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=question&result_type=eq.segment_profile&var=eq.${encodeURIComponent(key)}&created_at=gte.${since}&order=created_at.desc&limit=1`,
      { headers: { apikey: k, Authorization: `Bearer ${k}` }, cache: 'no-store' });
    const rows = await r.json();
    return rows?.[0]?.question ? JSON.parse(rows[0].question) : null;
  } catch { return null; }
}
async function cachePut(key: string, data: Record<string, OptProf>) {
  const { url, key: k } = SB(); if (!url || !k) return;
  await fetch(`${url}/rest/v1/hyperadar_usage`, { method: 'POST', headers: { apikey: k, Authorization: `Bearer ${k}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ var: key, result_type: 'segment_profile', model: 'web', question: JSON.stringify(data) }) }).catch(() => {});
}

// ---------- κύρια ----------
export async function groundSegments(question: string, options: string[], topic: string, fresh = false): Promise<Grounding> {
  const t0 = Date.now();
  const normQ = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const key = 'seg2:' + hashStr(normQ(question) + '|' + options.map(normQ).join('|')).toString(36);
  const hit = fresh ? null : await cacheGet(key);
  if (hit && Object.keys(hit).length) return { options: hit, cached: true, calls: 0, trace: ['cache'] };

  const eligible = options.filter((o) => !GENERIC_OPT.test(o.trim()) && !NONUSER_RE.test(o));
  const out: Record<string, OptProf | null> = {};
  let calls = 0;
  const trace: string[] = [];
  const why = (x: any) => (!x ? 'null' : !/^https?:\/\//.test(String(x.source_url ?? '')) ? 'nourl' : 'noprof');
  const M1 = process.env.HYPERADAR_SEG_MODEL || 'gpt-4.1';
  const M2 = process.env.HYPERADAR_SEG_MODEL2 || 'gpt-4.1-mini';

  const allPrompt = `Είσαι ερευνητής αγοράς. Ψάξε στο διαδίκτυο ΔΗΜΟΣΙΕΥΜΕΝΑ στοιχεία για το ΠΡΟΦΙΛ (ηλικία, φύλο) των ανθρώπων σε κάθε μία από αυτές τις ομάδες.
Ερώτηση έρευνας: «${question}» (θέμα: ${topic})
Ομάδες: ${eligible.map((o) => `«${o}»`).join(', ')}
${LADDER}
Κάθε ομάδα μπορεί να έχει διαφορετικό σκαλί/πηγή.
Απάντησε ΜΟΝΟ με JSON: {"options": {"<ομάδα ακριβώς όπως δόθηκε>": {${FORMAT}} ή null}}`;
  const onePrompt = (o: string) => `Είσαι ερευνητής αγοράς. Ψάξε στο διαδίκτυο ΔΗΜΟΣΙΕΥΜΕΝΑ στοιχεία για το ΠΡΟΦΙΛ (ηλικία, φύλο) των ανθρώπων που ανήκουν στην ομάδα «${o}»
(από την ερώτηση έρευνας «${question}», θέμα: ${topic} — π.χ. οδηγοί/αγοραστές/χρήστες αυτής της επιλογής).
${LADDER}
Απάντησε ΜΟΝΟ με JSON: {${FORMAT}}`;

  // Δίχτυ ασφαλείας (τρέχει παράλληλα, φθηνό, χωρίς ίντερνετ): γενικά γνωστή κατεύθυνση της κατηγορίας — μόνο όπου το ίντερνετ δεν δώσει τίποτα
  const KNOW = `Είσαι ερευνητής αγοράς. Για κάθε ομάδα δώσε τη ΓΕΝΙΚΑ ΓΝΩΣΤΗ κατεύθυνση του προφίλ της (ή της πιο κοντινής κατηγορίας) σε ευρωπαϊκές αγορές: ηλικία (younger/older/average) και % ανδρών. Μέτρια, συντηρητικά νούμερα· αν δεν υπάρχει λόγος για διαφορά, "average" και 50.
Απάντησε ΜΟΝΟ με JSON: {"options": {"<ομάδα>": {"age_skew": "...", "male_share": αριθμός}}}`;
  const knowP = llmJson(KNOW, JSON.stringify({ question, topic, groups: eligible }), 600, 25000, 0, process.env.HYPERADAR_ESTIMATE_MODEL || 'gpt-4.1-mini').catch(() => null);

  // Γύρος 1: όλες μαζί (καλό μοντέλο) + κάθε επιλογή χωριστά (παράλληλα)
  const per = eligible.slice(0, 6);
  calls += 2 + per.length;
  const [all, ...ones] = await Promise.all([
    webJson(allPrompt, M1, 40000),
    ...per.map((o) => webJson(onePrompt(o), M2, 36000))
  ]);
  for (const o of eligible) { const x = findOpt(all?.options ?? all, o); const p = toProf(x, 'eu'); trace.push(`all:${o}:${p ? p.level : why(x)}`); out[o] = better(out[o], p); }
  if (!all) trace.push('all:FAILED'); else trace.push('allkeys:' + Object.keys(all).slice(0, 6).join(',') + '|' + Object.keys(all?.options ?? {}).slice(0, 6).join(','));
  per.forEach((o, i) => { const p = toProf(ones[i], 'eu'); trace.push(`one:${o}:${p ? p.level : why(ones[i])}`); out[o] = better(out[o], p); });

  // Γύρος 2: όσες λείπουν — δεύτερη προσπάθεια με το καλό μοντέλο (μόνο αν προλαβαίνουμε το όριο χρόνου)
  const missing = eligible.filter((o) => !out[o]);
  if (missing.length && Date.now() - t0 < 16000) {
    calls += Math.min(4, missing.length);
    const left = Math.max(8000, 50000 - (Date.now() - t0));
    const again = await Promise.all(missing.slice(0, 4).map((o) => webJson(onePrompt(o), M1, left)));
    missing.slice(0, 4).forEach((o, i) => { const p = toProf(again[i], 'proxy'); trace.push(`again:${o}:${p ? p.level : why(again[i])}`); out[o] = better(out[o], p); });
  }

  // Τελευταίο δίχτυ
  const still = eligible.filter((o) => !out[o]);
  if (still.length) {
    const j = await knowP;
    for (const o of still) {
      const x = findOpt(j?.options, o);
      const p = toProf(x ? { ...x, level: 'proxy' } : null, 'proxy', false);
      if (p) out[o] = { ...p, level: 'model', where: 'γενική γνώση κατηγορίας', src: null };
    }
  }

  const res: Record<string, OptProf> = {};
  for (const [o, p] of Object.entries(out)) if (p) res[o] = p;
  // μνήμη: μόνο αν βρέθηκε κάτι από το ίντερνετ (αν έπεσε όλο το ψάξιμο, να ξαναδοκιμάσει την επόμενη φορά)
  if (Object.values(res).some((p) => p.level !== 'model')) await cachePut(key, res);
  trace.push(`t=${Date.now() - t0}ms`);
  return { options: res, cached: false, calls, trace };
}
