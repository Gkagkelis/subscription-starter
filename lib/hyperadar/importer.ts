// Hyperadar — πιστή εισαγωγή έτοιμου ερωτηματολογίου (καθαρός κώδικας, χωρίς AI· ελέγχεται με τοπικά τεστ).
// 1) detectInput: περιγραφή (brief) / έτοιμο ερωτηματολόγιο (ready) / έτοιμο + «πρόσθεσε κι άλλες» (partial)
// 2) codeBlocks: χωρίζει το κείμενο σε ερωτήσεις με βάση την αρίθμηση (Q1, Ε1, 1., 1), **1.**, ### 1, Ερώτηση 1, Question 1)
// 3) extractRules: γενικές οδηγίες («Οι ερωτήσεις 3 έως 9 να είναι Ναι/Όχι»)
// 4) sourceOf: η ερώτηση και οι επιλογές ΟΠΩΣ γράφτηκαν
// 5) checkBlock: σύγκριση με ό,τι έβγαλε το AI → διόρθωση από το πρωτότυπο + καταγραφή κάθε αλλαγής (τίποτα σιωπηλά)

export type IType = 'single' | 'multi' | 'likert' | 'binary' | 'grid' | 'open' | 'numeric' | 'sum';
export type Rule = { from: number; to: number; type: IType; options?: string[]; raw: string };
export type Block = { i: number; num: number | null; section: string | null; text: string };
export type Issue = { block: number; num: number | null; kind: 'text' | 'options' | 'type' | 'rebuilt' | 'split' | 'ai_options' | 'rule' | 'converted'; note: string };

const deacc = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
export const norm = (s: string) => deacc(String(s ?? '')).toLowerCase().replace(/[^a-z0-9α-ωσς]+/g, ' ').replace(/ς/g, 'σ').trim();
const words = (s: string) => norm(s).split(' ').filter(Boolean);

// ---------- αρίθμηση ερωτήσεων ----------
// επιστρέφει τον αριθμό της ερώτησης αν η γραμμή ΞΕΚΙΝΑ ερώτηση
const Q_MARK = /^\s*(?:#{1,6}\s*)?(?:[*_]{1,3}\s*)?(?:(?:Q|Ε|E|Ερ\.?|Ερώτηση|Ερωτηση|Question|QUESTION|ΕΡΩΤΗΣΗ)\s*\.?\s*(\d{1,3})|(\d{1,3}))\s*(?:[.):：]|\s[-–—]\s|[*_]{1,3}\s*[.):]?)\s*(?:[*_]{1,3})?\s*(\S.*)$/;
export function qNumber(line: string): { num: number; rest: string; prefixed: boolean } | null {
  const m = line.match(Q_MARK);
  if (!m) return null;
  const num = Number(m[1] ?? m[2]);
  const rest = (m[3] ?? '').replace(/[*_]{1,3}\s*$/, '').trim();
  if (!rest) return null;
  return { num, rest, prefixed: Boolean(m[1]) };
}

// ---------- επιλογές ----------
const OPT_MARK = /^\s*(?:[-–•*▪◦○●□☐■▫►]|\[\s?[xX ]?\s?\]|\(\s?\)|[a-zα-ω]\s?[).]|\(\s?[a-zα-ω]\s?\)|\(?\d{1,2}\s?\))\s+(.+)$/i;
export function optionLine(line: string): string | null {
  const m = line.match(OPT_MARK);
  if (!m) return null;
  return m[1].replace(/^[*_]{1,3}|[*_]{1,3}$/g, '').trim() || null;
}

// ---------- οδηγίες ----------
const ADD_RE = /(πρ[οό]σθεσ|προσθ[εέ]σ|συμπλ[ηή]ρωσ|φτι[αά]ξ|δημιο[υύ]ργησ|γρ[αά]ψ|πρ[οό]τειν|β[αά]λε)\S*\s+(?:μου\s+|και\s+)?(?:ακ[οό]μα\s+|ακ[οό]μη\s+|[αά]λλε[σς]\s+|επιπλ[εέ]ον\s+|ν[εέ]ε[σς]\s+)?(\d{1,2}|μερικ[εέ][σς]|κ[αά]ποιε[σς]|δ[υύ]ο|τρει[σς]|τ[εέ]σσερι[σς]|π[εέ]ντε)?\s*(?:ακ[οό]μα\s+|ακ[οό]μη\s+|ν[εέ]ε[σς]\s+|επιπλ[εέ]ον\s+|[αά]λλε[σς]\s+)?ερωτ[ηή]σ|\b(add|create|generate|write|suggest)\s+(\d{1,2}|a few|some|more|additional)?\s*(more\s+|additional\s+|new\s+)?questions/i;
const RULE_RE = /(?:ερωτ[ηή]σει[σς]|ερωτ[ηή]σ\.?|questions?|[QΕE])\s*(\d{1,3})\s*(?:[-–—]|[εέ]ω[σς]|ω[σς]|μ[εέ]χρι|to|through|και)\s*(?:[QΕE]\s*)?(\d{1,3})\s*[:,]?\s*(?:να\s+ε[ιί]ναι|ε[ιί]ναι|θα\s+ε[ιί]ναι|should\s+be|are|=)?\s*([^\n]{2,80})/i;
const ALL_RE = /(?:[οό]λε[σς]\s+οι\s+ερωτ[ηή]σει[σς]|all\s+questions)\s*(?:να\s+ε[ιί]ναι|ε[ιί]ναι|should\s+be|are)?\s*([^\n]{2,80})/i;
function typeOfPhrase(p: string): { type: IType; options?: string[] } | null {
  const s = norm(p);
  if (/(?:^|\s)ναι\s*οχι(?:\s|$)|(?:^|\s)yes\s*no(?:\s|$)|δυαδικ|binary/.test(s)) return { type: 'binary', options: ['Ναι', 'Όχι'] };
  const sc = s.match(/κλιμακα\D{0,12}(\d{1,2})\s*(?:εωσ|ωσ|\s)\s*(\d{1,2})|scale\D{0,12}(\d{1,2})\s*(?:to|\s)\s*(\d{1,2})|(\d{1,2})\s*(\d{1,2})\s*(?:κλιμακα|scale|βαθμ|point)/);
  if (sc) {
    const a = Number(sc[1] ?? sc[3] ?? sc[5]), b = Number(sc[2] ?? sc[4] ?? sc[6]);
    if (b > a && b - a <= 10) return { type: 'likert', options: Array.from({ length: b - a + 1 }, (_, k) => String(a + k)) };
  }
  if (/κλιμακα|likert|scale/.test(s)) return { type: 'likert' };
  if (/πολλαπλ|πολλε[σ]? επιλογ|πολλε[σ]? απαντησ|multiple|multi/.test(s)) return { type: 'multi' };
  if (/μια[σ]? επιλογ|μονη[σ]? επιλογ|μοναδικ|single/.test(s)) return { type: 'single' };
  if (/ανοιχτ|ελευθερ|open/.test(s)) return { type: 'open' };
  if (/αριθμ|numeric|number/.test(s)) return { type: 'numeric' };
  return null;
}
export function extractRules(text: string): Rule[] {
  const out: Rule[] = [];
  for (const line of String(text).split('\n')) {
    if (qNumber(line) && !/ερωτ[ηή]σει[σς]\s*\d+\s*(?:[-–—]|[εέ]ω[σς]|ω[σς]|μ[εέ]χρι)/i.test(line)) continue;
    const m = line.match(RULE_RE);
    if (m) { const t = typeOfPhrase(m[3]); const a = Number(m[1]), b = Number(m[2]); if (t && b >= a && b - a < 60) out.push({ from: a, to: b, ...t, raw: line.trim().slice(0, 160) }); continue; }
    const a = line.match(ALL_RE);
    if (a) { const t = typeOfPhrase(a[1]); if (t) out.push({ from: 1, to: 999, ...t, raw: line.trim().slice(0, 160) }); }
  }
  return out;
}
export const isRuleLine = (line: string) => RULE_RE.test(line) || ALL_RE.test(line);
export const isAddLine = (line: string) => ADD_RE.test(line);

// ---------- χωρισμός σε ερωτήσεις με βάση την αρίθμηση ----------
export function codeBlocks(text: string): { blocks: Block[]; instructions: string[] } | null {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n');
  const cand: { li: number; num: number; prefixed: boolean; qy: boolean }[] = [];
  lines.forEach((l, li) => {
    const q = qNumber(l);
    if (q) cand.push({ li, num: q.num, prefixed: q.prefixed, qy: /[?;;:]\s*[*_]*\s*(?:\([^()]*\))?\s*[*_]*$/.test(q.rest) || q.rest.length > 45 });
  });
  if (cand.length < 3) return null;
  // προτιμάμε το «σύστημα» με πρόθεμα (Q1/Ε1) αν υπάρχει — τα «1)» μέσα σε ερώτηση είναι συνήθως επιλογές
  const pref = cand.filter((c) => c.prefixed);
  const pool = pref.length >= 3 ? pref : cand;
  // μακρύτερη αλυσίδα 1,2,3… (επιτρέπεται κενό ενός αριθμού)· στις ισοπαλίες κερδίζουν οι γραμμές που μοιάζουν με ερώτηση
  const L = pool.length; const sc: number[] = new Array(L).fill(0); const prv: number[] = new Array(L).fill(-1);
  for (let k = 0; k < L; k++) {
    sc[k] = pool[k].num <= 3 ? 10 + (pool[k].qy ? 1 : 0) : -1e9;
    for (let j = 0; j < k; j++) {
      const d = pool[k].num - pool[j].num;
      if (d !== 1 && d !== 2) continue;
      const v = sc[j] + 10 - (d === 2 ? 4 : 0) + (pool[k].qy ? 1 : 0);
      if (v > sc[k]) { sc[k] = v; prv[k] = j; }
    }
  }
  let end = -1; for (let k = 0; k < L; k++) if (end < 0 || sc[k] > sc[end]) end = k;
  const best: typeof pool = [];
  for (let k = end; k >= 0; k = prv[k]) best.unshift(pool[k]);
  if (best.length < 3) return null;
  // αρίθμηση που ξαναρχίζει (π.χ. 1–5 σε κάθε ενότητα) ή ερωτήσεις έξω από την αλυσίδα → δεν την εμπιστευόμαστε (το AI θα βρει τις ερωτήσεις)
  const inChain = new Set(best.map((c) => c.li));
  const outsideQ = cand.filter((c) => !inChain.has(c.li) && c.qy && c.li > best[0].li).length;
  if (outsideQ >= 2) return null;
  const instructions: string[] = [];
  // ενότητες: γραμμές τύπου «## Ενότητα Α» ή ΚΕΦΑΛΑΙΑ πριν από ερώτηση
  const sectionAt = (li: number): string | null => {
    for (let k = li - 1; k >= 0 && k >= li - 3; k--) {
      const t = lines[k].trim(); if (!t) continue;
      if (/^#{1,3}\s+\S/.test(t) && !qNumber(t)) return t.replace(/^#+\s*/, '').replace(/[*_]/g, '').slice(0, 80);
      if (t.length > 3 && t.length < 60 && t === t.toUpperCase() && /[Α-ΩA-Z]/.test(t) && !qNumber(t)) return t.slice(0, 80);
      break;
    }
    return null;
  };
  let section: string | null = null;
  const blocks: Block[] = best.map((c, i) => {
    const end = i + 1 < best.length ? best[i + 1].li : lines.length;
    const keep: string[] = [];
    for (let li = c.li; li < end; li++) {
      const l = lines[li];
      if (li > c.li && (isAddLine(l) || isRuleLine(l))) { instructions.push(l.trim()); continue; }
      if (li > c.li && /^#{1,3}\s+\S/.test(l.trim())) continue; // επικεφαλίδα επόμενης ενότητας
      keep.push(l);
    }
    // ουρά: κενές γραμμές / επικεφαλίδα επόμενης ενότητας
    while (keep.length > 1 && !keep[keep.length - 1].trim()) keep.pop();
    const sec = sectionAt(c.li); if (sec) section = sec;
    return { i, num: c.num, section, text: keep.join('\n').trim() };
  });
  // οδηγίες πριν από την 1η ερώτηση
  for (let li = 0; li < best[0].li; li++) if (isAddLine(lines[li]) || isRuleLine(lines[li])) instructions.push(lines[li].trim());
  return { blocks, instructions };
}

// ---------- τι είναι το κείμενο ----------
export function detectInput(text: string): { kind: 'brief' | 'ready' | 'partial'; count: number; numbered: boolean; adds: string[]; rules: Rule[] } {
  const t = String(text ?? '');
  const lines = t.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const cb = codeBlocks(t);
  const adds = lines.filter(isAddLine);
  const rules = extractRules(t);
  let count = cb?.blocks.length ?? 0;
  // αριθμημένες γραμμές που ΔΕΝ μοιάζουν με ερωτήσεις (π.χ. στόχοι μιας περιγραφής) → περιγραφή
  const questiony = cb ? cb.blocks.filter((b) => { const s = sourceOf(b.text); return /[?;;]/.test(b.text.split('\n')[0]) || s.options.length >= 2 || s.inline.length >= 2; }).length : 0;
  let ready = count >= 3 && questiony >= Math.max(3, Math.ceil(count * 0.6));
  if (!ready) {
    // χωρίς αρίθμηση: γραμμές-ερωτήσεις (τελειώνουν σε ? ή ;) ακολουθούμενες από επιλογές
    let qn = 0, opt = 0;
    lines.forEach((l, k) => {
      const isQ = /[?;;]\s*(?:\(.*\))?\s*[*_]*$/.test(l) && l.length > 12 && !optionLine(l);
      if (isQ) qn++;
      if (optionLine(l) && k > 0) opt++;
    });
    if (qn >= 3 && (opt >= 4 || qn >= 5)) { ready = true; count = qn; }
  }
  return { kind: !ready ? 'brief' : adds.length ? 'partial' : 'ready', count, numbered: Boolean(cb), adds, rules };
}

// ---------- οδηγίες / στοιχεία δείγματος που ΔΕΝ είναι επιλογές απάντησης ----------
// π.χ. «Γεωγραφική κάλυψη: Ελλάδα», «Δείγμα: 700», «Οδηγία: …», «Σημείωση προς ερευνητή: …», «ΤΕΛΟΣ ΕΡΩΤΗΜΑΤΟΛΟΓΙΟΥ»
const META_RE = /^\s*[\[(]?\s*(γεωγραφικ\S*\s+καλυψ|καλυψη|δειγμα|μεγεθος\s+δειγματ|πληθυσμ\S*\s+(αναφορ|στοχ)|κοινο(\s+στοχ\S*)?|στοχευ\S*|ηλικι\S*\s+(ερωτωμεν|δειγματ)|φιλτρ|οδηγι|σημειωσ|σημ\.|σχολι|προς\s+(τον\s+)?(ερευνητ|συνεντευκτ|προγραμματιστ)|προγραμματισμ|routing|skip|note|instruction|sample|target|filter|μεθοδολογ|μεθοδος|διαρκει|ημερομηνι|περιοδος\s+(ερευν|πεδιου)|ποσοστωσ|quota|τελος\s+ερωτηματολογ|ευχαριστ)\S*(?:\s+[^\s:：]+){0,4}\s*[:：]/;
export const isInstructionOption = (o: string) => { const s = deacc(String(o ?? '')).toLowerCase(); return META_RE.test(s) || /^\s*[\[(]?\s*(τελος(\s+ερωτηματολογιου)?|end(\s+of\s+survey)?|ευχαριστουμε[^\n]{0,60})\s*[\])]?\s*[.!]?\s*$/.test(s); };

// ---------- η ερώτηση όπως γράφτηκε ----------
const HINT_RE = /\(\s*(?:[^()]*?(?:απαντ|επιλογ|επιλ[εέ]ξ|ανοιχτ|σημει[ωώ]σ|κυκλ[ωώ]σ|πολλ[εέ]|μ[ιί]α\b|μ[οό]νο|ισχ[υύ]ουν|σε\s*€|€|ευρ[ωώ]|αριθμ|κλ[ιί]μακα|\d\s*=|select|choose|open|multiple|single|scale|answer)[^()]*)\)\s*$/i;
export function sourceOf(blockText: string): { question: string; hint: string; options: string[]; inline: string[] } {
  const lines = String(blockText ?? '').split('\n').map((l) => l.replace(/\s+$/, ''));
  let first = lines[0] ?? '';
  const q = qNumber(first); if (q) first = q.rest;
  const qParts = [first.replace(/^[*_#\s]+|[*_\s]+$/g, '')];
  const options: string[] = [];
  let k = 1;
  // συνέχεια της ερώτησης σε επόμενες γραμμές (μέχρι την 1η επιλογή/κενή γραμμή)
  // μέσα σε μία ερώτηση, οι γραμμές «1. …» / «1) …» είναι επιλογές
  const optOf = (l: string) => optionLine(l) ?? (l.match(/^\s*\d{1,2}\s?[.)]\s+(.+)$/)?.[1].replace(/^[*_]{1,3}|[*_]{1,3}$/g, '').trim() || null);
  for (; k < lines.length; k++) {
    const l = lines[k].trim(); if (!l) { k++; break; }
    if (optOf(l)) break;
    if (/[?;;:]\s*(?:\([^()]*\))?\s*[*_]*$/.test(qParts[qParts.length - 1])) break;
    qParts.push(l.replace(/^[*_]+|[*_]+$/g, ''));
  }
  // μετά τις επιλογές: οδηγίες/στοιχεία δείγματος δεν είναι επιλογές· γραμμή χωρίς σήμανση μετά από κενή γραμμή = άλλο κείμενο (όχι επιλογή)
  let gap = false, marked = 0;
  for (; k < lines.length; k++) {
    const l = lines[k].trim(); if (!l) { if (options.length) gap = true; continue; }
    const o = optOf(l);
    if (o) { if (!isInstructionOption(o)) { options.push(o); marked++; } }
    else if (options.length && !gap && !isInstructionOption(l) && !/^[(\[]/.test(l) && l.length < 120 && !isRuleLine(l) && !isAddLine(l) && !(marked >= 2 && /:\s*\S/.test(l))) options.push(l.replace(/^[*_]+|[*_]+$/g, ''));
  }
  let question = qParts.join(' ').replace(/\*{1,3}|_{2,3}/g, '').replace(/\s+/g, ' ').trim();
  let hint = '';
  const h = question.match(/\(([^()]*)\)\s*$/);
  if (h && h.index != null && (HINT_RE.test(h[0]) || (h[1].indexOf('/') >= 0 && h[1].split('/').every((x) => x.trim().length > 0 && x.trim().length < 60)))) { hint = h[0].trim(); question = question.slice(0, h.index).replace(/[*_\s]+$/, '').trim(); }
  // επιλογές στην ίδια γραμμή: «… (Ναι / Όχι)» ή «Ναι – Όχι»
  let inline: string[] = [];
  const hi = hint.replace(/^\(|\)$/g, '');
  if (hi && /\//.test(hi) && !/=/.test(hi)) { const parts = hi.split('/').map((x) => x.trim()).filter(Boolean); if (parts.length >= 2 && parts.every((p) => p.length < 40)) inline = parts; }
  return { question, hint, options, inline };
}

const SCALE_W = /καθολου|λιγο|αρκετα|πολυ|μετρια|ικανοποιημ|δυσαρεστ|ουδετερ|πιθαν|απιθαν|συμφων|διαφων|σημαντικ|ασημαντ|συχνα|ποτε|παντα|καλ|κακ|^\d{1,2}(?:\s|$)|likely|agree|satisf|important|never|always|very|somewhat|not at all|neutral/;
export const looksScale = (o: string[]) => o.length >= 3 && o.length <= 11 && o.filter((x) => SCALE_W.test(norm(x))).length >= Math.ceil(o.length * 0.6) && !o.some((x) => /€|\d{2,}/.test(x) && !/^\d{1,2}\b/.test(x));
const SCALE_Q = /ποσο|βαθμ|κλιμακα|συμφων|ικανοποι|πιθαν|σημαντικ|αξιολογ|how|rate|agree|likely|satisf|important/;
const ASKS_WHAT = /^(π[οό]σ|ποι|τι\s|τ[ιί]\s|πο[υύ]\s|π[οό]τε|π[ωώ]ς|γιατ[ιί]|which|what|how|where|when|why)/i;
const YESNO = (o: string[]) => o.length >= 2 && o.length <= 3 && /^(ναι|yes)$/.test(norm(o[0])) && /^(οχι|no)$/.test(norm(o[1]));
const SUM_RE = /(?:[αά]θροισμα|σ[υύ]νολο|total|sum|add\s*up|allocate|μοιρ[αά]σ\S*|κατανε[ιί]μ\S*)[^\n]{0,40}100|100\s*(?:%|πόντ|ποντ)[^\n]{0,40}(?:σ[υύ]νολο|μοιρ|κατανε|total)/i;
const MULTI_HINT = /πολλ[εέ][σς]\s+απαντ|πολλαπλ|[οό]σε[σς]\s+ισχ|[οό]σα\s+ισχ|επιλ[εέ]ξτε\s+[οό]σ|select all|all that apply|multiple/i;
const NUM_HINT = /σε\s*€|€|ευρ[ωώ]|αριθμ|π[οό]σα\s+(?:χρ[ηή]ματα|ευρ|κιλ|λ[ιί]τρ|[αά]τομα|χρ[οό]νια)|π[οό]σε[σς]\s+φορ[εέ][σς]|π[οό]σο\s+(?:κοστ|πληρ|ξοδε)|how many|how much|number of/i;
const OPEN_HINT = /ανοιχτ|ελε[υύ]θερ|open|γρ[αά]ψτε|περιγρ[αά]ψτε/i;

// ---------- έλεγχος & διόρθωση μιας ερώτησης του πρωτοτύπου ----------
// parsed: ό,τι έβγαλε το AI για αυτό το block (0..n ερωτήσεις)
export function checkBlock(block: Block, parsed: any[], rules: Rule[]): { questions: any[]; issues: Issue[] } {
  const src = sourceOf(block.text);
  const issues: Issue[] = [];
  const blockWords = new Set(words(block.text));
  const rule = block.num != null ? rules.filter((r) => block.num! >= r.from && block.num! <= r.to).pop() : undefined;
  const push = (kind: Issue['kind'], note: string) => issues.push({ block: block.i, num: block.num, kind, note });
  let qs = parsed.slice();

  // «μοίρασε 100%»: αν το κείμενο το λέει ρητά, οι επιλογές είναι τα στοιχεία που μοιράζονται
  const isSum = SUM_RE.test(block.text) && (src.options.length >= 2 || qs.some((x) => Array.isArray(x.rows) && x.rows.length >= 2));
  if (isSum && !qs.some((x) => x.type === 'sum')) {
    const rows = src.options.length >= 2 ? src.options : (qs.find((x) => Array.isArray(x.rows) && x.rows.length >= 2)?.rows ?? []);
    qs = [{ text: src.question || qs[0]?.text, type: 'sum', options: [], rows }];
    push('type', 'Μοιρασιά 100% (σταθερό άθροισμα)');
  }
  // 0) το AI δεν έδωσε τίποτα → φτιάχνουμε την ερώτηση από το πρωτότυπο
  if (!qs.length) {
    const opts = src.options.length >= 2 ? src.options : src.inline;
    let type: IType = opts.length >= 2 ? (YESNO(opts) ? 'binary' : MULTI_HINT.test(block.text) ? 'multi' : looksScale(opts) && /π[οό]σο|πόσο|how|βαθμ|κλ[ιί]μακα|scale|συμφων|agree|ικανοποι|πιθαν|σημαντικ/i.test(src.question) ? 'likert' : 'single') : NUM_HINT.test(src.question + ' ' + src.hint) && !OPEN_HINT.test(src.hint) ? 'numeric' : 'open';
    if (rule) type = rule.type;
    qs = [{ text: src.question, type, options: type === 'binary' ? ['Ναι', 'Όχι'] : type === 'open' || type === 'numeric' ? [] : rule?.options ?? opts, unit: type === 'numeric' && /€|ευρ/i.test(block.text) ? '€' : null }];
    push('rebuilt', 'Η ερώτηση μεταφέρθηκε απευθείας από το κείμενό σου');
  }

  // 1) μία ερώτηση πρωτοτύπου → μία ερώτηση (εκτός από πίνακα/διπλή ερώτηση)
  const qMarks = (block.text.match(/[?;;]/g) ?? []).length;
  if (qs.length > 1 && !qs.some((x) => x.type === 'grid' || x.type === 'sum') && qMarks < qs.length) {
    // το AI «έσπασε» μια απλή ερώτηση σε πολλές → κρατάμε μία
    const main = qs.find((x) => x.type !== 'numeric' || qs.length === 1) ?? qs[0];
    push('split', `Το AI είχε χωρίσει την ερώτηση σε ${qs.length}· κρατήθηκε ως μία`);
    qs = [main];
  }

  qs = qs.map((q0) => {
    const q = { ...q0, options: Array.isArray(q0.options) ? q0.options.slice() : [] };
    // 2α) το AI κράτησε τον αριθμό («5.», «Q5») ή την οδηγία/τις επιλογές της παρένθεσης → αφαιρούνται (δεν είναι μέρος της ερώτησης)
    q.text = String(q.text ?? '').replace(/^\s*(?:#{1,6}\s*)?[*_]{0,3}\s*(?:(?:Q|Ε|E|Ερώτηση|Question)\s*\.?\s*)?\d{1,3}\s*[.):：]\s*/i, '').replace(/^[*_]+|[*_]+$/g, '').trim();
    if (src.question && src.hint) {
      const qw = new Set(words(src.question)), hw = new Set(words(src.hint));
      const extra = words(q.text).filter((w) => !qw.has(w) && !/^\d+$/.test(w));
      if (extra.length && extra.every((w) => hw.has(w))) q.text = src.question;
    }
    // 2) διατύπωση: λέξεις που δεν υπάρχουν στο πρωτότυπο ή κομμάτια που χάθηκαν → αυτούσια από το κείμενο
    if (qs.length === 1 && src.question) {
      const ow = words(q.text), sw = words(src.question);
      const extra = ow.filter((w) => !blockWords.has(w)).length / Math.max(1, ow.length);
      const sset = new Set(ow);
      const lost = sw.filter((w) => !sset.has(w)).length / Math.max(1, sw.length);
      if (extra > 0.08 || lost > 0.15) { push('text', 'Η διατύπωση επανήλθε στην αρχική'); q.text = src.question; }
    }
    // 2β) οδηγίες/στοιχεία δείγματος που το AI πέρασε ως επιλογές → έξω
    const instr = q.options.filter((o: string) => isInstructionOption(o));
    if (instr.length) { q.options = q.options.filter((o: string) => !isInstructionOption(o)); push('options', `Οδηγία, όχι επιλογή απάντησης: «${instr[0].slice(0, 60)}» — αφαιρέθηκε`); }
    // 3) επιλογές: ίδιες, με την ίδια σειρά, όπως γράφτηκαν
    const so = src.options.length >= 2 ? src.options : src.inline;
    if (q.type !== 'grid' && q.type !== 'sum' && q.type !== 'open' && q.type !== 'numeric') {
      if (so.length >= 2) {
        const same = q.options.length === so.length && q.options.every((o: string, k: number) => norm(o) === norm(so[k]));
        if (!same && !(q.type === 'binary' && YESNO(so) && so.length === 2)) { push('options', 'Οι επιλογές επανήλθαν όπως τις έγραψες'); q.options = so.slice(); }
      } else if (q.options.length) {
        // επιλογές που ΔΕΝ υπάρχουν στο κείμενο (ούτε ως αριθμοί κλίμακας)
        const invented = q.options.filter((o: string) => { const w = words(o); return w.length && !w.every((x) => blockWords.has(x) || /^\d+$/.test(x)); });
        if (invented.length && !rule?.options) {
          if (YESNO(q.options) && q.options.length === 2 && !ASKS_WHAT.test(norm(src.question))) { q.type = 'binary'; push('ai_options', 'Ναι/Όχι (δεν έγραψες επιλογές)'); }
          else {
            q.type = NUM_HINT.test(src.question + ' ' + src.hint) && !OPEN_HINT.test(src.hint) ? 'numeric' : 'open'; q.options = [];
            push('converted', q.type === 'numeric' ? 'Δεν έγραψες επιλογές — κρατήθηκε ως αριθμητική' : 'Δεν έγραψες επιλογές — κρατήθηκε ως ανοιχτή (χωρίς επιλογές από το AI)');
          }
        }
      }
    } else if ((q.type === 'grid' || q.type === 'sum') && Array.isArray(q.rows)) {
      // γραμμές πίνακα: να υπάρχουν στο κείμενο
      const bad = q.rows.filter((r: string) => { const w = words(r); return w.length && w.filter((x) => !blockWords.has(x)).length / w.length > 0.34; });
      if (bad.length) push('text', 'Κάποιες γραμμές του πίνακα δεν βρέθηκαν αυτούσιες στο κείμενο — έλεγξέ τες');
    }
    // 4) τύπος
    const opts = q.options;
    if (opts.length >= 2 && YESNO(opts) && opts.length === 2 && q.type !== 'binary') { q.type = 'binary'; push('type', 'Ναι/Όχι'); }
    if (q.type === 'binary' && opts.length >= 2 && !YESNO(opts)) { q.type = opts.length >= 4 && /κλ[ιί]μακα|scale/i.test(block.text) ? 'likert' : 'single'; push('type', 'Δεν ήταν Ναι/Όχι — κρατήθηκαν οι επιλογές σου'); }
    if (q.type === 'single' && MULTI_HINT.test(src.hint + ' ' + block.text.split('\n')[0])) { q.type = 'multi'; push('type', 'Πολλαπλές απαντήσεις'); }
    // κλίμακα (π.χ. «Πολύ δυσαρεστημένος … Πολύ ικανοποιημένος») → είδος «κλίμακα», με τη σειρά που τη γράφεις
    if (q.type === 'single' && looksScale(q.options) && SCALE_Q.test(norm(src.question || q.text))) q.type = 'likert';
    if ((q.type === 'single' || q.type === 'multi' || q.type === 'likert') && q.options.length < 2) {
      q.type = NUM_HINT.test(src.question + ' ' + src.hint) && !OPEN_HINT.test(src.hint) ? 'numeric' : 'open'; q.options = [];
      push('converted', q.type === 'numeric' ? 'Χωρίς επιλογές — ως αριθμητική' : 'Χωρίς επιλογές — ως ανοιχτή');
    }
    // 5) γενική οδηγία του χρήστη («Οι ερωτήσεις 3 έως 9 να είναι Ναι/Όχι»)
    if (rule && q.type !== rule.type) {
      q.type = rule.type;
      if (rule.options) q.options = rule.options.slice();
      else if (rule.type === 'open' || rule.type === 'numeric') q.options = [];
      push('rule', `Σύμφωνα με την οδηγία σου: «${rule.raw.slice(0, 80)}»`);
    } else if (rule?.options && rule.type === q.type && !(so.length >= 2)) q.options = rule.options.slice();
    return q;
  });
  return { questions: qs, issues };
}

// ---------- τελικός έλεγχος όλου του ερωτηματολογίου ----------
export function checkAll(blocks: Block[], questions: { block: number }[]): { ok: boolean; expected: number; got: number; missing: number[]; order: boolean } {
  const seen = new Set(questions.map((q) => q.block));
  const missing = blocks.filter((b) => !seen.has(b.i)).map((b) => b.num ?? b.i + 1);
  let order = true; for (let k = 1; k < questions.length; k++) if (questions[k].block < questions[k - 1].block) order = false;
  return { ok: !missing.length && order, expected: blocks.length, got: blocks.length - missing.length, missing, order };
}
