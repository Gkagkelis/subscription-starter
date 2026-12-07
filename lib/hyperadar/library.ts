// Hyperadar — ΒΙΒΛΙΟΘΗΚΗ ΕΥΡΗΜΑΤΩΝ
// Δημοσιευμένα νούμερα ελληνικών ερευνών, καταχωρημένα ΜΙΑ φορά (ερώτηση, νούμερο, βάση, ημερομηνία, είδος δείγματος, λήξη).
// Δύο χρήσεις:
//  1) ΠΛΑΙΣΙΟ πριν την εκτίμηση: οι πιο σχετικές μετρήσεις μπαίνουν στα anchors (το μοντέλο «μαθαίνει» τι μετρήθηκε πρόσφατα).
//  2) ΚΟΥΜΠΩΜΑ μετά την εκτίμηση: ΜΟΝΟ όταν μια ερώτηση ρωτά ΑΚΡΙΒΩΣ το ίδιο, στο ίδιο κοινό, ο κώδικας βάζει το μετρημένο νούμερο.
//     Κάθε κούμπωμα καταγράφεται (admin). Συγγενικές ερωτήσεις → μόνο πλαίσιο, ποτέ κούμπωμα.
// Κανόνες: λήξη (γρήγορα θέματα 12 μήνες, αργά 36) · νεότερο νούμερο για την ίδια ερώτηση σβήνει το παλιό ·
// στη «τυφλή» δοκιμή κρύβονται οι έρευνες που ελέγχουμε και ό,τι δημοσιεύτηκε μετά την περίοδο της δοκιμής ·
// ευρήματα του ίντερνετ μπαίνουν αυτόματα ΜΟΝΟ αν περάσουν τους ελέγχους του κώδικα, αλλιώς περιμένουν έλεγχο.
// Ο πελάτης δεν βλέπει ποτέ πηγή.
import { llmJson } from './brain';
import { SEED } from './library.seed';
import { fx } from './models';

export type Finding = {
  id: string; study: string; src: string; date: string; sample: 'rep' | 'online';
  base: string | null;                 // null = όλοι οι ενήλικες
  q: string; type: 'single' | 'multi' | 'binary' | 'note';
  opts: string[]; vals: (number | null)[];
  fast: boolean; origin: 'seed' | 'web'; status: 'ok' | 'review' | 'rejected';
  url?: string;
  level?: 'gr' | 'similar' | 'eu' | 'intl' | 'none'; // ευρήματα της σκάλας αναζήτησης
  country?: string; ln?: string; at?: string;
};
export type SnapLog = { qid: string; question: string; study: string; src: string; date: string; changes: { option: string; from: number; to: number }[] };

// ---------- κείμενο ----------
const ACC: Record<string, string> = { 'ά': 'α', 'έ': 'ε', 'ή': 'η', 'ί': 'ι', 'ό': 'ο', 'ύ': 'υ', 'ώ': 'ω', 'ϊ': 'ι', 'ϋ': 'υ', 'ΐ': 'ι', 'ΰ': 'υ', 'ς': 'σ' };
const norm = (t: string) => t.toLowerCase().replace(/[άέήίόύώϊϋΐΰς]/g, (c) => ACC[c] ?? c);
const STOP = ['ειναι', 'ειστε', 'εχετε', 'ποιεσ', 'ποιοσ', 'ποια', 'ποιο', 'ποσο', 'ποσα', 'συνηθ', 'απο', 'στην', 'στον', 'στισ', 'στα', 'την', 'τον', 'τισ', 'των', 'μεσω', 'και', 'που', 'οταν', 'παρακ', 'τροπο', 'φορεσ', 'μπορε', 'απαντ', 'πολλε', 'αυτο', 'φετοσ', 'σχετι', 'σασ', 'σκοπε', 'θεωρε', 'πιστε', 'μεταξ', 'αλλο', 'αλλα', 'κανεν', 'ξερω', 'γνωρι'];
function stems(t: string): string[] {
  const out: string[] = [];
  const words = norm(t).split(/[^a-zα-ω0-9]+/);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w) continue;
    const latin = /^[a-z0-9]+$/.test(w);
    if (latin ? w.length < 2 : w.length < 4) continue;
    const s = latin ? w.slice(0, 6) : w.slice(0, 5);
    if (STOP.indexOf(s) >= 0 || out.indexOf(s) >= 0) continue;
    out.push(s);
  }
  return out;
}
const FAST_RE = /(\bai\b|τεχνητ|ψηφιακ|online|διαδικτ|ιντερνετ|social|εφαρμογ|ηλεκτρονικ|black friday|cyber|lockers|pay|κρυπτο|streaming|chatgpt|τιμ[εη]|ακριβει|δαπαν|ξοδε|προυπολογ|εκπτωσ|προσφορ|κρατικ|ενισχυσ|καυσιμ|ρευμα)/;
const isFast = (t: string) => FAST_RE.test(norm(t));

const MONTHS: [RegExp, string][] = [[/ιαν/, '01'], [/φεβ/, '02'], [/μαρ/, '03'], [/απρ/, '04'], [/μαι|μαΐ/, '05'], [/ιουν/, '06'], [/ιουλ/, '07'], [/αυγ/, '08'], [/σεπ/, '09'], [/οκτ/, '10'], [/νοε/, '11'], [/δεκ/, '12']];
export function asOfMonth(s: string | null | undefined): string | null {
  if (!s) return null;
  const t = norm(String(s));
  const iso = t.match(/(20\d\d)-(\d\d)/); if (iso) return `${iso[1]}-${iso[2]}`;
  const y = t.match(/(20\d\d)/); if (!y) return null;
  for (let i = 0; i < MONTHS.length; i++) if (MONTHS[i][0].test(t)) return `${y[1]}-${MONTHS[i][1]}`;
  return `${y[1]}-12`;
}
const monthsBetween = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + (Number(b.slice(5, 7)) - Number(a.slice(5, 7)));
const nowMonth = () => new Date().toISOString().slice(0, 7);

// ---------- αποθήκη (Supabase, πίνακας hyperadar_usage) ----------
const SB = () => ({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY });
let memo: { t: number; notes: Finding[]; status: Record<string, 'ok' | 'review' | 'rejected'> } | null = null;
async function loadDb(force = false) {
  if (!force && memo && Date.now() - memo.t < 10 * 60 * 1000) return memo;
  const { url, key } = SB();
  const empty = { t: Date.now(), notes: [] as Finding[], status: {} as Record<string, 'ok' | 'review' | 'rejected'> };
  if (!url || !key) { memo = empty; return memo; }
  try {
    const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=var,result_type,question,created_at&result_type=in.(lib_note,lib_status)&order=created_at.asc&limit=5000`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
    const rows: any[] = r.ok ? await r.json() : [];
    const notes: Record<string, Finding> = {};
    const status: Record<string, 'ok' | 'review' | 'rejected'> = {};
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      try {
        const d = JSON.parse(row.question);
        if (row.result_type === 'lib_note' && d && d.id) notes[d.id] = d;
        if (row.result_type === 'lib_status' && row.var && ['ok', 'review', 'rejected'].indexOf(d?.status) >= 0) status[row.var] = d.status;
      } catch { /* */ }
    }
    memo = { t: Date.now(), notes: Object.keys(notes).map((k) => notes[k]), status };
  } catch { memo = empty; }
  return memo;
}
async function put(resultType: string, v: string, data: any) {
  const { url, key } = SB(); if (!url || !key) return;
  await fetch(`${url}/rest/v1/hyperadar_usage`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ var: v, result_type: resultType, model: 'library', question: JSON.stringify(data) }) }).catch(() => {});
}

// ---------- όλα τα ευρήματα ----------
let seedCache: Finding[] | null = null;
function seedFindings(): Finding[] {
  if (seedCache) return seedCache;
  const out: Finding[] = [];
  SEED.forEach((s) => s.items.forEach((it, i) => {
    out.push({ id: `${s.study}#${i}`, study: s.study, src: s.src, date: s.date, sample: s.sample, base: it[4] ?? s.base,
      q: it[0], type: it[1], opts: it[2], vals: it[3], fast: isFast(it[0] + ' ' + it[2].join(' ')), origin: 'seed', status: 'ok' });
  }));
  seedCache = out;
  return out;
}
export type LibOpt = { exclude?: string[]; as_of?: string | null };
// usable: ό,τι επιτρέπεται να χρησιμοποιηθεί (fresh = μέσα στη λήξη → και για κούμπωμα· αλλιώς μόνο πλαίσιο έως 2× τη λήξη)
async function usable(opt: LibOpt): Promise<{ f: Finding; fresh: boolean }[]> {
  const db = await loadDb();
  const ref = asOfMonth(opt.as_of) ?? nowMonth();
  const ex = (opt.exclude ?? []).map((x) => norm(String(x))).filter((x) => x.length >= 3);
  const all = seedFindings().concat(db.notes).map((f) => ({ ...f, status: db.status[f.id] ?? f.status }));
  const ok = all.filter((f) => {
    if (f.status !== 'ok' || f.level === 'none') return false;
    if (f.date > ref) return false; // δημοσιεύτηκε μετά την περίοδο της έρευνας
    const blob = norm(f.study + ' ' + f.src + ' ' + (f.url ?? ''));
    if (ex.some((x) => blob.indexOf(x) >= 0)) return false; // «τυφλή» δοκιμή
    const life = f.fast ? 12 : 36;
    return monthsBetween(f.date, ref) <= life * 2;
  });
  // νεότερο νούμερο για την ίδια ερώτηση/βάση σβήνει το παλιό
  const newest: Record<string, Finding> = {};
  ok.forEach((f) => { const k = norm(f.q).replace(/[^a-zα-ω0-9]/g, '') + '|' + norm(f.base ?? ''); if (!newest[k] || newest[k].date < f.date) newest[k] = f; });
  return Object.keys(newest).map((k) => newest[k]).map((f) => ({ f, fresh: monthsBetween(f.date, ref) <= (f.fast ? 12 : 36) }));
}

function score(qStems: string[], f: Finding): number {
  const fq = stems(f.q); const fo = stems(f.opts.join(' '));
  let s = 0;
  for (let i = 0; i < qStems.length; i++) { if (fq.indexOf(qStems[i]) >= 0) s += 1; else if (fo.indexOf(qStems[i]) >= 0) s += 0.4; }
  return s / Math.sqrt(Math.max(3, fq.length));
}
const baseText = (f: Finding) => (f.base ? `βάση: ${f.base}` : 'βάση: όλοι οι ενήλικες');
function line(f: Finding): string {
  if (f.ln) return f.ln;
  if (f.type === 'note') return `[ΔΗΜΟΣΙΕΥΜΕΝΟ ΣΤΟΙΧΕΙΟ ΕΛΛΑΔΑΣ ${f.date}] ${f.q}`;
  const vals = f.opts.map((o, i) => (f.vals[i] == null ? null : `${o} ${f.vals[i]}%`)).filter(Boolean).join(' · ');
  return `[ΔΗΜΟΣΙΕΥΜΕΝΗ ΕΡΕΥΝΑ ΕΛΛΑΔΑΣ ${f.date} · ${baseText(f)}${f.sample === 'online' ? ' · online δείγμα (πιο εξοικειωμένο με το ίντερνετ από τον μέσο πληθυσμό)' : ''}${f.type === 'multi' ? ' · πολλές απαντήσεις' : ''}] «${f.q}» → ${vals}`;
}

// ---------- 1) ΠΛΑΙΣΙΟ ----------
// Προεπιλογή από τον κώδικα (λέξεις) → μια μικρή κλήση AI διαλέγει τα πραγματικά σχετικά (καταλαβαίνει «γιορτές» = «Χριστούγεννα»).
// Αν η κλήση πέσει, μένει η επιλογή του κώδικα.
const PICK_SYSTEM = `Σου δίνονται οι ερωτήσεις μιας νέας έρευνας αγοράς και ένας κατάλογος ΠΡΑΓΜΑΤΙΚΩΝ ευρημάτων από ελληνικές έρευνες (με ημερομηνία και κοινό).
Διάλεξε έως 12 ευρήματα που θα βοηθούσαν έναν ερευνητή να εκτιμήσει ΡΕΑΛΙΣΤΙΚΑ τις απαντήσεις: ίδιο ή συγγενικό θέμα/συμπεριφορά, ή ίδια περίσταση (π.χ. γιορτές, εκπτώσεις, ακρίβεια, ψηφιακή χρήση). ΜΗΝ διαλέξεις άσχετα μόνο και μόνο επειδή μοιάζουν οι λέξεις. Αν κανένα δεν βοηθά, άδεια λίστα.
Επίσης, για κάθε ερώτηση που «καλύπτεται», δώσε το εύρημα που την καλύπτει: «καλύπτεται» ΜΟΝΟ αν το εύρημα μετρά την ΙΔΙΑ συμπεριφορά/άποψη με τις ίδιες ή σχεδόν ίδιες επιλογές (π.χ. «τρόποι πληρωμής online» καλύπτεται ΜΟΝΟ από εύρημα για τρόπους πληρωμής — όχι από «συχνότητα ηλεκτρονικών συναλλαγών»). Το ίδιο γενικό θέμα ΔΕΝ αρκεί. Αν έχεις αμφιβολία → δεν καλύπτεται.
ΜΟΝΟ JSON: {"ids": ["...", ...], "covered": [{"q": "id ερώτησης", "f": "id ευρήματος"}, ...]}`;
export async function libraryContext(input: { brief: string; questions: { id?: string; text: string; options?: string[] }[] } & LibOpt): Promise<{ lines: string[]; used: string[]; covered: string[] }> {
  try {
    const pool = await usable(input);
    if (!pool.length) return { lines: [], used: [], covered: [] };
    const sc: Record<string, number> = {};
    input.questions.forEach((q) => {
      const qs = stems(q.text + ' ' + (q.options ?? []).join(' '));
      pool.forEach((p) => { const v = score(qs, p.f); if (v > (sc[p.f.id] ?? 0)) sc[p.f.id] = v; });
    });
    const bs = stems(input.brief);
    pool.forEach((p) => { const v = score(bs, p.f) * 0.8; if (v > (sc[p.f.id] ?? 0)) sc[p.f.id] = v; });
    const byId: Record<string, Finding> = {}; pool.forEach((p) => { byId[p.f.id] = p.f; });
    // προεπιλογή: ό,τι έχει έστω και λίγη ομοιότητα (έως 60) — αν η βιβλιοθήκη είναι μικρή, όλη
    const shortlist = pool.length <= 80 ? pool.map((p) => p.f.id)
      : Object.keys(sc).filter((id) => sc[id] > 0.2).sort((a, b) => sc[b] - sc[a]).slice(0, 60);
    let ids: string[] = [];
    let covered: string[] = [];
    if (shortlist.length) {
      const j = await llmJson(PICK_SYSTEM, JSON.stringify({
        brief: input.brief.slice(0, 400),
        questions: input.questions.slice(0, 50).map((q, i) => ({ id: q.id ?? String(i), text: q.text.slice(0, 200) })),
        findings: shortlist.map((id) => ({ id, date: byId[id].date, base: byId[id].base || 'όλοι', from: byId[id].level && byId[id].level !== 'gr' ? `εξωτερικό (${byId[id].country ?? ''})` : 'Ελλάδα', text: byId[id].q.slice(0, 160) }))
      }), 400, 15000, 0, fx('estimate', process.env.HYPERADAR_ESTIMATE_MODEL || 'gpt-4.1-mini')).catch(() => null);
      if (Array.isArray(j?.ids)) {
        ids = j.ids.map(String).filter((id: string) => byId[id]).slice(0, 12);
        // ο κώδικας ελέγχει ότι ερώτηση και εύρημα μοιράζονται πραγματικά λέξεις-κλειδιά (όχι μόνο «ίδιο θέμα»)
        if (Array.isArray(j?.covered)) covered = j.covered.filter((c: any) => {
          const f = byId[String(c?.f ?? '')]; const q = input.questions.find((x, i) => (x.id ?? String(i)) === String(c?.q ?? ''));
          if (!f || !q) return false;
          // ίδιες λέξεις-κλειδιά ΚΑΙ στην ερώτηση ΚΑΙ στις επιλογές (όχι μόνο «ίδιο θέμα»)
          const qs2 = stems(q.text), os2 = stems((q.options ?? []).join(' ')), fq = stems(f.q), fo = stems(f.opts.join(' '));
          const qHit = qs2.filter((x) => fq.indexOf(x) >= 0).length, oHit = os2.filter((x) => fo.indexOf(x) >= 0).length;
          return qHit >= 2 && (f.type === 'note' || !os2.length || oHit >= Math.min(2, os2.length));
        }).map((c: any) => String(c.q));
      } else ids = Object.keys(sc).filter((id) => sc[id] >= 0.75).sort((a, b) => sc[b] - sc[a]).slice(0, 10);
    }
    const qids = input.questions.map((q, i) => q.id ?? String(i));
    return { lines: ids.map((id) => line(byId[id])), used: ids, covered: covered.filter((c) => qids.indexOf(c) >= 0) };
  } catch { return { lines: [], used: [], covered: [] }; }
}

// ---------- 2) ΚΟΥΜΠΩΜΑ ----------
const SNAP_SYSTEM = `Σου δίνονται ερωτήσεις μιας ΝΕΑΣ έρευνας (με το κοινό που απαντά) και, για καθεμία, υποψήφιες ερωτήσεις από ΠΡΑΓΜΑΤΙΚΕΣ δημοσιευμένες ελληνικές έρευνες.
Βρες ΜΟΝΟ όπου η υποψήφια ρωτά ΑΚΡΙΒΩΣ ΤΟ ΙΔΙΟ πράγμα:
- ίδιο αντικείμενο και ίδια συμπεριφορά/άποψη (διαφορετική διατύπωση επιτρέπεται αν το νόημα είναι ίδιο),
- ίδιο χρονικό πλαίσιο/περίσταση («φέτος τα Χριστούγεννα» ≠ «γενικά»· «τον τελευταίο μήνα» ≠ «ποτέ»· «σκοπεύετε» ≠ «κάνατε»),
- ίδιο κοινό (βάση): «όλοι οι ενήλικες» ≠ «μόνο χρήστες AI» ≠ «μόνο όσοι αγοράζουν».
Δώσε αντιστοίχιση επιλογών ΜΟΝΟ για επιλογές με ΙΔΙΟ νόημα (ίδια όρια ποσών, ίδια συχνότητα, ίδια μάρκα). Αν υπάρχει έστω και αμφιβολία → ΜΗΝ τη βάλεις.
ΜΟΝΟ JSON: {"matches": [{"id": "id ερώτησης", "cand": αριθμός υποψήφιας, "map": [[δείκτης επιλογής νέας ερώτησης, δείκτης επιλογής υποψήφιας], ...]}]}`;

export async function snapLibrary(items: any[], ctx: { audience?: string | null; prefer?: string[] } & LibOpt, model?: string): Promise<SnapLog[]> {
  const logs: SnapLog[] = [];
  try {
    const qs = items.filter((r) => r && r.kind === 'estimate' && Array.isArray(r.distribution) && ['single', 'binary', 'likert', 'multi'].indexOf(r.type) >= 0);
    if (!qs.length) return logs;
    const pool = (await usable(ctx)).filter((p) => p.fresh && p.f.type !== 'note');
    const general = !ctx.audience;
    const cands: Record<string, Finding[]> = {};
    qs.forEach((r) => {
      const st = stems(r.text + ' ' + r.distribution.map((d: any) => d.label).join(' '));
      const isMulti = r.type === 'multi';
      const qBase = r.base ? String(r.base) : '';
      cands[r.id] = pool.filter((p) => {
        const f = p.f;
        if ((f.type === 'multi') !== isMulti) return false;
        // κοινό: γενικός πληθυσμός → μόνο αντιπροσωπευτικές έρευνες όλων των ενηλίκων
        if (general && !qBase) return !f.base && f.sample === 'rep';
        return Boolean(f.base);
      }).map((p) => ({ f: p.f, s: score(st, p.f) + ((ctx.prefer ?? []).indexOf(p.f.id) >= 0 ? 0.6 : 0) })).filter((x) => x.s >= 0.6).sort((a, b) => b.s - a.s).slice(0, 4).map((x) => x.f);
    });
    const ask = qs.filter((r) => cands[r.id].length);
    if (!ask.length) return logs;
    const j = await llmJson(SNAP_SYSTEM, JSON.stringify({
      audience: ctx.audience || 'όλοι οι ενήλικες',
      questions: ask.map((r) => ({ id: r.id, text: r.text, base: r.base || null, options: r.distribution.map((d: any) => d.label),
        candidates: cands[r.id].map((f, i) => ({ cand: i, text: f.q, base: f.base || 'όλοι οι ενήλικες', options: f.opts, date: f.date })) }))
    }), 1500, 25000, 0, fx('estimate', model || 'gpt-4.1-mini')).catch(() => null);
    const matches = Array.isArray(j?.matches) ? j.matches : [];
    for (let m = 0; m < matches.length; m++) {
      const mt = matches[m];
      const r = ask.find((x) => String(x.id) === String(mt?.id)); if (!r) continue;
      const f = cands[r.id][Number(mt?.cand)]; if (!f) continue;
      const map: [number, number][] = (Array.isArray(mt?.map) ? mt.map : []).filter((p: any) => Array.isArray(p) && p.length === 2)
        .map((p: any) => [Number(p[0]), Number(p[1])] as [number, number])
        .filter((p: [number, number]) => p[0] >= 0 && p[0] < r.distribution.length && p[1] >= 0 && p[1] < f.opts.length && f.vals[p[1]] != null);
      // κάθε επιλογή μία φορά
      const seenA: number[] = [], seenB: number[] = [];
      const clean = map.filter((p) => { if (seenA.indexOf(p[0]) >= 0 || seenB.indexOf(p[1]) >= 0) return false; seenA.push(p[0]); seenB.push(p[1]); return true; });
      if (!clean.length) continue;
      const isMulti = r.type === 'multi';
      if (!isMulti) {
        if (f.opts.length !== r.distribution.length) continue;             // ίδια κλίμακα μόνο
        const fixed = clean.reduce((a, p) => a + (f.vals[p[1]] as number), 0);
        if (fixed > 100.5) continue;
        if (clean.length < r.distribution.length - 1 && fixed < 50) continue; // λίγα σημεία → μόνο πλαίσιο
      }
      const old = r.distribution.map((d: any) => Number(d.pct) || 0);
      const target = old.slice();
      clean.forEach((p) => { target[p[0]] = f.vals[p[1]] as number; });
      if (!isMulti) {
        const fixedIdx = clean.map((p) => p[0]);
        const rest = old.reduce((a: number, v: number, i: number) => a + (fixedIdx.indexOf(i) >= 0 ? 0 : v), 0);
        const left = Math.max(0, 100 - clean.reduce((a, p) => a + (f.vals[p[1]] as number), 0));
        for (let i = 0; i < target.length; i++) if (fixedIdx.indexOf(i) < 0) target[i] = rest > 0 ? (old[i] / rest) * left : left / Math.max(1, target.length - fixedIdx.length);
      }
      const changes: SnapLog['changes'] = [];
      for (let i = 0; i < target.length; i++) if (Math.abs(target[i] - old[i]) >= 0.5) changes.push({ option: r.distribution[i].label, from: Math.round(old[i] * 10) / 10, to: Math.round(target[i] * 10) / 10 });
      if (!changes.length) { r.evidence = 'direct'; r.confidence = 'μέτρια'; r.source_label = 'Simulated · Hyperadar'; continue; } // ήδη ίδιο με τη μέτρηση
      // εφαρμογή + αναλογική μετακίνηση ανά ηλικία/φύλο
      const ratio = target.map((t: number, i: number) => Math.min(3, Math.max(0.33, t / Math.max(0.5, old[i]))));
      r.distribution = r.distribution.map((d: any, i: number) => ({ ...d, pct: Math.round(target[i] * 10) / 10 }));
      ['by_age', 'by_sex'].forEach((key) => {
        const g = r[key]; if (!g || typeof g !== 'object') return;
        Object.keys(g).forEach((gl) => {
          const arr = g[gl]; if (!Array.isArray(arr) || arr.length !== target.length) return;
          let v = arr.map((d: any, i: number) => Math.max(0.1, (Number(d.pct) || 0) * ratio[i]));
          if (!isMulti) { const s = v.reduce((a: number, b: number) => a + b, 0) || 1; v = v.map((x: number) => (x / s) * 100); }
          else v = v.map((x: number) => Math.min(99, x));
          g[gl] = arr.map((d: any, i: number) => ({ ...d, pct: Math.round(v[i] * 10) / 10 }));
        });
      });
      r.confidence = 'μέτρια';
      r.source_label = 'Simulated · Hyperadar';
      r.evidence = 'direct';
      r.lib_snap = true;
      logs.push({ qid: String(r.id), question: String(r.text).slice(0, 200), study: f.study, src: f.src, date: f.date, changes });
    }
  } catch { /* η βιβλιοθήκη είναι «καύσιμο»: αν πέσει, η έρευνα τρέχει όπως πριν */ }
  return logs;
}
export async function logSnaps(brief: string, logs: SnapLog[]) {
  if (!logs.length) return;
  await put('lib_snap', 'snap', { at: new Date().toISOString(), brief: brief.slice(0, 200), logs });
}

// ---------- 3) ευρήματα από το ίντερνετ → βιβλιοθήκη ----------
// Αυτόματη έγκριση ΜΟΝΟ αν: έμπιστη πηγή (επίσημη/ακαδημαϊκή/ερευνητικός φορέας) + το νούμερο υπάρχει στο κείμενο
// + πρόσφατο (≤2 χρόνια) + αφορά την Ελλάδα. Όλα τα άλλα → «περιμένει έλεγχο» (δεν χρησιμοποιούνται).
export const TRUST_SRC = /(elstat|statistics\.gr|europa\.eu|eurostat|eurobarometer|dianeosis|ielka|\.edu\.gr|aueb|uoa\.gr|auth\.gr|upatras|uom\.gr|panteion|kepe\.gr|iobe|bankofgreece|eody|oecd|worldbank|who\.int|greca|eltrun|ekpizo|inegsee|imegsevee)/i;
export async function libraryAddWeb(question: string, w: { stat_text: string; pct?: number | null; source_title?: string; source_url?: string; year?: string | null } | null) {
  try {
    if (!w || !w.stat_text) return;
    const text = String(w.stat_text).slice(0, 400);
    const url = String(w.source_url ?? '');
    const yr = Number((String(w.year ?? '').match(/(20\d\d)/) ?? [])[1]) || 0;
    const pct = Number(w.pct);
    const numInText = Number.isFinite(pct) && pct > 0 && (text.indexOf(String(pct)) >= 0 || text.indexOf(String(pct).replace('.', ',')) >= 0);
    const greek = /ελλαδ|ελλην|ελληνικ|greece|greek/.test(norm(text + ' ' + url + ' ' + (w.source_title ?? '')));
    const recent = yr >= new Date().getFullYear() - 2;
    const auto = TRUST_SRC.test(url) && numInText && greek && recent;
    const id = 'web:' + stems(text).slice(0, 12).join('');
    const f: Finding = { id, study: 'web', src: String(w.source_title ?? '').slice(0, 160), date: yr ? `${yr}-06` : nowMonth(), sample: 'rep', base: null,
      q: text, type: 'note', opts: [], vals: [Number.isFinite(pct) ? pct : null], fast: isFast(text + ' ' + question), origin: 'web', status: auto ? 'ok' : 'review', url: url.slice(0, 400) };
    const db = await loadDb();
    if (db.notes.some((n) => n.id === id)) return;
    await put('lib_note', id, f);
    db.notes.push(f);
  } catch { /* */ }
}

// ---------- μνήμη της σκάλας αναζήτησης ----------
export async function libraryGetNote(id: string): Promise<Finding | null> {
  const db = await loadDb();
  const n = db.notes.find((x) => x.id === id);
  return n ? { ...n, status: db.status[n.id] ?? n.status } : null;
}
export async function libraryPutNote(f: Finding) {
  const db = await loadDb();
  await put('lib_note', f.id, f);
  db.notes = db.notes.filter((x) => x.id !== f.id).concat(f);
}

// ---------- διαχείριση (admin) ----------
export async function libraryAdmin() {
  const db = await loadDb(true);
  const seed = seedFindings();
  const all = seed.concat(db.notes).map((f) => ({ ...f, status: db.status[f.id] ?? f.status }));
  // διαφωνίες: ευρήματα του ίντερνετ για σχεδόν την ίδια ερώτηση με διαφορά >10 μονάδες
  const notes = all.filter((f) => f.type === 'note' && f.status !== 'rejected');
  const conflicts: { a: Finding; b: Finding }[] = [];
  for (let i = 0; i < notes.length; i++) for (let k = i + 1; k < notes.length; k++) {
    const a = notes[i], b = notes[k]; const sa = stems(a.q), sb = stems(b.q);
    const common = sa.filter((x) => sb.indexOf(x) >= 0).length;
    if (common / Math.max(1, Math.min(sa.length, sb.length)) >= 0.6 && a.vals[0] != null && b.vals[0] != null && Math.abs((a.vals[0] as number) - (b.vals[0] as number)) > 10) conflicts.push({ a, b });
  }
  const { url, key } = SB();
  let snaps: any[] = [];
  if (url && key) {
    try {
      const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=question,created_at&result_type=eq.lib_snap&order=created_at.desc&limit=30`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
      snaps = r.ok ? (await r.json()).map((x: any) => { try { return JSON.parse(x.question); } catch { return null; } }).filter(Boolean) : [];
    } catch { /* */ }
  }
  const ref = nowMonth();
  return {
    counts: {
      seed: seed.length, studies: SEED.length,
      seed_fresh: seed.filter((f) => monthsBetween(f.date, ref) <= (f.fast ? 12 : 36)).length,
      web_ok: all.filter((f) => f.origin === 'web' && f.status === 'ok').length,
      web_review: all.filter((f) => f.origin === 'web' && f.status === 'review').length,
      rejected: all.filter((f) => f.status === 'rejected').length
    },
    studies: SEED.map((s) => ({ study: s.study, src: s.src, date: s.date, sample: s.sample, base: s.base, n: s.items.length,
      fresh: s.items.filter((it) => monthsBetween(s.date, ref) <= (isFast(it[0] + ' ' + it[2].join(' ')) ? 12 : 36)).length })),
    review: all.filter((f) => f.status === 'review').slice(-60).reverse(),
    conflicts: conflicts.slice(0, 30),
    snaps
  };
}
export async function librarySetStatus(id: string, status: 'ok' | 'rejected' | 'review') {
  await put('lib_status', id, { status, at: new Date().toISOString() });
  await loadDb(true);
}
