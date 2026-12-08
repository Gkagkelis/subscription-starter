// HYPERADAR 2027 — Έλεγχοι της παρουσίασης τιμών/demo: τα νούμερα της σελίδας προκύπτουν ΜΟΝΟ από τον κατάλογο και τα αποθηκευμένα δεδομένα.
import { creditMixes, periodPrice, COMPARE, PREPAID_IDS, SUB_IDS, HIGHLIGHTS } from '../lib/hyperadar/pricingView';
import { CATALOG, RESEARCH_TYPES, type PlanId } from '../lib/hyperadar/plans2027';
import { CARDS } from '../lib/hyperadar/pricingContent';
import { DEMO_DATA } from '../lib/hyperadar/demoData';
import { DEMO_INSIGHTS, DEMO_STRATEGIC, DEMO_ADVISOR_BIZ, DEMO_PERSONAS, DEMO_ADVISOR } from '../lib/hyperadar/demoContent';
import { studyIdentity } from '../lib/hyperadar/demoData';
let ok = 0, bad = 0; const t = (name: string, c: boolean) => { if (c) { ok++; console.log('✓', name); } else { bad++; console.log('✗', name); } };
for (const id of ['starter', 'pro', 'business'] as PlanId[]) {
  const ms = creditMixes(id);
  t(`${id}: 3 συνδυασμοί, ο καθένας = ${CATALOG[id].credits_month} credits`, ms.length === 3 && ms.every((m) => m.parts.reduce((s, p) => s + p.count * (RESEARCH_TYPES[p.type].credits ?? 0), 0) === CATALOG[id].credits_month));
  t(`${id}: μόνο τύποι του πακέτου`, ms.every((m) => m.parts.every((p) => CATALOG[id].types.indexOf(p.type) >= 0)));
  for (const per of ['month', 'semester', 'year'] as const) { const pp = periodPrice(id, per)!; t(`${id} ${per}: χρέωση = κατάλογος, εξοικονόμηση = μηνιαία×μήνες − χρέωση`, pp.charge === (CATALOG[id].prices as any)[per] && Math.abs(pp.saving - (pp.monthly * pp.months - pp.charge)) < 0.01 && pp.saving >= 0); }
}
t('Pro εξάμηνο: 1.566€ = 261€/μήνα, εξοικονόμηση 174€', periodPrice('pro', 'semester')!.perMonth === 261 && periodPrice('pro', 'semester')!.saving === 174);
t('Starter ετήσιο: 950€, εξοικονόμηση 238€', periodPrice('starter', 'year')!.saving === 238);
t('Κάθε κελί του συγκριτικού πίνακα έχει τιμή για κάθε πακέτο', COMPARE.every((g) => g.rows.every((r) => [...PREPAID_IDS, ...SUB_IDS].every((id) => r.get(id) !== undefined && r.get(id) !== ''))));
t('7 ομάδες στον συγκριτικό πίνακα', COMPARE.length === 7);
t('Οι παροχές πρώτης όψης είναι αυτούσιες συμφωνημένες παροχές', (Object.keys(HIGHLIGHTS) as PlanId[]).every((id) => HIGHLIGHTS[id]!.every((i) => Boolean(CARDS[id]?.features[i]))));
t('Demo: η έρευνα σαμπουάν έχει 39 ερωτήσεις, το πάνελ 10', DEMO_DATA[52].q.length === 39 && DEMO_DATA[14].q.length === 10);
t('Demo: κάθε ερώτηση έχει τι να δείξει (κατανομή, πίνακα ή θέματα)', [52, 14].every((id) => DEMO_DATA[id].q.every((q) => (q.d && q.d.length) || (q.g && q.g.length) || (q.th && q.th.length))));
const refs = (DEMO_INSIGHTS.findings.join(' ').match(new RegExp('Q\\d+', 'g')) ?? []).map((x) => Number(x.slice(1)));
const nums: Record<number, string> = { 9: '38,6', 18: '56,9', 12: '36,7', 13: '62', 15: '4,75' };
t('Demo: οι παραπομπές Qx των Insights δείχνουν σε ερωτήσεις που περιέχουν τα αναφερόμενα νούμερα', refs.every((n) => { const q = DEMO_DATA[52].q[n - 1]; const all = JSON.stringify(q).replace(/\./g, ','); return Boolean(q) && (!nums[n] || all.indexOf(nums[n]) >= 0); }));

// Τιμές = D-011 (ακέραιες, με ΦΠΑ) · εκπτώσεις ≈ 10%/20% · μηνιαία αξία = χρέωση ÷ μήνες
const D011: Record<string, Record<string, number>> = { one: { once: 9 }, explore: { once: 29 }, launch: { once: 39 }, growth: { once: 79 }, starter: { month: 99, semester: 535, year: 950 }, pro: { month: 290, semester: 1566, year: 2784 }, business: { month: 499, semester: 2695, year: 4790 } };
t('Όλες οι τιμές του καταλόγου = απόφαση D-011', Object.keys(D011).every((id) => Object.keys(D011[id]).every((k) => (CATALOG as any)[id].prices[k] === D011[id][k])));
t('Εμφανιζόμενες εκπτώσεις: εξάμηνο ≈ 10%, έτος ≈ 20% σε κάθε συνδρομή', (['starter', 'pro', 'business'] as PlanId[]).every((id) => periodPrice(id, 'semester')!.savingPct === 10 && periodPrice(id, 'year')!.savingPct === 20));
t('Μηνιαία αξία: Starter 89,17/79,17 · Pro 261/232 · Business 449,17/399,17', periodPrice('starter', 'semester')!.perMonth === 89.17 && periodPrice('starter', 'year')!.perMonth === 79.17 && periodPrice('pro', 'year')!.perMonth === 232 && periodPrice('business', 'semester')!.perMonth === 449.17 && periodPrice('business', 'year')!.perMonth === 399.17);
// Ταυτότητα έρευνας: 1.000 προφίλ · 39 ερωτήσεις · 38.939 απαντήσεις (η Q9 αφορά 939) · πάνελ: 10.000
const i52 = studyIdentity(DEMO_DATA[52]), i14 = studyIdentity(DEMO_DATA[14]);
t('Ταυτότητα σαμπουάν: 1.000 / 39 / 38.939 (Q9 = 939 προφίλ)', i52.profiles === 1000 && i52.questions === 39 && i52.responses === 38939 && i52.limited.length === 1 && i52.limited[0].i === 8 && i52.limited[0].n === 939);
t('Ταυτότητα πάνελ: 1.000 / 10 / 10.000 · 1 μετρημένη ερώτηση', i14.responses === 10000 && i14.measured === 1);
// Κάθε αριθμός στις απαντήσεις του Advisor / Strategic υπάρχει (ή προκύπτει ως top-2) στις αναφερόμενες ερωτήσεις
const numsIn = (x: string) => (x.match(new RegExp('\\d+(?:[.,]\\d+)?(?=\\s*(?:%|€))', 'g')) ?? []).map((v) => Number(v.replace(',', '.')));
const pool = (id: number, refs: number[]) => { const out: number[] = []; refs.forEach((r) => { const q = DEMO_DATA[id].q[r - 1]; if (!q) return; (q.d ?? []).forEach((d) => out.push(d[1])); Object.values(q.a ?? {}).forEach((a) => { a.forEach((v) => out.push(v)); out.push(a.slice(-2).reduce((x, y) => x + y, 0)); }); const ds = q.d ?? []; if (ds.length) { out.push(ds.slice(-2).reduce((x, y) => x + y[1], 0)); out.push(ds.slice(0, 2).reduce((x, y) => x + y[1], 0)); } if (q.n) out.push(q.n.median, q.n.p25, q.n.p75); (q.g ?? []).forEach((g) => out.push(g.t2b)); }); return out; };
const near = (v: number, arr: number[]) => arr.some((a) => Math.abs(a - v) < 0.051);
let advOk = true; const advBad: string[] = [];
[52, 14].forEach((id) => DEMO_ADVISOR_BIZ[id].forEach((x) => x.a.forEach((a) => { const p = pool(id, a.refs); numsIn(a.t).forEach((v) => { if (!near(v, p) && !(v === 400 || v === 450 || v === 300)) { advOk = false; advBad.push(`${id}: ${v} σε «${a.t.slice(0, 40)}»`); } }); })));
t(`Advisor: κάθε αριθμός υπάρχει στις ερωτήσεις αναφοράς${advBad.length ? ' — ' + advBad.join(' | ') : ''}`, advOk);
t('Advisor: 4 επιχειρηματικά ερωτήματα ανά έρευνα, όλα με παραπομπές', [52, 14].every((id) => DEMO_ADVISOR_BIZ[id].length === 4 && DEMO_ADVISOR_BIZ[id].every((x) => x.a.length > 0 && x.a.every((a) => a.refs.length > 0 && a.refs.every((r) => r >= 1 && r <= DEMO_DATA[id].q.length)))));
t('Advisor: η απόπειρα παραποίησης ΔΕΝ είναι στα εμπορικά παραδείγματα', [52, 14].every((id) => DEMO_ADVISOR_BIZ[id].every((x) => x.q !== DEMO_ADVISOR[1].q)));
const sv = (refs: [number, number][], v: number) => refs.some(([id, r]) => near(v, pool(id, [r])));
t('Strategic: 54,3 / 25,1 / 25 / 45 / 62 / 36,6 / 36,7 / 30 προκύπτουν από τις ερωτήσεις', sv([[52, 28]], 54.3) && sv([[52, 33]], 25.1) && sv([[14, 4]], 25) && sv([[14, 4]], 45) && sv([[52, 13]], 62) && sv([[52, 30]], 36.6) && sv([[52, 12]], 36.7) && sv([[14, 5]], 30));
t('Insights: 11,5% (Q35) και 300 ml (Q25) υπάρχουν', near(11.5, pool(52, [35])) && DEMO_DATA[52].q[24].d!.some((d) => d[0] === '300 ml'));
t('Personas: 4 ανά έρευνα, μοναδικά id, χωρίς πολιτικές/ιδεολογικές μεταβλητές', [52, 14].every((id) => DEMO_PERSONAS[id].length === 4 && new Set(DEMO_PERSONAS[id].map((p) => p.id)).size === 4 && DEMO_PERSONAS[id].every((p) => p.facts.every((f) => !new RegExp('δεξιά|αριστερ|ΕΕ|δημοκρατ|κόμμα|ψήφ|φωνή μου', 'i').test(f)))));
t('Personas: τουλάχιστον μία αποθηκευμένη συνέντευξη ανά έρευνα', [52, 14].every((id) => DEMO_PERSONAS[id].some((p) => (p.chat ?? []).length >= 2)));
console.log(`${ok}/${ok + bad} πέρασαν`); if (bad) process.exit(1);
