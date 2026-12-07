// Hyperadar — ΣΚΑΛΑ ΑΝΑΖΗΤΗΣΗΣ για τις ερωτήσεις που ΔΕΝ καλύπτει η βιβλιοθήκη.
// Για κάθε ακάλυπτη ερώτηση (έως ένα όριο ανά έρευνα):
//   0) ΜΝΗΜΗ: αν έχει ψαχτεί ξανά (ίδια ερώτηση), παίρνει το αποθηκευμένο — χωρίς νέα αναζήτηση, ίδιο νούμερο κάθε φορά.
//   1) αναζήτηση στο ίντερνετ με σκάλα: Ελλάδα → όμοιες χώρες (CY, IT, ES, PT, HR, SI) → Ευρώπη → κόσμος (έως 2 προσπάθειες)
//   2) ΠΡΟΣΑΡΜΟΓΗ ΣΤΗΝ ΕΛΛΑΔΑ:
//      · Ελλάδα → όπως είναι
//      · όμοια χώρα / ΕΕ → «γέφυρα»: επίσημο νούμερο της Eurostat που μετριέται ΚΑΙ στις δύο χώρες για συγγενική συμπεριφορά
//        (η διαφορά Ελλάδας–χώρας μεταφέρεται στο εύρημα). Χωρίς γέφυρα → μόνο ΕΥΡΟΣ, όχι νούμερο.
//      · ΗΠΑ / μακρινές αγορές → ΜΟΝΟ κατεύθυνση, ποτέ νούμερο
//   3) ΑΠΟΘΗΚΕΥΣΗ στη βιβλιοθήκη (μνήμη). Έμπιστη πηγή + έλεγχοι κώδικα → ξαναχρησιμοποιείται· αλλιώς «περιμένει έλεγχο».
// Τα ευρήματα αυτά ΚΑΘΟΔΗΓΟΥΝ την εκτίμηση· δεν μπαίνουν ποτέ αυτούσια (κούμπωμα γίνεται μόνο σε ελληνικές μετρήσεις της βιβλιοθήκης).
// Στη «τυφλή» δοκιμή (exclude / as_of) ΔΕΝ διαβάζει ούτε γράφει μνήμη.
import { oaFetch } from './meter';
import { llmJson } from './brain';
import { loadOfficial, type OfficialSeries } from './official';
import { libraryGetNote, libraryPutNote, TRUST_SRC, type Finding } from './library';
import { fx, parseFx, TAG_HEADER } from './models';

export type LadderQ = { id: string; text: string; options?: string[]; type: string };
// strong = ελληνικό δημοσιευμένο νούμερο (ποσοστό ατόμων) με αυτούσιο απόσπασμα → «τεκμηριωμένο»· όλα τα άλλα → «έμμεσο»
export type LadderOut = { lines: string[]; internal: { id?: string; q: string; level: string; country: string; url: string; how: string; strong?: boolean }[]; trace: string[] };

const LGT = (p: number) => { const q = Math.min(0.995, Math.max(0.005, p)); return Math.log(q / (1 - q)); };
const SIG = (z: number) => 1 / (1 + Math.exp(-z));
const r1 = (v: number) => Math.round(v * 10) / 10;
const ACC: Record<string, string> = { 'ά': 'α', 'έ': 'ε', 'ή': 'η', 'ί': 'ι', 'ό': 'ο', 'ύ': 'υ', 'ώ': 'ω', 'ϊ': 'ι', 'ϋ': 'υ', 'ΐ': 'ι', 'ΰ': 'υ', 'ς': 'σ' };
const norm = (t: string) => t.toLowerCase().replace(/[άέήίόύώϊϋΐΰς]/g, (c) => ACC[c] ?? c);
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
const keyOf = (q: LadderQ) => 'ld3:' + hash(norm(q.text).replace(/\s+/g, ' ').trim() + '|' + (q.options ?? []).map((o) => norm(o).trim()).join('|'));

// χώρες: κωδικός → σκαλί
const SIMILAR: Record<string, RegExp> = { CY: /κυπρ|cyprus/, IT: /ιταλ|ital/, ES: /ισπαν|spain|spanish/, PT: /πορτογ|portug/, HR: /κροατ|croat/, SI: /σλοβεν|sloven/ };
const EU_RE = /ευρωπ|ε\.ε\.|\bεε\b|europe|eu27|eu-27|γερμαν|german|γαλλ|franc|ολλανδ|dutch|netherl|βελγ|belg|αυστρ(ι|ί)|austria|πολων|polan|τσεχ|czech|σουηδ|swed|δαν(ι|ί)|denmark|φινλ|finl|ιρλανδ|irel|ουγγ|hungar|ρουμαν|roman|βουλγαρ|bulgar|σλοβακ|slovak|λετον|latv|λιθουαν|lithuan|εσθον|eston|λουξεμβ|luxem|μαλτ|malta/;
const GR_RE = /ελλαδ|ελλην|greece|greek/;
function levelOf(level: string, country: string, code: string): { level: 'gr' | 'similar' | 'eu' | 'intl'; cc: string } {
  const w = norm(country + ' ' + code);
  if (GR_RE.test(w) || code === 'GR' || code === 'EL') return { level: 'gr', cc: 'EL' };
  for (const cc of Object.keys(SIMILAR)) if (SIMILAR[cc].test(w) || code === cc) return { level: 'similar', cc };
  if (EU_RE.test(w) || code === 'EU') return { level: 'eu', cc: /ευρωπ|ε\.ε\.|\bεε\b|europe|eu27|eu-27/.test(w) || code === 'EU' ? 'EU' : code || 'XX' };
  return { level: 'intl', cc: code || 'XX' };
}

function extractText(j: any): string {
  if (typeof j?.output_text === 'string' && j.output_text) return j.output_text;
  let s = '';
  for (const item of j?.output ?? []) for (const c of item?.content ?? []) if (typeof c?.text === 'string') s += c.text + '\n';
  return s;
}
async function webJson(prompt: string, model: string, ms: number): Promise<any | null> {
  const key = process.env.HYPERADAR_OPENAI_KEY || process.env.OPENAI_API_KEY;
  if (!key || ms < 3000) return null;
  const call = (tool: string) => Promise.race([
    oaFetch('https://api.openai.com/v1/responses', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(parseFx(model) ? { [TAG_HEADER]: model } : {}) },
      body: JSON.stringify({ model: parseFx(model)?.legacy ?? model, tools: [{ type: tool }], input: prompt }) }),
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))
  ]) as Promise<Response>;
  try {
    let r = await call('web_search');
    if (!r.ok) { const t = await r.text(); if (r.status === 400 && t.includes('web_search')) r = await call('web_search_preview'); else return null; }
    if (!r.ok) return null;
    const m = extractText(await r.json()).match(/\{[\s\S]*\}/);
    return m ? JSON.parse(m[0]) : null;
  } catch { return null; }
}

function prompt(q: LadderQ, brief: string, wide: boolean, opt: { exclude: string[]; until: string | null }) {
  return `Είσαι ερευνητής αγοράς. Ψάξε στο διαδίκτυο ΠΡΑΓΜΑΤΙΚΟ δημοσιευμένο στοιχείο (έρευνα ή στατιστική, με νούμερο) που απαντά στην ερώτηση έρευνας:
«${q.text}»${q.options?.length ? ` (επιλογές: ${q.options.slice(0, 10).join(' / ')})` : ''} — θέμα: ${brief.slice(0, 200)}
ΣΚΑΛΑ — σταμάτα στο ΠΡΩΤΟ σκαλί όπου βρίσκεις κάτι αξιόπιστο:
1) ΕΛΛΑΔΑ (level "gr")
2) Κύπρος, Ιταλία, Ισπανία, Πορτογαλία, Κροατία, Σλοβενία (level "similar")
3) Ευρωπαϊκή Ένωση ή άλλη ευρωπαϊκή χώρα (level "eu")
4) ΗΠΑ, Ηνωμένο Βασίλειο ή άλλη μεγάλη αγορά (level "intl") — εδώ μας νοιάζει ΜΟΝΟ η κατεύθυνση
${wide ? 'Αν για την ίδια ακριβώς συμπεριφορά δεν υπάρχει τίποτα, δέξου την ΠΙΟ ΚΟΝΤΙΝΗ συγγενική συμπεριφορά/κατηγορία και γράψ\' το στο "behaviour".\n' : ''}Απάντησε ΜΟΝΟ με JSON:
{"found": true/false, "level": "gr"|"similar"|"eu"|"intl", "country": "χώρα στα ελληνικά", "country_code": "GR|CY|IT|ES|PT|HR|SI|EU|DE|FR|US|UK|…", "year": "ΕΕΕΕ",
 "option": "ποια επιλογή της ερώτησης αφορά το νούμερο, αυτούσια, ή null", "value": ποσοστό (0-100) ή null,
 "stat_text": "μία πρόταση στα ελληνικά: το εύρημα, η χώρα, το νούμερο",
 "quote": "η ΑΥΤΟΥΣΙΑ φράση της πηγής (στη γλώσσα της, αντιγραφή λέξη προς λέξη) που περιέχει το νούμερο και την απάντηση στην οποία αντιστοιχεί",
 "direction": "με απλά λόγια η κατεύθυνση (π.χ. 'μειοψηφία, κυρίως νέοι', 'πλειοψηφία')",
 "behaviour": "τι ακριβώς μετρά, 3-8 λέξεις", "measure": "people" (ποσοστό ΑΤΟΜΩΝ/νοικοκυριών/πελατών που κάνουν/έχουν/λένε κάτι) | "market_share" (μερίδιο αγοράς σε πελάτες/μετρητές/πωλήσεις μιας εταιρίας) | "money" (μερίδιο σε χρήματα/ασφάλιστρα/τζίρο, όχι άτομα) | "other",
 "source_title": "...", "source_url": "πλήρες https link"}
ΣΗΜΑΝΤΙΚΟ: το "value" να μετρά ΤΟ ΙΔΙΟ με την ερώτηση. Αν η ερώτηση ρωτά «ποια εταιρία έχετε», ένα μερίδιο αγοράς σε πελάτες/μετρητές είναι κατάλληλο. Αν ρωτά «τι κάνετε/έχετε» (άτομα), ένα μερίδιο σε χρήματα/ασφάλιστρα/τζίρο ΔΕΝ είναι το ίδιο — βάλε measure "money".
ΜΗΝ εφεύρεις νούμερα ή πηγές· αν δεν βρεις κάτι με συγκεκριμένη πηγή, found:false.${opt.until ? `\nΜΟΝΟ στοιχεία δημοσιευμένα ΠΡΙΝ από: ${opt.until}.` : ''}${opt.exclude.length ? `\nΜΗΝ χρησιμοποιήσεις: ${opt.exclude.join(', ')}.` : ''}`;
}

type Raw = { level: 'gr' | 'similar' | 'eu' | 'intl'; cc: string; country: string; year: number; option: string | null; value: number | null; text: string; direction: string; behaviour: string; title: string; url: string; measure: string; quote: string };
function validate(x: any, opt: { exclude: string[]; until: string | null }): Raw | null {
  if (!x || !x.found) return null;
  const url = String(x.source_url ?? '');
  if (!/^https?:\/\//.test(url)) return null;
  const text = String(x.stat_text ?? '').slice(0, 400);
  const year = Number((String(x.year ?? '').match(/(20\d\d)/) ?? [])[1]) || 0;
  if (!year || year < new Date().getFullYear() - 3) return null; // όχι παλαιότερα των 3 ετών (αγορές και συνήθειες αλλάζουν)
  const blob = norm(JSON.stringify(x));
  if (opt.exclude.some((k) => k && blob.indexOf(norm(k)) >= 0)) return null;
  const uy = Number(((opt.until ?? '').match(/(20\d\d)/) ?? [])[1]);
  if (uy && year > uy) return null;
  let value: number | null = Number(x.value);
  if (!Number.isFinite(value) || value <= 0 || value >= 100) value = null;
  // το νούμερο ΠΡΕΠΕΙ να υπάρχει στην ΑΥΤΟΥΣΙΑ φράση της πηγής (όχι εφευρεμένο / όχι παρερμηνεία)
  const quote = String(x.quote ?? '').slice(0, 400);
  const inQ = (v: number) => quote.indexOf(String(v)) >= 0 || quote.indexOf(String(v).replace('.', ',')) >= 0;
  if (value != null && (!quote || !inQ(value))) value = null;
  const lv = levelOf(String(x.level ?? ''), String(x.country ?? ''), String(x.country_code ?? '').toUpperCase());
  return { ...lv, country: String(x.country ?? lv.cc).slice(0, 40), year, option: x.option ? String(x.option).slice(0, 120) : null, value, text,
    direction: String(x.direction ?? '').slice(0, 160), behaviour: String(x.behaviour ?? '').slice(0, 120), title: String(x.source_title ?? '').slice(0, 160), url: url.slice(0, 400),
    measure: ['people', 'market_share', 'money', 'other'].indexOf(String(x.measure)) >= 0 ? String(x.measure) : 'other', quote };
}

// ---------- γέφυρα ----------
const BRIDGE_SYSTEM = `Σου δίνεται μια συμπεριφορά καταναλωτών και μια λίστα επίσημων δεικτών (Eurostat). Διάλεξε τον ΕΝΑ δείκτη που μετρά την πιο ΣΥΓΓΕΝΙΚΗ συμπεριφορά — ώστε η διαφορά Ελλάδας–άλλης χώρας σε αυτόν να δείχνει λογικά και τη διαφορά στη ζητούμενη συμπεριφορά (π.χ. lockers για δέματα ↔ online αγορές· χρήση εφαρμογών AI ↔ χρήση γενετικής AI ή καθημερινή χρήση ίντερνετ). Αν κανένας δεν είναι συγγενικός, null.
ΜΟΝΟ JSON: {"id": "..." ή null}`;
async function bridgeFor(behaviour: string, cc: string): Promise<{ s: OfficialSeries; g: number; c: number } | null> {
  const off = await loadOfficial().catch(() => null);
  const list = (off?.series ?? []).filter((s) => s.unit === 'pct' && s.total != null && (cc === 'EU' ? s.eu != null : s.nb && s.nb[cc] != null));
  if (!list.length || !behaviour) return null;
  const j = await llmJson(BRIDGE_SYSTEM, JSON.stringify({ behaviour, indicators: list.slice(0, 220).map((s) => ({ id: s.id, label: `${s.topic}: ${s.label}`.slice(0, 160) })) }), 120, 12000, 0, fx('ladder', 'gpt-4.1-mini')).catch(() => null);
  const s = list.find((x) => x.id === String(j?.id ?? ''));
  if (!s) return null;
  const c = cc === 'EU' ? (s.eu as number) : (s.nb as Record<string, number>)[cc];
  if (!(s.total > 0 && s.total < 100 && c > 0 && c < 100)) return null;
  return { s, g: s.total, c };
}

async function adapt(raw: Raw, q: LadderQ): Promise<{ ln: string; how: string; val: number | null }> {
  const what = raw.option ? `«${raw.option}»` : raw.behaviour || 'το εύρημα';
  const MEAS: Record<string, string> = { people: 'ποσοστό ΑΤΟΜΩΝ', market_share: 'ΜΕΡΙΔΙΟ ΑΓΟΡΑΣ εταιριών (πελάτες/μετρητές/πωλήσεις)', money: 'μερίδιο σε ΧΡΗΜΑΤΑ (τζίρος/ασφάλιστρα) — ΟΧΙ ποσοστό ατόμων', other: 'άλλο μέτρο — ΟΧΙ απαραίτητα ποσοστό ατόμων' };
  const ms = ` · μετρά: ${MEAS[raw.measure] ?? MEAS.other}`;
  const qt = raw.quote ? ` (αυτούσια από την πηγή: «${raw.quote.slice(0, 260)}»)` : '';
  if (raw.level === 'gr') return { ln: `[ΔΗΜΟΣΙΕΥΜΕΝΟ ΣΤΟΙΧΕΙΟ ΕΛΛΑΔΑΣ από αναζήτηση ${raw.year}${ms}${raw.value == null ? ' · χωρίς επιβεβαιωμένο νούμερο — μόνο κατεύθυνση' : ''}] ${raw.text}${qt}`, how: 'Ελλάδα', val: raw.measure === 'money' ? null : raw.value };
  if (raw.level === 'intl' || raw.value == null || raw.measure === 'money')
    return { ln: `[ΕΝΔΕΙΞΗ ΑΠΟ ΤΟ ΕΞΩΤΕΡΙΚΟ (${raw.country} ${raw.year}) — ΜΟΝΟ ΚΑΤΕΥΘΥΝΣΗ, ΟΧΙ νούμερο για την Ελλάδα] για την ερώτηση «${q.text.slice(0, 140)}»: ${raw.direction || raw.behaviour}`, how: 'μόνο κατεύθυνση', val: null };
  const br = await bridgeFor(raw.behaviour || q.text, raw.cc);
  if (br) {
    const shift = Math.max(-1, Math.min(1, LGT(br.g / 100) - LGT(br.c / 100)));
    const v = r1(SIG(LGT(raw.value / 100) + shift) * 100);
    return { ln: `[ΕΚΤΙΜΗΣΗ ΓΙΑ ΤΗΝ ΕΛΛΑΔΑ από στοιχεία ${raw.country} ${raw.year}, προσαρμοσμένη με επίσημη σύγκριση (${br.s.label.slice(0, 80)}: Ελλάδα ${r1(br.g)}% / ${raw.country} ${r1(br.c)}%)] για την ερώτηση «${q.text.slice(0, 140)}»: ${what} ≈ ${v}% (στη χώρα της πηγής ${raw.value}%)`,
      how: `γέφυρα ${br.s.id}`, val: v };
  }
  const lo = r1(Math.max(0, raw.value - Math.max(5, raw.value * 0.25))), hi = r1(Math.min(100, raw.value + Math.max(5, raw.value * 0.25)));
  return { ln: `[ΕΝΔΕΙΞΗ ΑΠΟ ${raw.country} ${raw.year} — η Ελλάδα δεν μετρήθηκε, χωρίς επίσημη σύγκριση: ΜΟΝΟ ΕΥΡΟΣ] για την ερώτηση «${q.text.slice(0, 140)}»: ${what} στη χώρα της πηγής ${raw.value}% → πιθανό εύρος για την Ελλάδα ${lo}–${hi}%`,
    how: 'εύρος (χωρίς γέφυρα)', val: null };
}

// ---------- κύρια ----------
// newSearches (HYPERADAR 2027, D-015): προαιρετικό όριο ΝΕΩΝ διαδικτυακών αναζητήσεων ανά έρευνα. Η μνήμη δεν μετράει.
// Χωρίς αυτό → συμπεριφορά ακριβώς όπως πριν. Όταν εξαντληθεί: η ερώτηση μένει χωρίς νέο στοιχείο (καμία κοπή ερωτήσεων).
export async function ladderFor(input: { brief: string; questions: LadderQ[]; covered: string[]; exclude?: string[]; as_of?: string | null; max: number; budgetMs: number; newSearches?: number }): Promise<LadderOut> {
  const t0 = Date.now();
  const out: LadderOut = { lines: [], internal: [], trace: [] };
  const exclude = input.exclude ?? [];
  const until = input.as_of ?? null;
  const testMode = Boolean(exclude.length || until);
  const todo = input.questions.filter((q) => ['single', 'multi', 'binary', 'likert'].indexOf(q.type) >= 0 && input.covered.indexOf(q.id) < 0).slice(0, input.max);
  out.trace.push(`καλύπτονται ${input.covered.length} · ψάχνονται ${todo.length}`);
  const left = () => input.budgetMs - (Date.now() - t0);
  let spent = 0;
  const canSearch = () => typeof input.newSearches !== 'number' || spent < input.newSearches;
  await Promise.all(todo.map(async (q) => {
    const key = keyOf(q);
    // 0) μνήμη
    if (!testMode) {
      const m = await libraryGetNote(key).catch(() => null);
      // απορριφθέν από τον admin ή «δεν βρέθηκε» → καμία χρήση, νέα αναζήτηση μετά από 30 μέρες
      const dead = m && (m.level === 'none' || m.status === 'rejected');
      const fresh = m && (!dead || Date.now() - new Date(m.at ?? 0).getTime() < 30 * 864e5);
      if (m && fresh) {
        if (m.ln && !dead) { out.lines.push(m.ln); out.internal.push({ id: q.id, q: q.text, level: String(m.level), country: m.country ?? '', url: m.url ?? '', how: 'μνήμη', strong: String(m.level) === 'gr' && /^\[ΔΗΜΟΣΙΕΥΜΕΝΟ ΣΤΟΙΧΕΙΟ ΕΛΛΑΔΑΣ/.test(String(m.ln)) && !/χωρίς επιβεβαιωμένο νούμερο|μετρά: (μερίδιο σε ΧΡΗΜΑΤΑ|άλλο μέτρο)/.test(String(m.ln)) }); }
        out.trace.push(`${q.id}:μνήμη:${m.level}`);
        return;
      }
    }
    // 1) αναζήτηση (έως 2 προσπάθειες) — μέσα στο όριο νέων αναζητήσεων, αν υπάρχει
    if (!canSearch()) { out.trace.push(`${q.id}:όριο αναζητήσεων`); return; }
    spent++;
    let raw = validate(await webJson(prompt(q, input.brief, false, { exclude, until }), fx('ladder', process.env.HYPERADAR_LADDER_MODEL || 'gpt-4.1-mini'), Math.min(24000, left())), { exclude, until });
    if (!raw && left() > 9000 && canSearch() && ++spent) raw = validate(await webJson(prompt(q, input.brief, true, { exclude, until }), fx('ladder', 'gpt-4.1-mini'), Math.min(20000, left())), { exclude, until });
    if (!raw) {
      out.trace.push(`${q.id}:τίποτα`);
      if (!testMode) await libraryPutNote(noteOf(key, q, null, '', null)).catch(() => {});
      return;
    }
    // 2) προσαρμογή στην Ελλάδα
    const a = await adapt(raw, q);
    out.lines.push(a.ln);
    out.internal.push({ id: q.id, q: q.text, level: raw.level, country: raw.country, url: raw.url, how: a.how, strong: raw.level === 'gr' && a.val != null && (raw.measure === 'people' || raw.measure === 'market_share') });
    out.trace.push(`${q.id}:${raw.level}:${raw.country}:${a.how}`);
    // 3) μνήμη στη βιβλιοθήκη
    if (!testMode) await libraryPutNote(noteOf(key, q, raw, a.ln, a.val)).catch(() => {});
  }));
  out.trace.push(`t=${Date.now() - t0}ms`);
  return out;
}

function noteOf(key: string, q: LadderQ, raw: Raw | null, ln: string, val: number | null): Finding {
  const now = new Date();
  if (!raw) return { id: key, study: 'ladder', src: '', date: now.toISOString().slice(0, 7), sample: 'rep', base: null, q: q.text, type: 'note', opts: [], vals: [], fast: true,
    origin: 'web', status: 'rejected', level: 'none', at: now.toISOString() };
  // αυτόματη χρήση στο μέλλον ΜΟΝΟ αν: έμπιστη πηγή + το νούμερο υπάρχει στο κείμενο (ή μόνο κατεύθυνση) + πρόσφατο
  const trusted = TRUST_SRC.test(raw.url) && raw.year >= now.getFullYear() - 3 && (raw.level === 'intl' || raw.value != null);
  return { id: key, study: 'ladder', src: raw.title, date: `${raw.year}-06`, sample: 'rep', base: null, q: raw.text || q.text, type: 'note', opts: [], vals: [val],
    fast: true, origin: 'web', status: trusted ? 'ok' : 'review', url: raw.url, level: raw.level, country: raw.country, ln, at: now.toISOString() };
}

// ---------- Στοιχεία αγοράς για τον ΣΧΕΔΙΑΣΜΟ ερωτηματολογίου ----------
// Πριν το AI γράψει επιλογές μαρκών/καναλιών: ποιες εταιρίες υπάρχουν ΣΗΜΕΡΑ (συγχωνεύσεις/μετονομασίες) και ποια είναι
// τα βασικά κανάλια που χρησιμοποιεί ο κόσμος (π.χ. τηλεφωνικό κέντρο). Μνήμη 90 ημερών ανά θέμα → σταθερό, χωρίς νέο κόστος.
export type MarketFacts = { market: string; players: string[]; merged: string[]; channels: string[]; year: string | null };
const SBM = () => ({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY });
export async function marketFacts(brief: string, region?: string | null): Promise<MarketFacts | null> {
  const k = 'mf:' + hash(norm(brief).replace(/\s+/g, ' ').trim().slice(0, 300) + '|' + norm(region ?? ''));
  const { url, key } = SBM();
  if (url && key) {
    try {
      const since = new Date(Date.now() - 90 * 864e5).toISOString();
      const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=question&result_type=eq.market_facts&var=eq.${encodeURIComponent(k)}&created_at=gte.${since}&order=created_at.desc&limit=1`,
        { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
      const rows = r.ok ? await r.json() : [];
      if (rows?.[0]?.question) { const v = JSON.parse(rows[0].question); return v && v.players ? v : null; }
    } catch { /* */ }
  }
  const p = `Είσαι ερευνητής αγοράς. Για το θέμα: «${brief.slice(0, 400)}»${region ? ` (περιοχή: ${region})` : ''}, ψάξε στο διαδίκτυο την ΤΡΕΧΟΥΣΑ εικόνα της ελληνικής αγοράς:
- ποιες εταιρίες/μάρκες δραστηριοποιούνται ΣΗΜΕΡΑ στην Ελλάδα σε αυτή την αγορά, με τα ΤΩΡΙΝΑ τους ονόματα (λάβε υπόψη συγχωνεύσεις, εξαγορές, μετονομασίες — π.χ. αν δύο εταιρίες ενώθηκαν, γράψε το νέο όνομα),
- ποιες παλιές ονομασίες ΔΕΝ υπάρχουν πια (και σε τι μετατράπηκαν),
- ποια είναι τα βασικά κανάλια που χρησιμοποιεί ο κόσμος σε αυτή την αγορά (αγορά, εξυπηρέτηση, ενημέρωση — π.χ. κατάστημα, τηλεφωνικό κέντρο, ιστοσελίδα, εφαρμογή).
Αν το θέμα δεν αφορά συγκεκριμένη αγορά με εταιρίες, γύρνα κενές λίστες.
Απάντησε ΜΟΝΟ με JSON: {"market": "η αγορά σε 2-5 λέξεις", "players": ["έως 10 τρέχοντα ονόματα"], "merged": ["παλιό όνομα → νέο όνομα", ...], "channels": ["έως 8 βασικά κανάλια"], "year": "έτος των στοιχείων"}`;
  const j = await webJson(p, fx('web', process.env.HYPERADAR_WEB_MODEL || 'gpt-4o-mini'), 14000);
  if (!j) return null;
  const clean = (a: any, n: number) => (Array.isArray(a) ? a.map((x: any) => String(x).slice(0, 80)).filter(Boolean).slice(0, n) : []);
  const out: MarketFacts = { market: String(j.market ?? '').slice(0, 80), players: clean(j.players, 10), merged: clean(j.merged, 8), channels: clean(j.channels, 8), year: j.year ? String(j.year).slice(0, 10) : null };
  if (url && key) await fetch(`${url}/rest/v1/hyperadar_usage`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ var: k, result_type: 'market_facts', model: 'web', question: JSON.stringify(out) }) }).catch(() => {});
  return out;
}
