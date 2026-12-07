// HYPERADAR 2027 — Φάση 3 · Ελεγκτής ισχυρισμών
// Κάθε πρόταση που γράφει η AI (Insights / Advisor / Strategic) περνά από εδώ ΠΡΙΝ φτάσει στον πελάτη:
//  1. οι παραπομπές (F12 …) πρέπει να υπάρχουν στα τεκμήρια που ΕΙΔΕ το μοντέλο,
//  2. κάθε αριθμός του κειμένου πρέπει να υπάρχει στα τεκμήρια που παραπέμπει (ή να είναι στρογγυλοποίησή του),
//  3. αν αναφέρει ερώτηση (Q7), οι παραπομπές πρέπει να περιέχουν τεκμήριο της Q7,
//  4. απαγορεύονται: βεβαιότητες, «περιθώριο σφάλματος»/«στατιστικά σημαντικό», NPS, σύγχυση προφίλ με ανθρώπους,
//     ονόματα πηγών που δεν υπάρχουν στα τεκμήρια.
// Ό,τι αποτύχει ΠΕΤΙΕΤΑΙ (δεν «διορθώνεται» με μάντεμα) και καταγράφεται στον εσωτερικό έλεγχο ποιότητας.

import type { Fact } from './evidence';
import { semanticIssues } from './semantic';

export type ClaimType = 'finding' | 'interpretation' | 'combo' | 'segment' | 'trend' | 'contradiction' | 'opportunity' | 'risk' | 'alternative'
  | 'recommendation' | 'action' | 'question' | 'assumption' | 'scenario' | 'answer';
export type Claim = { text: string; refs: string[]; type?: ClaimType; priority?: number; horizon?: 30 | 60 | 90 | null };
export type Issue = 'unknown_ref' | 'no_refs' | 'number' | 'q_mismatch' | 'certainty' | 'stats' | 'nps' | 'people' | 'named_source' | 'superlative' | 'empty' | 'too_long' | 'semantic';
export type Checked = { kept: Claim[]; dropped: { claim: Claim; issues: Issue[]; detail?: string }[] };

// τύποι που ΠΡΕΠΕΙ να στηρίζονται σε τεκμήρια (SPEC §20: «κάθε σημαντικό συμπέρασμα να συνδέεται με …»)
const NEEDS_REFS: ClaimType[] = ['finding', 'interpretation', 'combo', 'segment', 'trend', 'contradiction', 'opportunity', 'risk', 'recommendation', 'answer'];

const NUM_RE = new RegExp(String.raw`(?<![\p{L}\d_.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+)|\.(\d{1,2})(?!\d))?`, 'gu');
export function numbersIn(t: string): number[] {
  const out: number[] = [];
  const s = String(t ?? '').replace(/\b[QFSC]\d+(\.[FQ]\d+)?\b/g, ' '); // κωδικοί ερωτήσεων/τεκμηρίων δεν είναι αριθμοί
  for (const m of Array.from(s.matchAll(NUM_RE))) {
    const int = m[1].replace(/\./g, '');
    const dec = m[2] ?? m[3];
    out.push(Number(dec ? `${int}.${dec}` : int));
  }
  return out;
}

const BAN: [Issue, RegExp][] = [
  ['certainty', new RegExp(String.raw`σίγουρα\s+θα|εγγυημ[εέ]ν|αναμφίβολα|αναμφισβήτητα|100\s*%\s*βέβαι|θα\s+(αγοράσ|πετύχ)\p{L}*\s+σίγουρα|αποδεικν[υύ]\p{L}*\s+(ότι|πως)\s+η\s+αγορά|με\s+βεβαιότητα`, 'iu')],
  ['stats', new RegExp(String.raw`περιθώρι\p{L}*\s+σφάλματος|στατιστικ\p{L}*\s+σημαντικ|διάστημα\s+εμπιστοσύνης|επίπεδο\s+εμπιστοσύνης\s+95|\bp\s*[<=]\s*0[.,]\d`, 'iu')],
  ['nps', new RegExp(String.raw`\bNPS\b|net\s*promoter|δείκτη\p{L}*\s+καθαρής\s+σύστασης`, 'iu')],
  ['people', new RegExp(String.raw`\d[\d.,]*\s*(άτομα|ατόμων|ανθρώπ\p{L}*|ερωτηθέντ\p{L}*|ερωτώμεν\p{L}*|καταναλωτ\p{L}*|πολίτ\p{L}*|συμμετέχοντ\p{L}*)|ρωτήσαμε|ρωτήθηκαν\s+\d|πραγματικοί\s+ερωτώμενοι`, 'iu')]
];
const SOURCES = new RegExp(String.raw`\b(Nielsen|Statista|Kantar|Ipsos|GfK|McKinsey|Gartner|Euromonitor|Eurostat|Pew|Gallup|Deloitte|PwC|KPMG|Forrester|IDC|Focus\s+Bari|MRB|Metron\s+Analysis|Pulse\s+RC|Marc|Alco|Opinion\s+Poll|Prorata|GPO|Interview)\b|ΕΛΣΤΑΤ|ΙΟΒΕ|ΙΕΛΚΑ|ΚΕΠΕ|σύμφωνα\s+με\s+(μελέτη|έρευνα|στοιχεία|έκθεση)\s+(της|του|των)\s+[A-ZΑ-Ω]`, 'u');

const PEOPLE_PCT = new RegExp(String.raw`%\s*(των|από τους|από τις)\s+(νοικοκυρι|καταναλωτ|Ελλήν|ελλήν|ανθρώπ|πολιτ|ερωτηθ|ερωτώμεν|πελατ|ατόμ)`, 'iu');
const SUP_HI = new RegExp(String.raw`(υψηλότερ|μεγαλύτερ|περισσότερ|πιο\s+(θερμ|δεκτικ|πρόθυμ|ενδιαφερ)|κορυφαί|πρώτ\p{L}*\s+θέση)`, 'iu');
const SUP_LO = new RegExp(String.raw`(χαμηλότερ|μικρότερ|λιγότερ|πιο\s+(ψυχρ|αδιάφορ|επιφυλακτικ|διστακτικ))`, 'iu');

export function factIndex(facts: Fact[]) { return new Map(facts.map((f) => [f.id, f])); }

function allowedNumbers(refs: Fact[]): number[] {
  const out: number[] = [];
  for (const f of refs) {
    if (f.value != null) out.push(f.value);
    out.push(...numbersIn(f.text), ...numbersIn(f.group ?? ''), ...numbersIn(f.label), ...numbersIn(f.qtext ?? ''));
  }
  return out;
}
const close = (v: number, a: number) => Math.abs(v - a) <= 0.051 || (Number.isInteger(v) && Math.round(a) === v && Math.abs(v - a) < 1);

export function checkClaims(claims: Claim[], seen: Map<string, Fact>, o: { maxLen?: number; extraAllowed?: number[]; allowHorizons?: boolean } = {}): Checked {
  const kept: Claim[] = [], dropped: Checked['dropped'] = [];
  for (const raw of Array.isArray(claims) ? claims : []) {
    const c: Claim = { text: String(raw?.text ?? '').replace(/\s+/g, ' ').trim(), refs: Array.isArray(raw?.refs) ? raw.refs.map((x: any) => String(x).trim()).filter(Boolean).slice(0, 12) : [], type: raw?.type, priority: raw?.priority, horizon: raw?.horizon ?? null };
    const issues: Issue[] = [];
    let detail = '';
    if (!c.text) { dropped.push({ claim: c, issues: ['empty'] }); continue; }
    if (c.text.length > (o.maxLen ?? 700)) issues.push('too_long');
    const unknown = c.refs.filter((r) => !seen.has(r));
    if (unknown.length) { issues.push('unknown_ref'); detail += `άγνωστα: ${unknown.join(',')} `; }
    const refs = c.refs.filter((r) => seen.has(r)).map((r) => seen.get(r)!);
    if (c.type && NEEDS_REFS.includes(c.type) && !refs.length) issues.push('no_refs');
    // αριθμοί
    const allowed = [...allowedNumbers(refs), ...(o.extraAllowed ?? [])];
    const horizons = o.allowHorizons ? [30, 60, 90] : [];
    // επινοημένοι λόγοι («ένας στους 3», «2 στις 5») — ποτέ: τα ποσοστά υπάρχουν ήδη ως τεκμήρια
    if (new RegExp(String.raw`(^|[^\p{L}])(ένας|μία|μια|ένα|\d+)\s+(στους|στις|στα)\s+\d+`, 'iu').test(c.text)) { issues.push('number'); detail += 'επινοημένος λόγος '; }
    for (const v of issues.includes('number') ? [] : numbersIn(c.text)) {
      if (allowed.some((a) => close(v, a))) continue;
      if (horizons.includes(v)) continue;
      // μικροί ακέραιοι ως αρίθμηση («2 επιλογές», «3 βήματα») — ΟΧΙ όταν ακολουθεί % ή «στους»
      if (Number.isInteger(v) && v <= 10 && !new RegExp(`(?<![\\d.,])${v}\\s*(%|τοις|στους|στις|μονάδ|ποσοστ)`, 'u').test(c.text)) continue;
      issues.push('number'); detail += `αριθμός ${v} χωρίς τεκμήριο `; break;
    }
    // ερώτηση που αναφέρεται χωρίς δικό της τεκμήριο
    // «S2.Q3» (σύνθεση ερευνών) → τεκμήριο της Q3 ΤΗΣ S2· «Q3» → τεκμήριο οποιασδήποτε Q3 των παραπομπών
    for (const m of Array.from(c.text.matchAll(/\b(?:(S\d+)\.)?Q(\d+)\b/g))) {
      const q = `Q${m[2]}`, st = m[1];
      const okQ = refs.some((f) => (f.q === q || new RegExp(`\\b${q}\\b`).test(f.text ?? '')) && (!st || f.id.startsWith(st + '.')));
      if (!okQ) { issues.push('q_mismatch'); detail += `${st ? st + '.' : ''}${q} χωρίς τεκμήριο `; break; }
    }
    for (const [issue, re] of BAN) if (re.test(c.text)) issues.push(issue);
    // «το Χ% των νοικοκυριών/καταναλωτών/Ελλήνων» = σύγχυση προσομοίωσης με πραγματικό πληθυσμό
    if (PEOPLE_PCT.test(c.text) && !issues.includes('people')) issues.push('people');
    // «υψηλότερο/μεγαλύτερο … στην ομάδα Χ»: κάθε τεκμήριο ομάδας που παραθέτει πρέπει να είναι πράγματι το υψηλότερο (ή χαμηλότερο) της ερώτησης
    const gr = refs.filter((f) => f.kind === 'group' && f.rank);
    if (gr.length) {
      const sets = Array.from(new Set(gr.map((f) => f.set!)));
      const lacks = (r: 'max' | 'min') => sets.some((st) => !gr.some((f) => f.set === st && f.rank === r));
      if (SUP_HI.test(c.text) && !SUP_LO.test(c.text) && lacks('max')) { issues.push('superlative'); detail += 'το «υψηλότερο» δεν είναι το υψηλότερο '; }
      if (SUP_LO.test(c.text) && !SUP_HI.test(c.text) && lacks('min')) { issues.push('superlative'); detail += 'το «χαμηλότερο» δεν είναι το χαμηλότερο '; }
    }
    // D-035 Β: σωστή ερώτηση/ομάδα/εύρος/βάση (όχι μόνο «υπάρχει ο αριθμός»)
    if (!issues.includes('number')) { const sem = semanticIssues(c.text, refs, seen); if (sem.length) { issues.push('semantic'); detail += sem.map((x) => x.detail).join(' · ') + ' '; } }
    const src = c.text.match(SOURCES);
    if (src && !refs.some((f) => f.text.includes(src[0]))) issues.push('named_source');
    if (issues.length) dropped.push({ claim: c, issues, detail: detail.trim() || undefined });
    else kept.push({ ...c, refs: refs.map((f) => f.id) });
  }
  return { kept, dropped };
}

// Εσωτερική σύνοψη (πάει στο qc — ΠΟΤΕ στον πελάτη)
export function qcSummary(parts: Record<string, Checked>) {
  let kept = 0, dropped = 0; const reasons: Record<string, number> = {};
  for (const p of Object.values(parts)) {
    kept += p.kept.length; dropped += p.dropped.length;
    for (const d of p.dropped) for (const i of d.issues) reasons[i] = (reasons[i] ?? 0) + 1;
  }
  return { kept, dropped, drop_rate: kept + dropped ? Math.round((dropped / (kept + dropped)) * 1000) / 10 : 0, reasons,
    samples: Object.entries(parts).flatMap(([k, p]) => p.dropped.slice(0, 3).map((d) => ({ part: k, text: d.claim.text.slice(0, 200), issues: d.issues, detail: d.detail }))).slice(0, 12) };
}
