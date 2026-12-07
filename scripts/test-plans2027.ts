// Τεστ αποδοχής HYPERADAR 2027 — Φάση 1 (πακέτα, τύποι, κόστος, δικαιώματα, λήξεις, προσφορά One)
// Τρέξιμο: npx esbuild scripts/test-plans2027.ts --bundle --platform=node --outfile=/tmp/tp.js && node /tmp/tp.js
// Αντιστοιχούν στις ενότητες «Έλεγχος πακέτων / credits / λήξης / AI» του §31 της προδιαγραφής (ό,τι είναι καθαρή λογική).
import {
  CATALOG, RESEARCH_TYPES, checkRun, can, abCost, advisorAllowance, oneAvailable, grantsForPurchase, retentionUntil,
  catalogIssues, countQuestions, smallestTypeFor, creditCost, legacyPlanFor, searchBudget, type Balances
} from '../lib/hyperadar/plans2027';

let pass = 0, fail = 0;
const T = (id: string, name: string, cond: boolean, detail = '') => { if (cond) pass++; else fail++; console.log(`${cond ? '✓' : '✗'} ${id} ${name}${detail ? ' — ' + detail : ''}`); };
const NOW = '2027-01-10T10:00:00Z';
const later = (d: number) => new Date(new Date(NOW).getTime() + d * 864e5).toISOString();
const G = (type: 'quick' | 'basic' | 'plus', left: number, days = 20, id = type + days): Balances['grants'] => [{ type, left, expires_at: later(days), id }];
const { one, explore, launch, growth, starter, pro, business, enterprise } = CATALOG;

// ——— Κατάλογος ———
T('C0', 'Κατάλογος χωρίς ασυνέπειες', catalogIssues().length === 0, catalogIssues().join(' | '));
T('C1', 'Τιμές = τελικές ακέραιες (9/29/39/79 · 99/290/499 · 535/1566/2695 · 950/2784/4790)',
  one.prices.once === 9 && explore.prices.once === 29 && launch.prices.once === 39 && growth.prices.once === 79
  && starter.prices.month === 99 && pro.prices.month === 290 && business.prices.month === 499
  && starter.prices.semester === 535 && pro.prices.semester === 1566 && business.prices.semester === 2695
  && starter.prices.year === 950 && pro.prices.year === 2784 && business.prices.year === 4790);
T('C2', 'Extra credits 10 για 45€, 12 μήνες, μόνο συνδρομές', starter.extra_credits?.price === 45 && starter.extra_credits.pack === 10 && starter.extra_credits.validity_months === 12 && !can(growth, 'extra_credits') && can(pro, 'extra_credits'));
T('C3', 'Κλίμακα credits 1–3–8–20 · Quick χωρίς credits', RESEARCH_TYPES.basic.credits === 1 && RESEARCH_TYPES.plus.credits === 3 && RESEARCH_TYPES.deep.credits === 8 && RESEARCH_TYPES.strategic.credits === 20 && RESEARCH_TYPES.quick.credits === null);

// ——— Έλεγχος πακέτων ———
T('P1', 'One: 5 ερωτήσεις / 300 προφίλ επιτρέπονται', checkRun(one, { grants: G('quick', 1), now: NOW }, { questions: 5, n: 300 }).ok);
const o6 = checkRun(one, { grants: G('quick', 1), now: NOW }, { questions: 6, n: 300 });
T('P1b', 'One: 6 ερωτήσεις → ΟΧΙ, με πρόταση (χωρίς κόψιμο)', !o6.ok && o6.type === 'basic' && Boolean(o6.suggest?.plan), `${o6.message} → ${o6.suggest?.plan}`);
T('P1c', 'One: 301 προφίλ → ΟΧΙ', !checkRun(one, { grants: G('quick', 1), now: NOW }, { questions: 5, n: 301 }).ok);
T('P2', 'One: δεύτερη αγορά από τον ίδιο πελάτη → ΟΧΙ', oneAvailable({ launch_date: '2027-01-01', now: NOW, already_bought: true }).reason === 'already_bought');
T('P3', 'One: μετά τις 90 ημέρες → μη διαθέσιμο', oneAvailable({ launch_date: '2026-09-01', now: NOW, already_bought: false }).reason === 'window_closed');
T('P3b', 'One: πριν οριστεί ημερομηνία λανσαρίσματος → μη διαθέσιμο', oneAvailable({ launch_date: null, now: NOW, already_bought: false }).reason === 'not_launched');
T('P3c', 'One: εντός 90 ημερών, πρώτη αγορά → διαθέσιμο', oneAvailable({ launch_date: '2027-01-01', now: NOW, already_bought: false }).ok);
T('P4', 'One ήδη αγορασμένο: ισχύει μέχρι τη λήξη του, κι αν κλείσει το παράθυρο', checkRun(one, { grants: G('quick', 1, 5), now: NOW }, { questions: 5, n: 300 }).ok);
const gx = grantsForPurchase(explore, NOW, 'ord1');
T('P5', 'Explore = ακριβώς 4 Basic', gx.length === 1 && gx[0].type === 'basic' && gx[0].left === 4);
const gl = grantsForPurchase(launch, NOW, 'ord2');
T('P6', 'Launch = ακριβώς 3 Basic + 1 Plus', gl.find((g) => g.type === 'basic')?.left === 3 && gl.find((g) => g.type === 'plus')?.left === 1 && gl.length === 2);
const gg = grantsForPurchase(growth, NOW, 'ord3');
T('P7', 'Growth = ακριβώς 6 Basic + 3 Plus', gg.find((g) => g.type === 'basic')?.left === 6 && gg.find((g) => g.type === 'plus')?.left === 3 && gg.length === 2);
// Πολλά Growth: μόνο περισσότερα δικαιώματα — ΚΑΜΙΑ λειτουργία Pro
const manyGrowth: Balances = { grants: [...grantsForPurchase(growth, NOW, 'a'), ...grantsForPurchase(growth, NOW, 'b'), ...grantsForPurchase(growth, NOW, 'c')], now: NOW };
T('P8', 'Πολλά Growth δεν ξεκλειδώνουν Pro (Deep, Personas, SPSS, ατομικά δεδομένα)',
  !checkRun(growth, manyGrowth, { questions: 30, n: 1000 }).ok && !can(growth, 'personas') && !can(growth, 'export:spss') && !can(growth, 'export:csv_rows'));
T('P9', 'Starter: Deep → ΟΧΙ, πρόταση Pro', (() => { const r = checkRun(starter, { credits_month: 30, now: NOW }, { questions: 30, n: 1000 }); return !r.ok && r.type === 'deep' && r.suggest?.plan === 'pro'; })());
T('P9b', 'Starter με extra credits: Deep ΠΑΛΙ όχι (credits ≠ δικαιώματα)', !checkRun(starter, { credits_month: 30, extra: [{ amount: 100, expires_at: later(300) }], now: NOW }, { questions: 30, n: 1000 }).ok);
T('P10', 'Pro: Strategic → ΟΧΙ, πρόταση Business', (() => { const r = checkRun(pro, { credits_month: 100, now: NOW }, { questions: 80, n: 3000 }); return !r.ok && r.type === 'strategic' && r.suggest?.plan === 'business'; })());
T('P11', 'Business: όλοι οι τύποι (Basic/Plus/Deep/Strategic)', ['basic', 'plus', 'deep', 'strategic'].every((t) => business.types.includes(t as any))
  && checkRun(business, { credits_month: 200, now: NOW }, { questions: 100, n: 5000 }).ok);
T('P12', 'Πάνω από 100 ερωτήσεις → καμία αυτόματη περικοπή, πρόταση Enterprise', (() => { const r = checkRun(business, { credits_month: 200, now: NOW }, { questions: 101, n: 500 }); return !r.ok && r.reason === 'too_big' && r.suggest?.plan === 'enterprise'; })());

// ——— Έλεγχος credits ———
const cost = (p: typeof pro, q: number, n: number) => { const r = checkRun(p, { credits_month: 200, now: NOW }, { questions: q, n }); return r.pay?.kind === 'credits' ? r.pay.amount : -1; };
T('K1', 'Basic = 1 credit', cost(business, 10, 500) === 1);
T('K2', 'Plus = 3 credits', cost(business, 20, 1000) === 3);
T('K3', 'Deep = 8 credits', cost(business, 50, 2000) === 8);
T('K4', 'Strategic = 20 credits', cost(business, 100, 5000) === 20);
T('K5', 'Τύπος από ερωτήσεις ΚΑΙ δείγμα (10 ερωτ. αλλά 800 προφίλ → Plus)', cost(business, 10, 800) === 3);
T('K6', 'Ανεπαρκές υπόλοιπο → δεν εκτελείται', checkRun(pro, { credits_month: 7, now: NOW }, { questions: 30, n: 1000 }).reason === 'no_balance');
T('K7', 'Μηνιαία πρώτα, μετά extra', (() => { const r = checkRun(pro, { credits_month: 5, extra: [{ amount: 10, expires_at: later(200) }], now: NOW }, { questions: 30, n: 1000 }); return r.ok && r.pay?.kind === 'credits' && r.pay.from.month === 5 && r.pay.from.extra === 3; })());
T('K8', 'Ληγμένα extra credits δεν χρησιμοποιούνται', checkRun(pro, { credits_month: 0, extra: [{ amount: 50, expires_at: later(-1) }], now: NOW }, { questions: 10, n: 500 }).reason === 'no_balance');
T('K9', 'Ληγμένα προπληρωμένα δικαιώματα δεν χρησιμοποιούνται', checkRun(explore, { grants: G('basic', 4, -1), now: NOW }, { questions: 10, n: 500 }).reason === 'expired');
T('K10', 'Προπληρωμένα: πρώτα το δικαίωμα που λήγει νωρίτερα', (() => { const r = checkRun(explore, { grants: [...G('basic', 1, 25, 'late')!, ...G('basic', 1, 3, 'early')!], now: NOW }, { questions: 10, n: 500 }); return r.ok && r.pay?.kind === 'right' && r.pay.grant_id === 'early'; })());
T('K11', 'Basic εξαντλήθηκε → χρήση Plus με ένδειξη (όχι σιωπηλά)', (() => { const r = checkRun(launch, { grants: [...G('basic', 0)!, ...G('plus', 1)!], now: NOW }, { questions: 8, n: 400 }); return r.ok && r.pay?.kind === 'right' && r.pay.type === 'plus' && r.pay.upgraded === true; })());
T('K12', 'Νέα αγορά = ανεξάρτητη λήξη (όχι παράταση παλιότερης)', (() => { const a = grantsForPurchase(explore, NOW, 'x')[0], b = grantsForPurchase(explore, later(20), 'y')[0]; return a.expires_at !== b.expires_at && a.id !== b.id; })());

// ——— Legacy: τα υπάρχοντα δικαιώματα ΔΕΝ αλλάζουν ———
const lp = CATALOG[legacyPlanFor('pro')];
T('L1', 'Υπάρχων Pro (2026): Βαθιά έρευνα = 3 credits (όχι 8)', creditCost(lp, 'deep') === 3 && (() => { const r = checkRun(lp, { credits_month: 100, now: NOW }, { questions: 40, n: 2000 }); return r.ok && r.pay?.kind === 'credits' && r.pay.amount === 3; })());
T('L2', 'Υπάρχων Pro (2026): απλή έρευνα έως 10 ερωτ. = 1 credit, έως 2.000 προφίλ', cost(lp as any, 10, 2000) === 1);
T('L3', 'Υπάρχων Starter (2026): έως 1.000 προφίλ (όπως σήμερα)', checkRun(CATALOG[legacyPlanFor('starter')], { credits_month: 30, now: NOW }, { questions: 10, n: 1000 }).ok);
T('L4', 'Legacy εκδόσεις ≠ νέα έκδοση', lp.version === '2026.1' && pro.version === '2027.1');

// ——— AI / λειτουργίες ———
T('A1', 'Insights σε όλα τα πακέτα (One εισαγωγικά)', Object.values(CATALOG).every((p) => p.insights) && one.insights === 'intro' && explore.insights === 'full');
T('A2', 'One & Explore: χωρίς Advisor', !can(one, 'advisor_report') && !can(one, 'advisor_chat') && !can(explore, 'advisor_report') && !can(explore, 'advisor_chat'));
T('A3', 'Launch: έκθεση + 3 μηνύματα ΜΟΝΟ στην Plus', (() => { const p = advisorAllowance(launch, 'plus'), b = advisorAllowance(launch, 'basic'); return p.initial_report && p.msgs === 3 && !b.initial_report && b.msgs === 0; })());
T('A4', 'Growth: 5 μηνύματα ανά Plus', advisorAllowance(growth, 'plus').msgs === 5);
T('A5', 'Μηνιαία όρια: Starter 30 · Pro 100 (+Personas) · Business 250 (+Personas)', advisorAllowance(starter, 'plus').msgs === 30 && pro.advisor.msgs_month === 100 && pro.advisor.shared_with_personas === true && business.advisor.msgs_month === 250);
T('A6', 'Strategic Intelligence μόνο Business/Enterprise', can(business, 'strategic') && can(enterprise, 'strategic') && !can(pro, 'strategic') && !can(starter, 'strategic') && !can(growth, 'strategic'));
T('A7', 'Συγκριτικές Pro: 3/μήνα, έως 3 έρευνες', pro.comparisons?.per_month === 3 && pro.comparisons.max_studies === 3);
T('A8', 'Personas μόνο Pro/Business/Enterprise', can(pro, 'personas') && can(business, 'personas') && !can(starter, 'personas') && !can(growth, 'personas'));

// ——— A/B ———
T('B1', 'Growth A/B 2 εκδοχές = 2 Plus δικαιώματα', abCost(growth, 2, 'plus').rights?.plus === 2);
T('B2', 'Growth A/B 3 εκδοχές → ΟΧΙ', !abCost(growth, 3, 'plus').ok);
T('B3', 'Starter A/B 2 × Basic = 2 credits · Pro 4 × Plus = 12', abCost(starter, 2, 'basic').credits === 2 && abCost(pro, 4, 'plus').credits === 12);
T('B4', 'Explore χωρίς A/B', !abCost(explore, 2, 'basic').ok);

// ——— Εξαγωγές ———
T('E1', 'One/Explore/Launch: μόνο PDF', [one, explore, launch].every((p) => p.exports.length === 1 && p.exports[0] === 'pdf'));
T('E2', 'Growth/Starter: PDF + συγκεντρωτικά CSV', [growth, starter].every((p) => p.exports.join() === 'pdf,csv_agg'));
T('E3', 'Pro/Business: + ατομικά δεδομένα CSV/Excel/SPSS', [pro, business].every((p) => ['csv_rows', 'xlsx', 'spss'].every((e) => p.exports.includes(e as any))));
T('E4', 'White-label & executive μόνο Business/Enterprise', can(business, 'export:white_label') && !can(pro, 'export:white_label'));

// ——— Studio & διατήρηση ———
T('S1', 'Προπληρωμένα: 12 μήνες από την ολοκλήρωση (όχι 30 ημέρες)', retentionUntil(explore, { completed_at: '2027-01-10T00:00:00Z' })?.slice(0, 10) === '2028-01-10');
T('S2', 'Συνδρομή ενεργή: χωρίς λήξη · μετά τη λήξη +12 μήνες', retentionUntil(pro, { completed_at: NOW }) === null && retentionUntil(pro, { completed_at: NOW, subscription_ended_at: '2027-06-01T00:00:00Z' })?.slice(0, 10) === '2028-06-01');
T('S3', 'Φάκελοι/projects/αποθηκευμένα κοινά: Starter και άνω', can(starter, 'studio_folders') && can(starter, 'saved_audiences') && !can(growth, 'studio_folders'));
T('S4', 'Κοινόχρηστο workspace: Pro (βασικό), Business (εταιρικό)', can(pro, 'shared_workspace') && !can(pro, 'company_workspace') && can(business, 'company_workspace') && !can(starter, 'shared_workspace'));
T('S5', 'Χρήστες: Pro 3 · Business 10', pro.users === 3 && business.users === 10);

// ——— Καταμέτρηση ερωτήσεων ———
T('Q1', 'Πίνακας 12 γραμμών = 3 ερωτήσεις · απλή = 1', countQuestions([{ type: 'grid', rows: new Array(12).fill('x') }, { type: 'single' }]) === 4);
T('Q2', 'smallestTypeFor: 5/300 Quick · 11/500 Plus · 50/2001 Strategic', smallestTypeFor(5, 300) === 'quick' && smallestTypeFor(11, 500) === 'plus' && smallestTypeFor(50, 2001) === 'strategic');
T('W1', 'Όρια νέων αναζητήσεων (D-015): Quick 2 · Basic 2 · Plus 4 · Deep 8 · Strategic 12 · ρυθμιζόμενα από admin · άκυρη ρύθμιση αγνοείται',
  searchBudget('quick') === 2 && searchBudget('basic') === 2 && searchBudget('plus') === 4 && searchBudget('deep') === 8 && searchBudget('strategic') === 12
  && searchBudget('plus', { plus: 6 }) === 6 && searchBudget('plus', { plus: -1 }) === 4 && searchBudget('deep', { deep: NaN }) === 8);

console.log(`\n${pass}/${pass + fail} ΠΕΡΑΣΑΝ${fail ? ` — ${fail} ΑΠΕΤΥΧΑΝ` : ''}`);
if (fail) process.exit(1);
