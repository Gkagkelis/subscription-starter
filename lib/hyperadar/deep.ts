// Hyperadar — Βαθιά έρευνα (Pro): ο πελάτης φέρνει το ΔΙΚΟ του ερωτηματολόγιο (έως 50 ερωτήσεις).
// 1) outlineQuestionnaire + parseBlocks: κείμενο → δομημένες ερωτήσεις (ενότητες, είδη, φίλτρα → δείγμα)
// 2) deepStart: κοινά anchors για όλη την έρευνα (μετρημένα, δημοσιευμένα, προφίλ κοινού) → job
// 3) deepChunk: ένα κομμάτι ερωτήσεων (παράλληλα από τον browser, με μπάρα προόδου)
// 4) deepFinalize: τεκμηρίωση, heatmap, χοάνη
// Κανόνας: ο κώδικας κανονικοποιεί/ελέγχει, το AI εκτιμά. Καμία πηγή στον πελάτη.

import { llmJson } from './brain';
import { webStat } from './web';
import { ask } from './engine';
import { officialAnchors } from './official';
import { marketContext } from './context';
import { libraryContext, snapLibrary, logSnaps } from './library';
import { ladderFor } from './ladder';
import {
  runSurvey, realism, metricOf, scaleOrder, top2Of, honestWhy, dominantIndex, resolveRegionFull, bandsToGroups, marginOfError,
  AGE_BAND_LABELS, AGE_GROUP_LABELS, STRONG, CALIBRATION, snapOfficial, llmJsonEnsemble, realFunnel, normRegion
} from './survey';
import type { SurveyQ, QType, Sample, AgeBand } from './survey';
import { codeBlocks, detectInput, extractRules, checkBlock, type Rule, type Issue } from './importer';
import { evidenceMap, applyEvidence, numericFromBuckets, runQC, confidenceOf, type Ev } from './qc';

export const DEEP_MAX_Q = 50;
// HYPERADAR 2027: Strategic Research έως 100 ερωτήσεις — ΜΟΝΟ με τον νέο μηχανισμό (flag) και μόνο όπου το πακέτο το επιτρέπει (Business/Enterprise· ελέγχει το Credit Engine)
export const STRATEGIC_MAX_Q = 100;
export const maxDeepQ = (engine2027: boolean) => (engine2027 ? STRATEGIC_MAX_Q : DEEP_MAX_Q);
export const DEEP_CREDITS = 3;
export const SIMPLE_MAX_Q = 10;     // έτοιμο ερωτηματολόγιο έως 10 ερωτήσεις = κανονική έρευνα (1 πίστωση, όλα τα πακέτα)
const BASIC: QType[] = ['likert', 'single', 'binary'];
import { fx } from './models';
const MINI = process.env.HYPERADAR_ESTIMATE_MODEL || 'gpt-4.1-mini';

// ---------- 1) Εισαγωγή ερωτηματολογίου ----------

export const OUTLINE_SYSTEM = `Διαβάζεις ερωτηματολόγιο ποσοτικής έρευνας (οποιοδήποτε θέμα). Επέστρεψε ΜΟΝΟ JSON:
{"title": "σύντομος τίτλος έρευνας",
 "brief": "2-3 προτάσεις: τι αφορά η έρευνα, για ποιο προϊόν/υπηρεσία/θέμα, ποιο κοινό και τι θέλει να αποφασίσει ο πελάτης",
 "goal": "μία πρόταση: το βασικό ερευνητικό ερώτημα",
 "sample": {"sex": [] ή [1] (άνδρες) ή [2] (γυναίκες), "bands": [από "18-24","25-34","35-44","45-54","55-64","65plus" — ΜΟΝΟ αν το κοινό-στόχος περιορίζει ηλικίες, αλλιώς []], "region": "Πανελλαδικά" ή όνομα πόλης/περιοχής, "n": αριθμός δείγματος αν αναφέρεται ή null, "qualifier": "κριτήριο συμμετοχής σε μία φράση (π.χ. «χρησιμοποιούν σαμπουάν και συμμετέχουν στην επιλογή του») ή null"},
 "items": [ΚΑΘΕ ερώτηση με τη σειρά: {"start": "οι πρώτες 6-8 λέξεις του κειμένου της ερώτησης ΑΚΡΙΒΩΣ όπως γράφονται (χωρίς τον αριθμό της)", "section": "τίτλος ενότητας ή null"}]}
Μην βάλεις στα items εισαγωγικά κείμενα, οδηγίες προγραμματισμού ή σχόλια — μόνο τις ερωτήσεις.`;

export const PARSE_SYSTEM = `Μετατρέπεις κομμάτια ερωτηματολογίου σε δομημένες ερωτήσεις για πλατφόρμα συνθετικών ερευνών. Για ΚΑΘΕ block δώσε μία ή περισσότερες ερωτήσεις. Επέστρεψε ΜΟΝΟ JSON:
{"questions": [{"block": αριθμός block, "text": "η ερώτηση ΑΥΤΟΥΣΙΑ, λέξη προς λέξη όπως γράφτηκε (χωρίς τον αριθμό της και χωρίς οδηγίες σε παρένθεση) — ΠΟΤΕ αναδιατύπωση",
  "type": "single" | "multi" | "likert" | "binary" | "grid" | "open" | "numeric" | "sum",
  "options": [...], "rows": [...], "unit": "€"/"ml"/… ή null, "max_choices": αριθμός ή null,
  "screener": true/false, "base": "ποιοι απαντούν, αν όχι όλοι (π.χ. «Όσες ανέφεραν τουλάχιστον ένα πρόβλημα»)" ή null,
  "stimulus": "το κείμενο του concept/περιγραφής που διαβάζει ο ερωτώμενος πριν απαντήσει" ή null,
  "funnel_stage": "interest" | "intent" | "purchase" | null}]}
ΚΑΝΟΝΕΣ ΕΙΔΟΥΣ:
ΠΙΣΤΗ ΜΕΤΑΦΟΡΑ (ο χρήστης έφερε ΕΤΟΙΜΟ ερωτηματολόγιο — είσαι αναγνώστης, όχι σχεδιαστής):
- Μία ερώτηση του κειμένου = μία ερώτηση στο JSON (εξαίρεση: πίνακας → ένα grid). ΜΗΝ προσθέτεις, ΜΗΝ παραλείπεις, ΜΗΝ συγχωνεύεις.
- options = ΟΛΕΣ οι επιλογές ΑΥΤΟΥΣΙΕΣ, με την ΙΔΙΑ σειρά (και «Δεν γνωρίζω», «Άλλο»). ΜΗΝ τις κονταίνεις ή τις αναδιατυπώνεις.
- Το είδος ακολουθεί το κείμενο: επιλογές Ναι/Όχι → binary· «πολλές απαντήσεις/όσα ισχύουν» → multi. Αν ΔΕΝ δίνονται επιλογές: open (ή numeric αν ζητά ποσό/αριθμό) — ΜΗΝ εφευρίσκεις επιλογές.
- Τήρησε τις γενικές οδηγίες του χρήστη (πεδίο "rules"), π.χ. «Οι ερωτήσεις 3 έως 9 να είναι Ναι/Όχι».
- single: μία απάντηση από λίστα. options = οι επιλογές όπως δίνονται.
- multi: πολλαπλές απαντήσεις. options = επιλογές. Κατάταξη «έως 3» → multi με max_choices 3.
- likert: μία κλίμακα με ΤΙΣ ΕΤΙΚΕΤΕΣ ΟΠΩΣ ΔΙΝΟΝΤΑΙ και με τη σειρά τους (όσα σημεία κι αν έχει: 3, 4, 5, 7, 10). Αν δίνεται αριθμητική κλίμακα χωρίς ετικέτες (π.χ. 1–5), options = οι αριθμοί ("1","2",…), με τις ετικέτες των άκρων αν δίνονται (π.χ. "1 – Καθόλου", …, "5 – Πάρα πολύ").
- binary: Ναι/Όχι.
- grid: ΠΟΛΛΑ χαρακτηριστικά (rows, αυτούσια) στην ΙΔΙΑ κλίμακα (options = οι ετικέτες της κλίμακας όπως δίνονται). Π.χ. ικανοποίηση/σημαντικότητα ανά χαρακτηριστικό, αξιολόγηση concept σε πολλούς δείκτες.
- Πίνακας όπου ΚΑΘΕ γραμμή έχει ΔΙΚΕΣ της επιλογές (π.χ. «Τύπος τρίχας: Ίσια/Σπαστά/Σγουρά», «Μέγεθος: 200ml/300ml») → ΧΩΡΙΣΕ σε ξεχωριστές single ερωτήσεις, μία ανά γραμμή (text: «<ερώτηση> — <γραμμή>»).
- sum: κατανομή ΣΤΑΘΕΡΟΥ ΑΘΡΟΙΣΜΑΤΟΣ — ο ερωτώμενος μοιράζει 100% (ή 100 πόντους) ανάμεσα σε στοιχεία (π.χ. «Τι ποσοστό των αγορών σας γίνεται: σε φυσικό κατάστημα / σε ελληνικό e-shop / σε ξένη πλατφόρμα — σύνολο 100%»). rows = τα στοιχεία αυτούσια, options: [].
- open: ανοιχτή ερώτηση/αυθόρμητη αναφορά (options: [], rows: []).
- numeric: αριθμητικό πεδίο. Αν ζητά δύο αριθμούς (π.χ. ml και €) → ΔΥΟ numeric ερωτήσεις. unit υποχρεωτικό.
- MaxDiff / Best-Worst → grid με rows = τα χαρακτηριστικά και options = ["Καθόλου","Λίγο","Μέτρια","Πολύ","Πάρα πολύ"] (πόσο αυξάνει το ενδιαφέρον).
- Van Westendorp (τόσο φθηνό/οικονομικό/ακριβό/τόσο ακριβό) → 4 numeric ερωτήσεις σε € (μία για κάθε σημείο).
- screener: true για ερωτήσεις φύλου/ηλικίας/περιοχής/κριτηρίου συμμετοχής που χρησιμεύουν ως φίλτρο δείγματος.

- Αν οι επιλογές μιας ερώτησης ΠΑΡΑΠΕΜΠΟΥΝ σε προηγούμενη ερώτηση (π.χ. «εμφανίζονται οι επιλογές της Ε7»), βάλε options: [] και "options_from_previous": true.
- ΜΗΝ εφευρίσκεις ερωτήσεις· μόνο ό,τι υπάρχει στα blocks.
- Οδηγίες προς ερευνητή/προγραμματιστή, φίλτρα («Ρωτήστε μόνο όσους…»), στοιχεία δείγματος («Δείγμα: 700», «Γεωγραφική κάλυψη: Ελλάδα», «Κοινό-στόχος: …») και σχόλια ΔΕΝ είναι επιλογές απάντησης — ΠΟΤΕ στα options· φίλτρο → "base".
- Για συντομία: ΠΑΡΑΛΕΙΨΕ τα πεδία που είναι null ή κενά.`;

const deaccent = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
function normWithMap(text: string): { norm: string; map: number[] } {
  let norm = ''; const map: number[] = []; let lastSpace = true;
  for (let i = 0; i < text.length; i++) {
    const ch = deaccent(text[i]).toLowerCase();
    const ok = /[a-z0-9α-ως]/.test(ch);
    if (ok) { norm += ch; map.push(i); lastSpace = false; }
    else if (!lastSpace) { norm += ' '; map.push(i); lastSpace = true; }
  }
  return { norm, map };
}
function normStr(s: string) { return normWithMap(s).norm.trim(); }

// Βήμα 1α: περίγραμμα (μεταδεδομένα + εντοπισμός κάθε ερώτησης στο κείμενο → blocks)
export async function outlineQuestionnaire(raw: string) {
  const text = String(raw ?? '').replace(/\r/g, '').slice(0, 60000);
  if (text.trim().length < 80) return { error: 'too_short' as const };
  const outline = await llmJson(OUTLINE_SYSTEM, text, 4000, 45000, 0, fx('import', MINI));
  const det = detectInput(text);
  const rules = extractRules(text);
  // αριθμημένο ερωτηματολόγιο → ο ΚΩΔΙΚΑΣ χωρίζει τις ερωτήσεις (ακριβής αριθμός & σειρά)· αλλιώς το AI βρίσκει πού ξεκινά καθεμία
  const cb = codeBlocks(text);
  const meta = (blocks: { i: number; num: number | null; section: string | null; text: string }[], found: number) => {
    const S = outline?.sample ?? {};
    const okB = ['18-24', '25-34', '35-44', '45-54', '55-64', '65plus'];
    const sx = Array.isArray(S.sex) ? S.sex.map(Number).filter((x: number) => x === 1 || x === 2) : [];
    let bd = (Array.isArray(S.bands) ? S.bands : []).filter((b: string) => okB.includes(b));
    if (bd.length >= okB.length) bd = [];
    return {
      title: String(outline?.title ?? '').slice(0, 140), brief: String(outline?.brief ?? '').slice(0, 800), goal: String(outline?.goal ?? '').slice(0, 300),
      sample: { sex: sx.length === 1 ? sx : [], bands: bd, region: normRegion(String(S.region ?? 'Πανελλαδικά').slice(0, 80)),
        n: Number(S.n) > 0 ? Math.min(5000, Math.round(Number(S.n))) : null, qualifier: S.qualifier ? String(S.qualifier).slice(0, 200) : null },
      blocks, found, kind: det.kind, numbered: Boolean(cb), rules, adds: (cb?.instructions ?? []).filter((l) => det.adds.indexOf(l) >= 0).concat(det.adds).filter((v, k, a) => a.indexOf(v) === k).slice(0, 5)
    };
  };
  if (cb) return meta(cb.blocks, cb.blocks.length);
  const items: { start: string; section: string | null }[] = Array.isArray(outline?.items) ? outline.items.filter((x: any) => x?.start) : [];
  if (!items.length) return { error: 'no_questions' as const };
  const { norm, map } = normWithMap(text);
  const pos: { at: number; section: string | null }[] = [];
  let from = 0;
  for (const it of items) {
    const words = normStr(String(it.start)).split(' ').filter(Boolean);
    let at = -1;
    for (const k of [6, 4, 3]) {
      if (words.length < Math.min(k, 2)) continue;
      const idx = norm.indexOf(words.slice(0, k).join(' '), from);
      if (idx >= 0) { at = idx; break; }
    }
    if (at >= 0) { pos.push({ at, section: it.section ?? null }); from = at + 1; }
  }
  if (!pos.length) return { error: 'no_questions' as const };
  const blocks = pos.map((p, i) => {
    const a = map[p.at] ?? 0;
    const b = i + 1 < pos.length ? (map[pos[i + 1].at] ?? text.length) : text.length;
    return { i, num: i + 1, section: p.section, text: text.slice(a, Math.min(b, a + 6000)).trim() };
  });
  return meta(blocks, items.length);
}
// Βήμα 1γ: «μισό» ερωτηματολόγιο — ο χρήστης ζήτησε να προστεθούν ερωτήσεις. Οι δικές του μένουν ΑΥΤΟΥΣΙΕΣ· το AI γράφει ΜΟΝΟ όσες ζητήθηκαν.
const COMPLETE_SYSTEM = `Είσαι σχεδιαστής ερωτηματολογίων. Ο χρήστης έχει ήδη ερωτήσεις (ΔΕΝ τις αγγίζεις) και ζήτησε να προστεθούν κάποιες.
Γράψε ΜΟΝΟ τις νέες ερωτήσεις που ζητά η οδηγία του (όσες λέει — αν δεν λέει αριθμό, 2-3), στο ύφος και τη γλώσσα των υπαρχουσών, χωρίς να επαναλαμβάνεις θέματα που ήδη καλύπτονται.
ΜΟΝΟ JSON: {"questions": [{"text": "...", "type": "single" | "multi" | "likert" | "binary" | "open" | "numeric", "options": [...] (για open/numeric: []), "unit": "€" ή null, "after": αριθμός της υπάρχουσας ερώτησης μετά την οποία μπαίνει ή null (= στο τέλος)}]}
likert = 5 διαβαθμίσεις από αρνητικό σε θετικό· binary = ["Ναι","Όχι"]· single/multi = 3-7 συγκεκριμένες επιλογές.`;
export async function completeQuestionnaire(brief: string, existing: { text: string; type: string; options?: string[] }[], adds: string[]) {
  const j = await llmJson(COMPLETE_SYSTEM, JSON.stringify({ topic: brief.slice(0, 800), instruction: adds.join(' · ').slice(0, 600), existing: existing.slice(0, 50).map((q, k) => ({ n: k + 1, text: q.text, type: q.type, options: (q.options ?? []).slice(0, 12) })) }),
    2500, 40000, 0.3, fx('import', MINI)).catch(() => null);
  const TYPES = ['single', 'multi', 'likert', 'binary', 'open', 'numeric'];
  return (Array.isArray(j?.questions) ? j.questions : []).slice(0, 10).filter((q: any) => q?.text && TYPES.includes(q.type)).map((q: any) => {
    const type = q.type as QType;
    const options = type === 'binary' ? ['Ναι', 'Όχι'] : type === 'open' || type === 'numeric' ? [] : (Array.isArray(q.options) ? q.options : []).map((o: any) => String(o).slice(0, 120)).filter(Boolean).slice(0, 12);
    return { text: String(q.text).slice(0, 400), type: (type === 'single' || type === 'multi' || type === 'likert') && options.length < 2 ? 'open' : type, options,
      unit: type === 'numeric' ? String(q.unit ?? '').slice(0, 12) || null : null, after: Number(q.after) > 0 ? Math.round(Number(q.after)) : null, added_by_ai: true };
  });
}

// Βήμα 1δ (Pro, προαιρετικό): «Βελτίωσε με AI» — ΠΡΟΤΑΣΕΙΣ ειδικού· τίποτα δεν αλλάζει χωρίς «Εφάρμοσε» από τον χρήστη
export const REVIEW_SYSTEM = `Είσαι έμπειρος ερευνητής αγοράς και ελέγχεις ερωτηματολόγιο ΠΡΙΝ βγει στο πεδίο.
Πρότεινε έως 8 ΣΥΓΚΕΚΡΙΜΕΝΕΣ βελτιώσεις, ΜΟΝΟ όπου υπάρχει πραγματικό μεθοδολογικό πρόβλημα:
- διπλή ερώτηση (ρωτά δύο πράγματα μαζί) → "split"
- καθοδηγητική / φορτισμένη / ασαφής διατύπωση, ασαφής χρονική περίοδος → "reword"
- επιλογές που λείπουν (π.χ. «Ποτέ», «Κανένα», «Άλλο», «Δεν γνωρίζω») ή επικαλύπτονται / ασύμμετρη κλίμακα → "options"
- επιλογές που λείπουν ενώ είναι ΒΑΣΙΚΕΣ στην ελληνική πραγματικότητα (π.χ. «τηλεφωνικό κέντρο» στα κανάλια) ή ονόματα εταιριών που ΔΕΝ υπάρχουν πια (συγχωνεύσεις/μετονομασίες — π.χ. WIND και Forthnet είναι πλέον Nova) → "options"
- λάθος είδος ερώτησης (π.χ. «όσα ισχύουν» ως μία επιλογή) → "type"
- κενό σε κάτι ΣΗΜΑΝΤΙΚΟ για τον στόχο της έρευνας (π.χ. τιμή, πρόθεση αγοράς) → "add" (το πολύ 2 τέτοιες)
ΜΗΝ προτείνεις αισθητικές/υφολογικές αλλαγές. Αν το ερωτηματολόγιο είναι καλό, δώσε λίγες ή καμία πρόταση.
Γλώσσα: ίδια με του ερωτηματολογίου· τα "title"/"why" στα ελληνικά, απλά, για μη ειδικό.
ΜΟΝΟ JSON: {"suggestions": [{"q": αριθμός ερώτησης (για "add": μετά από ποια, ή null = στο τέλος), "kind": "reword" | "options" | "type" | "split" | "add",
 "title": "τι αλλάζει σε λίγες λέξεις", "why": "μία πρόταση: γιατί βελτιώνει την έρευνα",
 "text": "νέα διατύπωση (reword· για split η 1η ερώτηση· για add η νέα)", "type": "single" | "multi" | "likert" | "binary" | "open" | "numeric" (αν αλλάζει / για add/split),
 "options": [ΟΛΕΣ οι επιλογές όπως θα είναι μετά την αλλαγή] , "second": {"text": "...", "type": "...", "options": [...]} (ΜΟΝΟ για split)}]}`;
export async function reviewQuestionnaire(brief: string, questions: { text: string; type: string; options?: string[]; rows?: string[] }[]) {
  const j = await llmJson(REVIEW_SYSTEM, JSON.stringify({ goal: brief.slice(0, 800), questions: questions.slice(0, 50).map((q, k) => ({ n: k + 1, text: q.text, type: q.type, options: (q.options ?? []).slice(0, 20), rows: q.rows?.slice(0, 20) })) }),
    3500, 50000, 0.2, fx('review', STRONG)).catch(() => null);
  const TYPES = ['single', 'multi', 'likert', 'binary', 'open', 'numeric'];
  const KINDS = ['reword', 'options', 'type', 'split', 'add'];
  const opts = (x: any, type?: string) => (type === 'binary' ? ['Ναι', 'Όχι'] : type === 'open' || type === 'numeric' ? [] : (Array.isArray(x) ? x : []).map((o: any) => String(o).slice(0, 160)).filter(Boolean).slice(0, 20));
  const N = questions.length;
  const out: any[] = [];
  for (const s of Array.isArray(j?.suggestions) ? j.suggestions : []) {
    if (!KINDS.includes(s?.kind) || !s?.title) continue;
    const q = Number(s.q) >= 1 && Number(s.q) <= N ? Math.round(Number(s.q)) : null;
    if (s.kind !== 'add' && !q) continue;
    const type = TYPES.includes(s.type) ? s.type : undefined;
    const item: any = { q, kind: s.kind, title: String(s.title).slice(0, 120), why: String(s.why ?? '').slice(0, 300), text: s.text ? String(s.text).slice(0, 400) : undefined, type, options: s.options || type ? opts(s.options, type) : undefined };
    if (s.kind === 'reword' && !item.text) continue;
    if (s.kind === 'options' && !(item.options?.length >= 2)) continue;
    if (s.kind === 'type' && !type) continue;
    if (s.kind === 'add' && (!item.text || !type)) continue;
    if (s.kind === 'add' && ['single', 'multi', 'likert'].includes(type!) && !(item.options?.length >= 2)) continue;
    if (s.kind === 'split') {
      const t2 = TYPES.includes(s.second?.type) ? s.second.type : type;
      if (!item.text || !s.second?.text) continue;
      item.second = { text: String(s.second.text).slice(0, 400), type: t2, options: opts(s.second.options, t2) };
    }
    out.push(item);
    if (out.length >= 8) break;
  }
  return out;
}

// Βήμα 1β: ανάλυση λίγων blocks (καλείται παράλληλα από τη σελίδα)
export async function parseBlocks(blocks: { i: number; num?: number | null; section: string | null; text: string }[], rules: Rule[] = []) {
  const j = await llmJson(PARSE_SYSTEM, JSON.stringify({ rules: rules.map((r) => r.raw), blocks: blocks.map((b) => ({ block: b.i, text: b.text })) }), 7000, 50000, 0, fx('import', MINI));
  const TYPES: QType[] = ['single', 'multi', 'likert', 'binary', 'grid', 'open', 'numeric', 'sum'];
  const sec = new Map(blocks.map((b) => [b.i, b.section]));
  const out: any[] = [];
  for (const q of Array.isArray(j?.questions) ? j.questions : []) {
    if (!q?.text) continue;
    const type: QType = TYPES.includes(q.type) ? q.type : 'single';
    let options = (Array.isArray(q.options) ? q.options : []).map((o: any) => String(o).slice(0, 240)).filter(Boolean).slice(0, 40);
    const rows = (Array.isArray(q.rows) ? q.rows : []).map((o: any) => String(o).slice(0, 240)).filter(Boolean).slice(0, 40);
    if (type === 'binary') options = ['Ναι', 'Όχι'];
    // πίνακας χωρίς κλίμακα στο κείμενο: η μόνη περίπτωση που μπαίνει τυπική κλίμακα (καταγράφεται στον έλεγχο)
    if (type === 'grid' && options.length < 3) options = ['Καθόλου', 'Λίγο', 'Μέτρια', 'Πολύ', 'Πάρα πολύ'];
    const fromPrev = Boolean(q.options_from_previous) && (type === 'single' || type === 'multi');
    if ((type === 'single' || type === 'multi') && options.length < 2 && !fromPrev) continue;
    if ((type === 'grid' || type === 'sum') && rows.length < 2) continue;
    const bi = Number(q.block);
    out.push({
      block: Number.isFinite(bi) ? bi : blocks[0]?.i ?? 0,
      text: String(q.text).slice(0, 600), type, purpose: '',
      options: type === 'open' || type === 'numeric' || type === 'sum' ? [] : options,
      rows: type === 'grid' || type === 'sum' ? rows : undefined,
      unit: type === 'numeric' ? String(q.unit ?? '').slice(0, 12) || null : null,
      max_choices: type === 'multi' && Number(q.max_choices) > 0 ? Number(q.max_choices) : null,
      base: q.base ? String(q.base).slice(0, 160) : null,
      stimulus: q.stimulus ? String(q.stimulus).slice(0, 1200) : null,
      screener: Boolean(q.screener),
      section: sec.get(bi) ?? null,
      link_var: null, web: false,
      funnel_stage: ['interest', 'intent', 'purchase'].includes(q.funnel_stage) ? q.funnel_stage : null,
      options_from_previous: fromPrev || undefined
    });
  }
  // ο ΚΩΔΙΚΑΣ ελέγχει κάθε ερώτηση με το πρωτότυπο και διορθώνει (με καταγραφή — τίποτα σιωπηλά)
  const merged = mergeGrids(out, blocks);
  const issues: Issue[] = [];
  const final: any[] = [];
  for (const b of blocks) {
    const mine = merged.filter((q) => q.block === b.i);
    const maxdiff = mine.some((q) => /πόσο θα αύξανε το ενδιαφέρον/.test(String(q.text)));
    const r = checkBlock({ i: b.i, num: b.num ?? null, section: b.section, text: b.text }, mine, rules);
    if (maxdiff) issues.push({ block: b.i, num: b.num ?? null, kind: 'converted', note: 'MaxDiff → πίνακας «πόσο αυξάνει το ενδιαφέρον» (το MaxDiff προσομοιώνεται έτσι)' });
    issues.push(...r.issues);
    for (const q of r.questions) final.push({
      ...q, block: b.i, purpose: q.purpose ?? '', section: q.section ?? b.section, screener: Boolean(q.screener), link_var: null, web: false,
      unit: q.type === 'numeric' ? (q.unit ?? (/€|ευρ/i.test(b.text) ? '€' : null)) : null,
      rows: q.type === 'grid' || q.type === 'sum' ? q.rows : undefined, options: q.type === 'open' || q.type === 'numeric' || q.type === 'sum' ? [] : q.options
    });
  }
  return { ok: Boolean(j), questions: final, issues };
}

const dashHead = (t: string) => { const d = t.split(/\s[—–-]\s/); return d.length > 1 ? d[0] : null; };
const DK = /δεν\s+(γνωρ|ξερ|ξέρ|εφαρμ|απαντ|θυμ)/i;
const SCALE5 = ['Καθόλου', 'Λίγο', 'Μέτρια', 'Πολύ', 'Πάρα πολύ'];

// Ο κώδικας (όχι το AI) εξασφαλίζει τη σωστή δομή:
// 1) ≥3 ερωτήσεις του ίδιου block με ΙΔΙΑ κλίμακα → ένας πίνακας (grid)
// 2) MaxDiff/Best-Worst → πίνακας «πόσο αυξάνει το ενδιαφέρον»
function mergeGrids(qs: any[], blocks: { i: number; text: string }[]) {
  const byBlock = new Map<number, any[]>();
  for (const q of qs) { if (!byBlock.has(q.block)) byBlock.set(q.block, []); byBlock.get(q.block)!.push(q); }
  const out: any[] = [];
  for (const [bi, list] of Array.from(byBlock.entries()).sort((a, b) => a[0] - b[0])) {
    const raw = blocks.find((b) => b.i === bi)?.text ?? '';
    if (/max\s*diff|best\s*\/\s*worst/i.test(raw)) {
      const src = [...list].sort((a, b) => (b.options?.length ?? 0) - (a.options?.length ?? 0))[0];
      const rows = (src?.rows?.length ? src.rows : src?.options ?? []).filter((o: string) => !DK.test(o)).slice(0, 20);
      if (rows.length >= 3) {
        const head = raw.split('\n')[0].replace(/^\s*[A-Za-zΑ-Ωα-ω]{0,3}\d+[.)]\s*/, '').trim();
        out.push({ ...src, type: 'grid', rows, options: SCALE5, text: (head || src.text).slice(0, 400) + ' (πόσο θα αύξανε το ενδιαφέρον σας καθένα)', max_choices: null });
        continue;
      }
    }
    const cand = list.filter((q) => (q.type === 'single' || q.type === 'likert') && !q.screener);
    const key = (q: any) => (q.options ?? []).filter((o: string) => !DK.test(o)).join('|');
    const groups = new Map<string, any[]>();
    for (const q of cand) { const k = key(q); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(q); }
    const merged = new Set<any>();
    const gridsHere: any[] = [];
    for (const [k, g] of Array.from(groups.entries())) {
      const opts = k.split('|').filter(Boolean);
      if (g.length < 3 || opts.length < 3 || opts.length > 7) continue;
      const texts = g.map((q) => String(q.text).trim());
      // κοινό πρόθεμα που μοιράζονται οι περισσότερες (≥70%) — μία «περίεργη» γραμμή δεν το χαλάει
      const need = Math.ceil(texts.length * 0.7);
      let pre = '';
      const words = texts[0].split(' ');
      for (let k = 1; k <= words.length; k++) {
        const cand = words.slice(0, k).join(' ');
        if (texts.filter((t) => t.startsWith(cand)).length >= need) pre = cand; else break;
      }
      const clean = (x: string) => { const y = x.replace(/^[\s:,;—–-]+/, '').replace(/[;?;.]+$/, '').trim(); return y ? y.charAt(0).toUpperCase() + y.slice(1) : y; };
      const rows = texts.map((t) => {
        const dash = t.split(/\s[—–-]\s/); if (dash.length > 1) return clean(dash[dash.length - 1]);
        const m = t.match(/(?:ως προς|σχετικά με|για το χαρακτηριστικό|για την|για τον|για το)\s+(.+)$/i);
        if (pre.length > 15 && t.startsWith(pre)) return clean(t.slice(pre.length));
        if (m) return clean(m[1]);
        return clean(t).slice(0, 90);
      });
      const head = (dashHead(texts[0]) ?? (pre.length > 15 ? pre.replace(/\s+(ως προς|για το χαρακτηριστικό|για το|για την|για τον)$/i, '') : texts[0])).replace(/[\s:,—–-]+$/, '').trim();
      g.forEach((q) => merged.add(q));
      gridsHere.push({ ...g[0], type: 'grid', text: head || g[0].text, rows: rows.slice(0, 20), options: opts });
    }
    let placed = false;
    for (const q of list) {
      if (merged.has(q)) { if (!placed) { out.push(...gridsHere); placed = true; } continue; }
      out.push(q);
    }
  }
  return out;
}

// ---------- 2) Έναρξη: κοινά anchors για όλη την έρευνα ----------

export const PROFILE_SYSTEM = `Είσαι αναλυτής αγοράς για την Ελλάδα. Για το κοινό-στόχο και το θέμα της έρευνας, γράψε 8-12 σύντομα ΠΟΣΟΤΙΚΑ χαρακτηριστικά του κοινού (ρεαλιστικές εκτιμήσεις με δεκαδικά), που θα κρατήσουν ΣΥΝΕΠΕΙΑ ανάμεσα σε πολλές ερωτήσεις. Π.χ. «Περίπου 41.3% έχει βαμμένα μαλλιά», «Το 62.8% αγοράζει κυρίως από σούπερ μάρκετ». Λάβε υπόψη τα measured (πραγματικά δεδομένα του δείγματος) και το δημογραφικό προφίλ. ΜΟΝΟ JSON: {"facts": ["...", "..."]}`;

export async function deepStart(input: { brief: string; goal?: string; questions: SurveyQ[]; sample: Sample; qualifier?: string | null; web_exclude?: string[]; no_library?: boolean; search_budget?: number }) {
  const sample = input.sample;
  const years: [number, number] = sample.years ?? [2015, 2025];
  const ageGroups = bandsToGroups(sample.bands);
  const rr = await resolveRegionFull(sample);
  const base = { age: ageGroups, sex: sample.sex, urban: rr.urban, years };
  const n = Math.min(Math.max(sample.n || 1000, 100), 5000);
  const seed = (Date.now() % 2147483647) >>> 0;
  const measured: any[] = [];
  for (const v of ['bills', 'economy', 'dem_sat_gr']) {
    const r: any = ask({ var: v, ...base, sample: { n, seed } });
    if (r.status === 'ok') measured.push({ what: r.label, value_pct: r.value });
  }
  // Βιβλιοθήκη → για ΟΣΕΣ ερωτήσεις δεν καλύπτει: σκάλα αναζήτησης (Ελλάδα → όμοιες χώρες → ΕΕ → κόσμος) + προσαρμογή + μνήμη
  const qsAll = input.questions.filter((q) => !q.screener);
  const libLad = (async () => {
    const lib = input.no_library ? { lines: [] as string[], used: [] as string[], covered: [] as string[] }
      : await libraryContext({ brief: input.brief, questions: qsAll.map((q) => ({ id: q.id, text: q.text, options: q.options })), exclude: input.web_exclude ?? [], as_of: sample.as_of ?? null });
    const lad = await ladderFor({ brief: input.brief, questions: qsAll.map((q) => ({ id: q.id, text: q.text, options: q.options, type: q.type })), covered: lib.covered,
      exclude: input.web_exclude ?? [], as_of: sample.as_of ?? null, max: 10, budgetMs: 36000, newSearches: input.search_budget }).catch(() => ({ lines: [] as string[], internal: [], trace: ['σφάλμα'] }));
    return { lib, lad };
  })();
  const [libLadR, prof, off, ctx] = await Promise.all([
    libLad,
    llmJson(PROFILE_SYSTEM, JSON.stringify({
      brief: input.brief, goal: input.goal ?? null, qualifier: input.qualifier ?? null, measured,
      sample: { ages: sample.bands?.length ? sample.bands.map((b) => AGE_BAND_LABELS[b as AgeBand]) : 'όλες', sex: sample.sex?.length === 1 ? (sample.sex[0] === 1 ? 'άνδρες' : 'γυναίκες') : 'όλα', region: sample.region ?? 'Πανελλαδικά', region_note: rr.note }
    }), 1200, 20000, 0, fx('profile', MINI)), // θερμοκρασία 0: ίδιο brief → ίδιο προφίλ κοινού (λιγότερος θόρυβος)
    // Σύντηξη: επίσημα ελληνικά στατιστικά, προσαρμοσμένα στο δείγμα
    officialAnchors(input.brief, input.questions.filter((q) => !q.screener), { age: ageGroups, sex: sample.sex, urban: rr.urban, years }, { audience: sample.audience ?? input.qualifier ?? null }).catch(() => ({ lines: [] as string[], used: [] as string[] })),
    // Πλαίσιο αγοράς: τιμές, δαπάνη, εισόδημα, λιανική (επίσημα νούμερα)
    sample.as_of ? Promise.resolve({ card: null, lines: [] as string[] }) : marketContext(input.brief, sample.region).catch(() => ({ card: null, lines: [] as string[] }))
  ]);
  const lib = libLadR.lib, lad = libLadR.lad;
  const published: string[] = [];
  published.push(...lib.lines, ...lad.lines, ...off.lines, ...ctx.lines);
  const facts: string[] = Array.isArray(prof?.facts) ? prof.facts.slice(0, 12).map((x: any) => String(x).slice(0, 200)) : [];
  for (let i = 0; i < facts.length; i++) facts[i] = `(εκτίμηση μοντέλου) ${facts[i]}`;
  if (input.qualifier) facts.unshift(`Κριτήριο συμμετοχής: ${input.qualifier}${sample.audience_share ? ` (≈${sample.audience_share}% των ενηλίκων)` : ''} — ΟΛΑ τα ποσοστά αφορούν ΜΟΝΟ αυτή την ομάδα`);
  if (sample.as_of) facts.unshift(`Περίοδος έρευνας: ${sample.as_of}`);
  const groups = ageGroups?.length ? ageGroups : [1, 2, 3, 4];
  const sampleBlock = {
    n, margin_of_error: marginOfError(n),
    ages: (sample.bands ?? []).map((b) => AGE_BAND_LABELS[b as AgeBand]),
    sex: sample.sex?.length === 1 ? (sample.sex[0] === 1 ? 'Άνδρες' : 'Γυναίκες') : 'Όλα τα φύλα',
    region: sample.region || 'Πανελλαδικά', region_note: rr.note, years,
    band_note: (sample.bands ?? []).length ? 'Οι έρευνες μετρούν τις ομάδες <25 / 25–39 / 40–54 / 55+. Οι ζώνες που διάλεξες πατούν στις κοντινότερες ομάδες.' : null,
    qualifier: input.qualifier ?? null, audience: sample.audience ?? input.qualifier ?? null, audience_share: sample.audience_share ?? null, as_of: sample.as_of ?? null
  };
  // τεκμηρίωση ανά ερώτηση (πραγματικό στήριγμα, όχι αυτοαξιολόγηση): κρατιέται στο job για όλα τα κομμάτια
  const evidence: Record<string, Ev> = evidenceMap(qsAll, lib, lad, Boolean(sample.audience || input.qualifier));
  return { published, facts, sampleBlock, ageGroups: groups.map((g) => AGE_GROUP_LABELS[g]), marketCard: ctx.card, libUsed: lib.used, evidence, ladder: { internal: lad.internal, trace: lad.trace }, officialUsed: off.used }; // officialUsed: για επώνυμες πηγές (D-034)
}

// ---------- 3) Ένα κομμάτι ερωτήσεων ----------

export const EXT_SYSTEM = `Είσαι το στατιστικό μοντέλο εκτίμησης του Hyperadar. Παράγεις ΣΥΝΘΕΤΙΚΕΣ ΕΚΤΙΜΗΣΕΙΣ για ερωτήσεις έρευνας στην Ελλάδα, δεμένες στα anchors (measured = πραγματικά δεδομένα του δείγματος, published, population_profile = χαρακτηριστικά του κοινού που ΤΗΡΕΙΣ με συνέπεια, sample_profile). Το whole_questionnaire δείχνει όλη την έρευνα — οι απαντήσεις σου πρέπει να δένουν με τις υπόλοιπες.
ΜΟΝΟ JSON: {"estimates": [για ΚΑΘΕ ερώτηση με τη σειρά:
 {"id": "...",
  ΑΝ type=multi: "pct": [ποσοστό ερωτώμενων που επιλέγει ΚΑΘΕ επιλογή, 0-100 ανεξάρτητα — ΔΕΝ αθροίζουν 100· αποκλειστικές επιλογές όπως «Κανένα» μικρές· αν max_choices, ο μέσος αριθμός επιλογών ≤ max_choices],
  ΑΝ type=grid: "rows": [για ΚΑΘΕ γραμμή με τη σειρά, κατανομή στην κλίμακα (ίδια σειρά με options), άθροισμα 100] — οι γραμμές να ΔΙΑΦΕΡΟΥΝ ρεαλιστικά μεταξύ τους,
  ΑΝ type=open: "themes": [4-7 θέματα που θα ανέφεραν αυθόρμητα: {"theme": "σύντομη ετικέτα", "pct": % ερωτώμενων που το αναφέρει, "quotes": ["2 σύντομες ΣΥΝΘΕΤΙΚΕΣ απαντήσεις σε πρώτο πρόσωπο, καθημερινά ελληνικά"]}], "none_pct": % που δεν θα ανέφερε τίποτα/«δεν ξέρω» — για αυθόρμητη αναφορά μάρκας, τα θέματα είναι ΠΡΑΓΜΑΤΙΚΕΣ μάρκες της ελληνικής αγοράς,
  ΑΝ type=numeric: "median", "p25", "p75" (αριθμοί στη μονάδα unit), "buckets": [4-6 διαστήματα {"label": "π.χ. 3–5 €", "pct"} με άθροισμα 100],
  ΑΝ type=sum: "shares": [ΜΕΣΟ ποσοστό για ΚΑΘΕ γραμμή (rows), ίδια σειρά, άθροισμα 100], "zero": [% ερωτώμενων που δίνουν 0% σε ΚΑΘΕ γραμμή] (π.χ. πολλοί δεν αγοράζουν καθόλου online → υψηλό zero),
  "confidence": "μέτρια" | "χαμηλή",
  "rationale": "μία σύντομη πρόταση: σε τι στηρίχθηκε"}]}
ΒΑΣΗ: αν υπάρχει «Κριτήριο συμμετοχής» (π.χ. «χρήστες AI», «όσοι πίνουν αλκοόλ»), ΟΛΑ τα ποσοστά αφορούν ΜΟΝΟ αυτή την ομάδα — όχι τον γενικό πληθυσμό· τα επίσημα στατιστικά/measured αφορούν τον γενικό πληθυσμό και χρησιμοποιούνται μόνο ως πλαίσιο. Αν δίνεται «Περίοδος έρευνας», απάντησε όπως θα απαντούσε ο κόσμος ΤΟΤΕ.
ΚΑΝΟΝΕΣ: ΕΙΛΙΚΡΙΝΕΙΑ — «μετρημένα» είναι ΜΟΝΟ τα measured του δείγματος· τα χαρακτηριστικά του κοινού (population_profile) είναι ΕΚΤΙΜΗΣΕΙΣ του μοντέλου και ΠΟΤΕ δεν τα λες «μετρημένα» ή «μέτρηση». Στο rationale ΜΟΝΟ ελληνικά — ΠΟΤΕ αγγλικοί όροι (measured, anchors, published, profile)· γράψε «το προφίλ του δείγματος», «δημοσιευμένα στοιχεία», «χαρακτηριστικά του κοινού» — τη λέξη «μετρημένα» ΜΟΝΟ αν η ερώτηση μετράει ΑΚΡΙΒΩΣ ό,τι μετράει κάποιο measured. Ρεαλισμός· ΠΑΝΤΑ δεκαδικά (π.χ. 23.4), ΟΧΙ στρογγυλά πολλαπλάσια του 5, ΟΧΙ ομοιόμορφες κατανομές· τιμές σε € συμβατές με την ελληνική αγορά και την οικονομική πίεση που δείχνουν τα measured.
Όσα published ξεκινούν με [ΕΠΙΣΗΜΟ ΣΤΑΤΙΣΤΙΚΟ ΕΛΛΑΔΑΣ] είναι πραγματικά επίσημα ποσοστά για την Ελλάδα, ήδη προσαρμοσμένα στο δείγμα: όπου μια ερώτηση μετράει την ίδια συμπεριφορά, η εκτίμηση πρέπει να συμφωνεί μαζί τους· στο rationale γράψε «επίσημα στατιστικά για την Ελλάδα», χωρίς όνομα πηγής. Όσα ξεκινούν με [ΕΚΤΙΜΗΣΗ ΓΙΑ ΤΗΝ ΕΛΛΑΔΑ] βγαίνουν από χώρες με παρόμοιο προφίλ (η Ελλάδα δεν μετρήθηκε): χρησιμοποίησέ τα ως βάση με λίγο μεγαλύτερη ελευθερία· στο rationale γράψε «ευρωπαϊκά στατιστικά». Όσα ξεκινούν με [ΠΛΑΙΣΙΟ ΑΓΟΡΑΣ] είναι επίσημα νούμερα για τιμές, δαπάνη νοικοκυριών, εισόδημα και λιανική: σέβασέ τα (π.χ. μεγάλη άνοδος τιμών στην κατηγορία → περισσότερη ευαισθησία στην τιμή· χαμηλότερο εισόδημα στην περιοχή → φθηνότερες επιλογές)· στο rationale γράψε «στοιχεία της αγοράς».`;

const r1 = (v: number) => Math.round(v * 10) / 10;
// Γραμμές πίνακα: δεχόμαστε [[..],[..]] ή [{row, distribution}] ή {"γραμμή": [..]}
function rowsOf(e: any, q: SurveyQ): (number[] | null)[] {
  const rows = q.rows ?? [];
  const src = e?.rows ?? e?.grid ?? e?.distribution;
  const asArr = (v: any) => (Array.isArray(v) ? v : Array.isArray(v?.distribution) ? v.distribution : Array.isArray(v?.values) ? v.values : Array.isArray(v?.pct) ? v.pct : null);
  if (Array.isArray(src)) return rows.map((_, i) => asArr(src[i]));
  if (src && typeof src === 'object') return rows.map((r) => asArr(src[r]) ?? asArr(Object.entries(src).find(([k]) => k.trim().toLowerCase() === r.trim().toLowerCase())?.[1]));
  return rows.map(() => null);
}
const deJargon = (t: string) => t.replace(/\bmeasured\b/gi, 'μετρημένα δεδομένα').replace(/\banchors?\b/gi, 'στοιχεία αναφοράς').replace(/\bpublished\b/gi, 'δημοσιευμένα στοιχεία').replace(/population[_ ]profile/gi, 'χαρακτηριστικά του κοινού').replace(/sample[_ ]profile/gi, 'προφίλ δείγματος');
const hashStr = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

export async function deepChunk(job: { brief: string; goal?: string; sample: Sample; published: string[]; facts: string[]; context: string[]; exclude?: string[]; lib_used?: string[]; no_library?: boolean; evidence?: Record<string, Ev> }, questions: SurveyQ[], opt: { est_model?: string } = {}) {
  const basic = questions.filter((q) => BASIC.includes(q.type));
  const ext = questions.filter((q) => !BASIC.includes(q.type));
  const salt = (Date.now() % 100000).toString();
  const t0 = Date.now();

  const extPayload = (list: SurveyQ[]) => JSON.stringify({
    brief: job.brief, goal: job.goal ?? null,
    anchors: { published: job.published, population_profile: job.facts, sample_profile: { ages: job.sample.bands?.length ? job.sample.bands : 'όλες', sex: job.sample.sex?.length === 1 ? (job.sample.sex[0] === 1 ? 'άνδρες' : 'γυναίκες') : 'όλα', region: job.sample.region ?? 'Πανελλαδικά' } },
    whole_questionnaire: job.context,
    questions: list.map((q) => ({ id: q.id, type: q.type, text: q.text, options: q.options, rows: q.rows, unit: q.unit, max_choices: q.max_choices, base: q.base, concept: q.stimulus }))
  });
  const callExt = async (list: SurveyQ[]) => {
    const j = await llmJsonEnsemble(EXT_SYSTEM + '\n' + CALIBRATION, extPayload(list), list.some((q) => q.type === 'grid') ? 7000 : 5000, 50000, 0.1, fx('estimate', opt.est_model || MINI)); // χαμηλή «τυχαιότητα»: ίδιο ερωτηματολόγιο → σχεδόν ίδια αποτελέσματα
    return Array.isArray(j?.estimates) ? j.estimates : [];
  };
  // Μεγάλοι πίνακες: σπάνε σε κομμάτια έως 8 γραμμών που απαντιούνται παράλληλα και ενώνονται
  const bigGrids = ext.filter((q) => q.type === 'grid' && (q.rows?.length ?? 0) > 6);
  const restExt = ext.filter((q) => !bigGrids.includes(q));
  const parts: { q: SurveyQ; part: SurveyQ }[] = [];
  for (const g of bigGrids) {
    const rows = g.rows ?? [];
    const k = Math.ceil(rows.length / 8);
    const size = Math.ceil(rows.length / k);
    for (let i = 0; i < k; i++) parts.push({ q: g, part: { ...g, id: `${g.id}#${i}`, rows: rows.slice(i * size, (i + 1) * size) } });
  }
  const extGroups: SurveyQ[][] = [...parts.map((p) => [p.part]), ...(restExt.length ? [restExt] : [])];

  const [basicRun, extLists] = await Promise.all([
    basic.length
      ? runSurvey({ brief: job.brief, goal: job.goal, questions: basic, sample: job.sample, published_override: job.published, population_profile: job.facts, context_questions: job.context, est_model: opt.est_model })
      : Promise.resolve(null),
    Promise.all(extGroups.map(callExt))
  ]);
  const flat: any[] = extLists.flat();
  // ένωση κομματιών πίνακα → μία εκτίμηση
  const joinGrid = (g: SurveyQ, list: any[]) => {
    const ps = parts.filter((p) => p.q === g);
    const rows: any[] = []; let conf = 'μέτρια'; let why = '';
    for (const p of ps) {
      const e = list.find((x: any) => String(x?.id) === p.part.id);
      const rr = e ? rowsOf(e, p.part) : (p.part.rows ?? []).map(() => null);
      rows.push(...rr);
      if (e?.confidence !== 'μέτρια') conf = 'χαμηλή';
      if (!why && e?.rationale) why = e.rationale;
    }
    return { id: g.id, rows, confidence: conf, rationale: why };
  };
  const extJ = { estimates: [...flat.filter((x: any) => !String(x?.id ?? '').includes('#')), ...bigGrids.map((g) => joinGrid(g, flat))] };
  // Δεύτερη προσπάθεια για (κομμάτια) πινάκων που δεν ήρθαν σωστά
  const partOk = (p: { part: SurveyQ }) => { const e = flat.find((x: any) => String(x?.id) === p.part.id); return e && rowsOf(e, p.part).filter(Boolean).length >= Math.max(1, (p.part.rows?.length ?? 0) - 1); };
  const badParts = parts.filter((p) => !partOk(p));
  if (badParts.length && Date.now() - t0 < 25000) {
    const again = (await Promise.all(badParts.map((p) => callExt([p.part])))).flat();
    flat.push(...again.filter((x: any) => x?.id));
    for (const g of bigGrids) {
      if (!badParts.some((p) => p.q === g)) continue;
      const fixed = joinGrid(g, [...again, ...flat]);
      extJ.estimates = extJ.estimates.filter((x: any) => String(x?.id) !== g.id).concat(fixed);
    }
  }

  const byId = new Map<string, any>();
  for (const r of basicRun?.results ?? []) byId.set(r.id, r);
  const est = new Map<string, any>();
  for (const e of extJ?.estimates ?? []) if (e?.id) est.set(String(e.id), e);
  const used = new Set<string>();

  for (const q of ext) {
    const e = est.get(q.id);
    const conf = e?.confidence === 'μέτρια' ? 'μέτρια' : 'χαμηλή';
    const common = { ...q, kind: 'estimate', confidence: conf, rationale: honestWhy(deJargon(String(e?.rationale ?? '')), 'estimate').slice(0, 220), source_label: `Μοντέλο Hyperadar · ${conf === 'μέτρια' ? 'τεκμηριωμένο' : 'κατευθυντικό'}` };
    const hyp = { ...q, kind: 'hypothesis', source_label: 'Προτείνεται μέτρηση πεδίου', note: 'Η ερώτηση αυτή πάει πέρα από όσα καλύπτουν τα δεδομένα μας — τη σημειώνουμε για μέτρηση με πραγματικούς ερωτώμενους, αντί να δώσουμε νούμερο χωρίς βάση.' };
    if (!e) { byId.set(q.id, hyp); continue; }

    if (q.type === 'multi' && Array.isArray(e.pct)) {
      const final = q.options.map((_, k) => {
        const v = Math.min(99.5, Math.max(0.3, Number(e.pct[k]) || 0));
        if (Math.abs(v - Math.round(v / 5) * 5) >= 0.05) return r1(v);
        const h = hashStr(q.id + ':' + k + ':' + salt);
        return r1(Math.max(0.3, v + ((h % 41) - 20) / 10 * Math.min(1, 0.3 + v / 30)));
      });
      // όριο επιλογών («έως Ν»): ο μέσος αριθμός επιλογών δεν ξεπερνά το 80% του ορίου
      const mc = Number(q.max_choices) || (/έως\s*(\d)\s*(απαντ|επιλογ)/i.exec(q.text)?.[1] ? Number(/έως\s*(\d)\s*(απαντ|επιλογ)/i.exec(q.text)![1]) : 0);
      const tot0 = final.reduce((a, b) => a + b, 0);
      if (mc > 0 && tot0 > mc * 80) { const f = (mc * 80) / tot0; for (let k = 0; k < final.length; k++) final[k] = r1(Math.max(0.3, final[k] * f)); }
      const dist = q.options.map((label, k) => ({ label, pct: final[k] }));
      const top = [...dist].sort((a, b) => b.pct - a.pct)[0];
      const avg = r1(final.reduce((a, b) => a + b, 0) / 100);
      byId.set(q.id, { ...common, distribution: dist, kpi: { label: 'Συχνότερη απάντηση', value: top.pct, note: top.label }, multi_avg: avg,
        summary: `πολλαπλές: ${[...dist].sort((a, b) => b.pct - a.pct).slice(0, 6).map((d) => `${d.label} ${d.pct}%`).join(', ')}` });
    } else if (q.type === 'grid' && q.rows?.length) {
      const rr = rowsOf(e, q);
      const rows = q.rows.map((row, i) => {
        const arr = Array.isArray(rr[i]) ? rr[i].slice(0, q.options.length) : null;
        if (!arr || arr.length < 2) return null;
        while (arr.length < q.options.length) arr.push(0);
        const v = arr.map((x: any) => Math.max(0, Number(x) || 0));
        const s = v.reduce((a: number, b: number) => a + b, 0);
        if (!s) return null;
        const pct = realism(v.map((x: number) => (x / s) * 100), q.id + row + salt, used);
        const dist = q.options.map((label, k) => ({ label, pct: pct[k] }));
        const ord = scaleOrder(q.options);
        const t2b = top2Of(dist);
        const sub = ord.reduce((a: number, k: number) => a + pct[k], 0) || 1;
        const mean = Math.round((ord.reduce((a: number, k: number, r: number) => a + pct[k] * (r + 1), 0) / sub) * 100) / 100;
        return { row, dist, t2b, mean };
      }).filter(Boolean) as { row: string; dist: any[]; t2b: number; mean: number }[];
      if (rows.length < 2) { byId.set(q.id, hyp); continue; }
      const best = [...rows].sort((a, b) => b.t2b - a.t2b)[0];
      byId.set(q.id, { ...common, grid: rows, kpi: { label: 'Υψηλότερο', value: best.t2b, note: best.row },
        summary: `top-2-box ανά γραμμή: ${[...rows].sort((a, b) => b.t2b - a.t2b).map((r) => `${r.row} ${r.t2b}% (μ.ό. ${r.mean})`).join(', ')}` });
    } else if (q.type === 'sum' && q.rows?.length && Array.isArray(e.shares)) {
      const raw = q.rows.map((_, k) => Math.max(0, Number(e.shares[k]) || 0));
      const sm = raw.reduce((a, b) => a + b, 0);
      if (!sm) { byId.set(q.id, hyp); continue; }
      const sh = realism(raw.map((x) => (x / sm) * 100), q.id + salt, used);
      const zero = q.rows.map((_, k) => r1(Math.min(95, Math.max(0, Number(e.zero?.[k]) || 0))));
      const shares = q.rows.map((row, k) => ({ row, pct: sh[k], zero: zero[k] }));
      const top = [...shares].sort((a, b) => b.pct - a.pct)[0];
      byId.set(q.id, { ...common, shares, kpi: { label: 'Μεγαλύτερο μερίδιο', value: top.pct, note: top.row },
        summary: `μοιρασιά 100%: ${shares.map((x) => `${x.row} ${x.pct}% (0% δίνει το ${x.zero}%)`).join(', ')}` });
    } else if (q.type === 'open' && Array.isArray(e.themes)) {
      const themes = e.themes.slice(0, 7).map((t: any) => ({
        theme: String(t?.theme ?? '').slice(0, 80),
        pct: r1(Math.min(95, Math.max(0.5, Number(t?.pct) || 0))),
        quotes: (Array.isArray(t?.quotes) ? t.quotes : []).slice(0, 2).map((x: any) => String(x).slice(0, 180))
      })).filter((t: any) => t.theme).sort((a: any, b: any) => b.pct - a.pct);
      if (!themes.length) { byId.set(q.id, hyp); continue; }
      const none = r1(Math.min(90, Math.max(0, Number(e.none_pct) || 0)));
      byId.set(q.id, { ...common, themes, none_pct: none, kpi: { label: 'Κυρίαρχο θέμα', value: themes[0].pct, note: themes[0].theme },
        summary: `ανοιχτή — θέματα: ${themes.map((t: any) => `${t.theme} ${t.pct}%`).join(', ')}; τίποτα/δεν ξέρω ${none}%` });
    } else if (q.type === 'numeric' && e.median != null) {
      let p25 = Number(e.p25), med = Number(e.median), p75 = Number(e.p75);
      if (![p25, med, p75].every(Number.isFinite)) { byId.set(q.id, hyp); continue; }
      [p25, med, p75] = [p25, med, p75].sort((a, b) => a - b);
      const rd = (x: number) => (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 100) / 100);
      let buckets = (Array.isArray(e.buckets) ? e.buckets : []).slice(0, 7).map((b: any) => ({ label: String(b?.label ?? '').slice(0, 40), pct: Math.max(0, Number(b?.pct) || 0) })).filter((b: any) => b.label);
      const bs = buckets.reduce((a: number, b: any) => a + b.pct, 0);
      if (bs > 0) { const v = realism(buckets.map((b: any) => (b.pct / bs) * 100), q.id + salt, used); buckets = buckets.map((b: any, k: number) => ({ ...b, pct: v[k] })); }
      // μία πηγή αλήθειας: διάμεσος και μεσαίο 50% ΥΠΟΛΟΓΙΖΟΝΤΑΙ από την κατανομή (όχι χωριστή εκτίμηση του AI)
      const fromB = buckets.length >= 2 ? numericFromBuckets(buckets) : null;
      if (fromB) { p25 = fromB.p25; med = fromB.median; p75 = fromB.p75; }
      const unit = q.unit || '';
      byId.set(q.id, { ...common, numeric: { median: rd(med), p25: rd(p25), p75: rd(p75), unit }, distribution: buckets.length >= 2 ? buckets : null,
        kpi: { label: 'Διάμεση τιμή', value: rd(med), unit, note: `μεσαίο 50%: ${rd(p25)}–${rd(p75)} ${unit}` },
        summary: `αριθμητική: διάμεσος ${rd(med)} ${unit}, μεσαίο 50% ${rd(p25)}–${rd(p75)} ${unit}` });
    } else byId.set(q.id, hyp);
  }
  // τεκμηρίωση: από το job (ίδια για όλα τα κομμάτια)· ό,τι κουμπώσει παρακάτω σε επίσημο/βιβλιοθήκη γίνεται τεκμηριωμένο
  applyEvidence(Array.from(byId.values()), job.evidence ?? {});
  // κούμπωμα σε επίσημα στατιστικά — μόνο για γενικό πληθυσμό (τα επίσημα δεν αφορούν υποομάδες)
  if (!job.sample.audience) await snapOfficial(Array.from(byId.values()), job.published ?? [], opt.est_model).catch(() => 0);
  // κούμπωμα σε δημοσιευμένη μέτρηση ΜΟΝΟ στο ακριβώς ίδιο (ερώτηση + κοινό) — καταγράφεται
  const libSnaps = job.no_library ? [] : await snapLibrary(Array.from(byId.values()), { audience: job.sample.audience ?? null, exclude: job.exclude ?? [], as_of: job.sample.as_of ?? null, prefer: job.lib_used ?? [] }, opt.est_model);
  logSnaps(job.brief, libSnaps).catch(() => {});

  return {
    lib_snaps: libSnaps,
    results: questions.map((q) => {
      const r = byId.get(q.id);
      if (!r) return { ...q, kind: 'hypothesis', source_label: 'Προτείνεται μέτρηση πεδίου', note: 'Δεν στάθηκε δυνατή αξιόπιστη εκτίμηση εδώ.' };
      // διατήρησε τα πεδία της βαθιάς έρευνας (ενότητα, βάση, concept) και στα βασικά
      return { ...r, rationale: r.rationale ? honestWhy(deJargon(String(r.rationale)), r.kind) : r.rationale, section: q.section ?? null, base: q.base ?? null, stimulus: q.stimulus ?? null, id: q.id };
    })
  };
}

// ---------- 4) Ολοκλήρωση ----------

export async function deepFinalize(results: any[], groupLabels: string[], publishedCount: number, o: { brief: string; n?: number | null; sample?: any; import_check?: any; budgetMs?: number }) {
  // Έλεγχος ποιότητας σε ΟΛΗ την έρευνα (μαθηματικά + συνέπεια ανάμεσα σε ερωτήσεις) — διορθώνει τα αποτελέσματα πριν τα γραφήματα
  const qc = await deepQC(results, o);
  return { ...assembleFinal(results, groupLabels, publishedCount), qc_internal: qc };
}
// Φάση 4 (ουρά): ο έλεγχος ποιότητας και η «συναρμολόγηση» είναι χωριστά βήματα, ώστε ανάμεσά τους τα αποτελέσματα να
// ξαναϋπολογιστούν από τα αποθηκευμένα δεδομένα ανά προφίλ (μία πηγή αλήθειας — D-035 Γ). Η deepFinalize μένει ίδια.
export async function deepQC(results: any[], o: { brief: string; n?: number | null; sample?: any; import_check?: any; budgetMs?: number }) {
  return runQC(results, { kind: 'deep', brief: o.brief, n: o.n ?? null, sample: o.sample, import_check: o.import_check, model: fx('qc', STRONG), budgetMs: o.budgetMs ?? 40000 }).catch(() => null);
}
export function assembleFinal(results: any[], groupLabels: string[], publishedCount: number) {
  const confidence = confidenceOf(results, publishedCount).score; // από την ΠΡΑΓΜΑΤΙΚΗ τεκμηρίωση ανά ερώτηση (qc.ts)
  const STAGES: [string, string][] = [['awareness', 'Γνώση / χρήση'], ['interest', 'Ενδιαφέρον'], ['intent', 'Πρόθεση'], ['purchase', 'Αγορά / σύσταση']];
  const funnel = STAGES.map(([st, label]) => {
    const qf = results.find((r) => r.funnel_stage === st && r.distribution && (r.type === 'likert' || r.type === 'binary'));
    return qf ? { stage: label, pct: metricOf(qf.type, qf.distribution), question: qf.text, kind: qf.kind } : null;
  }).filter(Boolean);
  const heat = results.filter((r) => r.by_age && BASIC.includes(r.type)).slice(0, 15).map((r) => {
    const ref = r.type === 'single' ? dominantIndex(r.distribution) : undefined;
    return { question: r.text, kind: r.kind, cells: groupLabels.map((gl) => ({ group: gl, pct: r.by_age[gl] ? metricOf(r.type, r.by_age[gl], ref) : null })) };
  });
  return {
    results,
    confidence,
    confidence_label: confidence >= 75 ? 'Ισχυρή' : confidence >= 55 ? 'Καλή' : 'Κατευθυντική',
    funnel: realFunnel(funnel as any[]),
    heatmap: heat.length >= 2 ? { groups: groupLabels, rows: heat } : null,
    disclaimer: 'Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών'
  };
}

