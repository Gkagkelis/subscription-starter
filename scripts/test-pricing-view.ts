// HYPERADAR 2027 — Έλεγχοι της παρουσίασης τιμών/demo: τα νούμερα της σελίδας προκύπτουν ΜΟΝΟ από τον κατάλογο και τα αποθηκευμένα δεδομένα.
import { creditMixes, periodPrice, COMPARE, PREPAID_IDS, SUB_IDS, HIGHLIGHTS } from '../lib/hyperadar/pricingView';
import { CATALOG, RESEARCH_TYPES, type PlanId } from '../lib/hyperadar/plans2027';
import { CARDS } from '../lib/hyperadar/pricingContent';
import { DEMO_DATA } from '../lib/hyperadar/demoData';
import { DEMO_INSIGHTS } from '../lib/hyperadar/demoContent';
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
console.log(`${ok}/${ok + bad} πέρασαν`); if (bad) process.exit(1);
