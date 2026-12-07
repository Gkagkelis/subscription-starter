// HYPERADAR 2027 — Φάση 4 · τεστ κανόνων ουράς, ρόλων χώρων εργασίας και «μίας πηγής αλήθειας» (χωρίς βάση, χωρίς AI)
import { planStages, nextStage, kindFor, classify, backoff, degraded, viewOf, ceilingFor, maxParallelFor, stageLabel, CHUNK } from '../lib/hyperadar/queue';
import { permits, seatsOf, kindOf, hashToken, newInviteToken, ROLES_BY_KIND } from '../lib/hyperadar/workspaces';
import { fromMicrodata, singleSourceGaps } from '../lib/hyperadar/single';
import { toMQ } from '../lib/hyperadar/microdata';
import { allocate, rng } from '../lib/hyperadar/microcore';
import { CATALOG } from '../lib/hyperadar/plans2027';
import { planLegacyImport } from '../lib/hyperadar/legacyImport';
import { clientSources, REGISTRY } from '../lib/hyperadar/sources';
import { deprecationReport, mapModel, modelMap } from '../lib/hyperadar/models';
import { evaluate } from '../lib/hyperadar/modelEval';
import { buildReport, SIMULATION_NOTICE } from '../lib/hyperadar/reports';
import { panelValue } from '../lib/hyperadar/panelValue';

let pass = 0, fail = 0;
const ok = (id: string, c: boolean, d = '') => { if (c) { pass++; console.log('✓ ' + id); } else { fail++; console.log('✗ ' + id + ' ' + d); } };

// ── βήματα ──
const s100 = planStages('deep', 100, true);
ok('Q-s1 Strategic 100 ερωτήσεις → start + 13 ομάδες + έλεγχος + προφίλ + αποθήκευση', s100.length === 17 && s100[0] === 'start' && s100[13] === 'chunk:12' && s100.slice(-3).join() === 'qc,micro,save', s100.join());
ok('Q-s2 απλή έρευνα → run · save (χωρίς προφίλ όταν το πακέτο δεν έχει εξαγωγή ανά ερωτώμενο)', planStages('run', 10, false).join() === 'run,save');
ok('Q-s3 επόμενο βήμα / τέλος', nextStage(s100, 'chunk:12') === 'qc' && nextStage(s100, 'save') === null);
ok('Q-s4 A/B → πάντα απλή εκτέλεση · εισαγόμενο με πίνακα → Βαθιά', kindFor([{ type: 'single' }, { type: 'grid' }], 2) === 'run' && kindFor([{ type: 'single' }, { type: 'grid' }, { type: 'likert' }], 0) === 'deep');
ok('Q-s5 ετικέτες στα ελληνικά, πραγματικά βήματα', stageLabel('chunk:3', s100) === 'Εκτιμήσεις απαντήσεων — ομάδα 4 από 13' && stageLabel('micro') .includes('προφίλ') && CHUNK === 8);

// ── αποτυχίες ──
const c429 = classify(null, [{ status: 429, retry_after: 40 }], 0, 0);
ok('Q-c1 429 → προσωρινό + παύση νέων εκκινήσεων + αναμονή ≥ Retry-After', c429.transient && c429.pause_ai === 40 && c429.delay >= 40);
ok('Q-c2 δίκτυο/5xx → προσωρινό χωρίς παύση', classify(new Error('fetch failed'), [], 1).transient && !classify(new Error('fetch failed'), [], 1).pause_ai && classify(null, [{ status: 503 }], 0).transient);
ok('Q-c3 λάθος εισόδου → μόνιμο (καμία άσκοπη επανάληψη)', classify(new Error('bad_input: x'), [], 0).transient === false);
ok('Q-c4 εκθετική αναμονή με ανώτατο 10′', backoff(0) >= 15 && backoff(1) >= 30 && backoff(3) >= 120 && backoff(20) <= 607);
ok('Q-c5 «υποβαθμισμένο» βήμα μόνο με 429/5xx/δίκτυο', degraded([{ status: 429 }]) && degraded([{ status: 0 }]) && !degraded([{ status: 400 }]) && !degraded([]));

// ── όρια ──
ok('Q-l1 ανώτατο κόστος ανά τύπο · A/B × εκδοχές', ceilingFor('strategic') === 3 && ceilingFor('basic') === 0.4 && ceilingFor('plus', 3) === 2.4);
ok('Q-l2 ταυτόχρονες ανά πακέτο: Starter 1 · Pro 2 · Business 3 · Enterprise 5 · προπληρωμένα 1', maxParallelFor(CATALOG.starter) === 1 && maxParallelFor(CATALOG.pro) === 2 && maxParallelFor(CATALOG.business) === 3 && maxParallelFor(CATALOG.enterprise) === 5 && maxParallelFor(CATALOG.growth) === 1);

// ── πρόοδος για τον πελάτη ──
const v1 = viewOf({ job: 'j', study: 's', status: 'queued', stage: 'start', position: 3 }, s100);
const v2 = viewOf({ job: 'j', study: 's', status: 'running', stage: 'chunk:2', stage_no: 3, stage_total: 17 }, s100);
const v3 = viewOf({ status: 'failed' }); const v4 = viewOf({ status: 'retry_wait', started_at: 'x', stage: 'chunk:1' }, s100);
ok('Q-v1 στην ουρά: θέση + «μπορείς να κλείσεις τη σελίδα»', v1.stage === 'queued' && v1.position === 3 && /κλείσεις τη σελίδα/.test(v1.message) && v1.can_cancel);
ok('Q-v2 σε εξέλιξη: πραγματικό βήμα 3/17', v2.step === 3 && v2.steps === 17 && v2.label.startsWith('Εκτιμήσεις'));
ok('Q-v3 αποτυχία: «δεν χρεώθηκες» · νέα προσπάθεια: μήνυμα ζήτησης, όχι σφάλμα', /δεν χρεώθηκες/.test(v3.message) && !v3.charged && /συνεχίζει αυτόματα/.test(v4.message));

// ── ρόλοι ──
const B = { kind: 'company' as const, entitled: true, plan: CATALOG.business }, P = { kind: 'shared_basic' as const, entitled: true, plan: CATALOG.pro };
ok('Q-r1 Business: viewer μόνο ανάγνωση/εξαγωγή · member τρέχει έρευνες · admin διαχειρίζεται μέλη', permits('viewer', 'view', B) && permits('viewer', 'export', B) && !permits('viewer', 'run', B)
  && permits('member', 'run', B) && !permits('member', 'manage_members', B) && permits('admin', 'manage_members', B) && !permits('admin', 'billing', B) && permits('owner', 'billing', B));
ok('Q-r2 εταιρικά δεδομένα: μόνο owner/admin ανεβάζουν, member χρησιμοποιεί τη μνήμη · Pro καθόλου', permits('admin', 'corporate_data', B) && !permits('member', 'corporate_data', B) && permits('member', 'corporate_memory', B) && !permits('owner', 'corporate_data', P) && !permits('member', 'corporate_memory', P));
ok('Q-r3 Pro: μόνο owner/member· ρόλοι Business δεν ισχύουν (admin → μόνο ανάγνωση)', ROLES_BY_KIND.shared_basic.join() === 'owner,member' && permits('member', 'run', P) && !permits('admin', 'run', P) && permits('admin', 'view', P));
ok('Q-r4 υποβάθμιση/λήξη → όλα για ανάγνωση, τίποτα δεν σβήνεται', !permits('owner', 'run', { ...B, entitled: false }) && permits('member', 'view', { ...B, entitled: false }) && permits('viewer', 'export', { ...B, entitled: false }));
ok('Q-r5 θέσεις: Pro 3 · Business 10 · Enterprise από σύμβαση · τύπος χώρου', seatsOf(CATALOG.pro) === 3 && seatsOf(CATALOG.business) === 10 && seatsOf(CATALOG.enterprise, { meta: { seats: 40 } } as any) === 40 && kindOf(CATALOG.starter) === 'personal' && kindOf(CATALOG.business) === 'company');
ok('Q-r6 Personas/Strategic ακολουθούν το πακέτο', permits('member', 'persona', B) && !permits('member', 'persona', { ...P, plan: CATALOG.starter }) && permits('member', 'strategic', B) && permits('member', 'strategic', P));
const t = newInviteToken();
ok('Q-r7 πρόσκληση: τυχαίος σύνδεσμος, στη βάση μόνο hash', t.token.length >= 30 && t.hash === hashToken(t.token) && t.hash !== t.token && t.hash.length === 64);

// ── μία πηγή αλήθειας (D-035 Γ) με τον ΠΡΑΓΜΑΤΙΚΟ κατανεμητή του microdata ──
const L5 = ['Καθόλου', 'Λίγο', 'Μέτρια', 'Αρκετά', 'Πολύ'];
const d = (labels: string[], w: number[]) => { const s = w.reduce((a, b) => a + b, 0); return labels.map((label, i) => ({ label, pct: Math.round((w[i] / s) * 1000) / 10 })); };
const AG = ['<25', '25–39', '40–54', '55+'];
const results: any[] = [
  { id: 'a1', text: 'Συχνότητα', type: 'single', kind: 'estimate', distribution: d(['Συχνά', 'Μερικές', 'Σπάνια', 'Ποτέ'], [31, 28, 26, 15]),
    by_age: Object.fromEntries(AG.map((g, k) => [g, d(['Συχνά', 'Μερικές', 'Σπάνια', 'Ποτέ'], [40 - k * 6, 28, 22 + k * 3, 10 + k * 3])])), by_sex: { 'Άνδρες': d(['Συχνά', 'Μερικές', 'Σπάνια', 'Ποτέ'], [33, 27, 25, 15]), 'Γυναίκες': d(['Συχνά', 'Μερικές', 'Σπάνια', 'Ποτέ'], [29, 29, 27, 15]) } },
  { id: 'a2', text: 'Ενδιαφέρον', type: 'likert', kind: 'estimate', distribution: d(L5, [12, 14, 24, 28, 22]), by_age: Object.fromEntries(AG.map((g, k) => [g, d(L5, [10 + k * 2, 13, 24, 30 - k * 2, 23 - k * 2])])) },
  { id: 'a3', text: 'Γνωρίζεις;', type: 'binary', kind: 'estimate', distribution: d(['Ναι', 'Όχι'], [38, 62]) },
  { id: 'a4', text: 'Τι αγοράζεις;', type: 'multi', kind: 'estimate', distribution: [{ label: 'Φίλτρου', pct: 44.2 }, { label: 'Εσπρέσο', pct: 37.9 }, { label: 'Στιγμιαίο', pct: 29.3 }], multi_avg: 1.1, summary: 'x' },
  { id: 'a5', text: 'Σημαντικότητα', type: 'grid', kind: 'estimate', grid: [{ row: 'Γεύση', dist: d(L5, [3, 5, 11, 33, 48]), t2b: 81, mean: 4.2 }, { row: 'Τιμή', dist: d(L5, [5, 8, 18, 35, 34]), t2b: 69, mean: 3.9 }] },
  { id: 'a6', text: 'Μοίρασε 100%', type: 'sum', kind: 'estimate', shares: [{ row: 'Σούπερ μάρκετ', pct: 52.4, zero: 8.1 }, { row: 'Καφεκοπτείο', pct: 31.2, zero: 22.5 }, { row: 'Online', pct: 16.4, zero: 51.3 }] },
  { id: 'a7', text: 'Γιατί;', type: 'open', kind: 'estimate', themes: [{ theme: 'Γεύση', pct: 41.2, quotes: [] }, { theme: 'Τιμή', pct: 28.4, quotes: [] }], none_pct: 12, summary: 'x' },
  { id: 'h1', text: 'Υπόθεση', type: 'single', kind: 'hypothesis' }
];
for (const r of results) if (r.distribution) r.kpi = { label: 'x', value: 0, note: '' };
const N = 1500; const R = rng(7);
const prof = { age: Array.from({ length: N }, () => 1 + Math.floor(R() * 4)), sex: Array.from({ length: N }, () => 1 + Math.floor(R() * 2)), urban: Array.from({ length: N }, () => 1 + Math.floor(R() * 3)), edu: Array.from({ length: N }, () => 1 + Math.floor(R() * 4)), cls: Array.from({ length: N }, () => 1 + Math.floor(R() * 5)) };
const qs = results.map((r) => toMQ(r)).filter(Boolean) as any[];
const a = allocate(qs, prof, {}, 12345);
const pack = { cols: a.cols, rows: a.rows, prof: prof.age.map((_, i) => [prof.age[i], prof.sex[i], prof.urban[i], prof.edu[i], prof.cls[i], 30, 2]) };
const before = singleSourceGaps(results, pack);
const s = fromMicrodata(results, pack);
const after = singleSourceGaps(s.results, pack);
ok('Γ1-a πριν: υπάρχουν μικρές αποκλίσεις συνόλων ↔ προφίλ (όπως στη δοκιμή 0,31/0,67)', before.length > 0 && s.report.max_shift > 0 && s.report.max_shift < 3, JSON.stringify(before.slice(0, 3)) + ' shift ' + s.report.max_shift);
ok('Γ1-b μετά: απόκλιση 0,00 σε ΟΛΑ (σύνολα + ηλικία + φύλο + πίνακες + μοιρασιά + θέματα)', after.length === 0, JSON.stringify(after));
ok('Γ1-c όλα τα είδη ξαναϋπολογίστηκαν (7/7) · η υπόθεση έμεινε ανέγγιχτη · «χωρίς στάθμιση»', s.report.recomputed === 7 && s.results[7].kind === 'hypothesis' && !s.results[7].distribution && s.report.weighting === 'none' && s.report.skipped.length === 0, JSON.stringify(s.report));
const a2 = s.results[1];
ok('Γ1-d ο κύριος δείκτης ξαναϋπολογίζεται από τα ίδια (Top-2-box = Αρκετά + Πολύ)', Math.abs(a2.kpi.value - (a2.distribution[3].pct + a2.distribution[4].pct)) < 0.11 && a2.kpi.label === 'Top-2-box', JSON.stringify(a2.kpi));
const a5 = s.results[4];
ok('Γ1-e πίνακας: top-2-box/μέσος ανά γραμμή από τα ίδια δεδομένα · σύνοψη ενημερώθηκε', a5.grid.every((g: any) => Math.abs(g.t2b - (g.dist[3].pct + g.dist[4].pct)) < 0.11) && /Γεύση/.test(a5.summary));
const a1 = s.results[0];
const ageSum = AG.reduce((acc, g) => acc + (a1.by_age[g]?.[0]?.pct ?? 0), 0);
ok('Γ1-f διασταυρώσεις υπάρχουν για όλες τις ομάδες και αθροίζουν 100 ανά ομάδα', AG.every((g) => Math.abs(a1.by_age[g].reduce((x: number, y: any) => x + y.pct, 0) - 100) < 0.31) && ageSum > 0);
ok('Γ1-g δεύτερη εφαρμογή = ίδιο αποτέλεσμα (σταθερό)', JSON.stringify(fromMicrodata(s.results, pack).results) === JSON.stringify(s.results));

// ── D-033 (P-15): οι 4 δωρεάν έρευνες των παλιών λογαριασμών ──
const NOW = '2027-03-10T10:00:00.000Z', LAUNCH = '2027-03-01T00:00:00.000Z';
const snap = {
  users: [
    { id: 'u-unused', email: 'a@x.gr', created_at: '2026-11-20T10:00:00Z' },          // γράφτηκε, δεν έτρεξε ποτέ έρευνα (καμία γραμμή)
    { id: 'u-partial', email: 'b@x.gr', created_at: '2026-11-21T10:00:00Z' },         // έτρεξε 1 → μένουν 3
    { id: 'u-noraya', email: 'n@noraya.gr', created_at: '2026-10-01T10:00:00Z' },     // χρήστης Noraya — όχι Hyperadar
    { id: 'u-new', email: 'new@x.gr', created_at: '2027-03-05T10:00:00Z' }            // γράφτηκε ΜΕΤΑ το λανσάρισμα
  ],
  hyperadar_credits: [{ user_id: 'u-partial', credits: 3, plan: 'free', period_start: '2026-11-21' }],
  hyperadar_leads: [{ email: 'a@x.gr', user_id: 'u-unused' }, { email: 'b@x.gr', user_id: 'u-partial' }, { email: 'NEW@x.gr', user_id: null }]
};
const lp = planLegacyImport(snap as any, NOW, { launch_date: LAUNCH });
const acc = (id: string) => lp.accounts.find((a) => a.user_id === id);
const grant = (id: string) => lp.ops.find((o) => o.fn === 'hyperadar_grant' && o.args.p_account === id);
ok('P15-a γράφτηκε πριν, δεν χρησιμοποίησε ποτέ → κρατά τις 4 δωρεάν (legacy_free), χωρίς λήξη', acc('u-unused')?.plan_id === 'legacy_free' && acc('u-unused')?.expected.credits === 4 && grant('u-unused')?.args.p_expires === null);
ok('P15-b χρησιμοποίησε 1 → κρατά τις 3 που απομένουν', acc('u-partial')?.expected.credits === 3);
ok('P15-c χρήστης Noraya (χωρίς εγγραφή Hyperadar) → κανένα δικαίωμα · νέος μετά το λανσάρισμα → demo', !acc('u-noraya') && !acc('u-new') && lp.skipped.some((x) => x.user_id === 'u-new' && /demo/.test(x.reason)) && lp.skipped.some((x) => x.user_id === 'u-noraya' && /Noraya/.test(x.reason)));

// ── D-034 (P-16): επώνυμες πηγές ──
const rs = [{ kind: 'measured' }, { kind: 'estimate', evidence: 'direct' }, { kind: 'estimate', evidence: 'none' }, { kind: 'hypothesis' }];
const src = clientSources(rs, [{ id: 'isoc_ec_ib20:I_BUY3', ds: 'isoc_ec_ib20', topic: 'Internet purchases by individuals', label: 'Last online purchase: in the last 3 months', year: '2024', src: 'el' }, { id: 'isoc_ec_ib20:I_BLT12', ds: 'isoc_ec_ib20', topic: 'Internet purchases by individuals', label: 'x', year: '2024' }]);
ok('P16-a επώνυμα ΜΟΝΟ οι πίνακες Eurostat που χρησιμοποιήθηκαν (ένας ανά πίνακα/έτος), με σύνδεσμο, έτος, άδεια και δήλωση προσαρμογής', src.named.length === 1 && src.named[0].url.endsWith('/isoc_ec_ib20/default/table') && src.named[0].year === '2024' && /2011\/833/.test(src.named[0].licence) && /δεν φέρει ευθύνη/.test(src.named[0].notice ?? ''));
ok('P16-b γενική πηγή ΠΟΤΕ ως άμεση μέτρηση ποσοστού → ρόλος «σημείο αναφοράς»', src.named.every((n) => n.role === 'benchmark') && /όχι άμεση μέτρηση/.test(src.named[0].role_label));
ok('P16-c ιστορική βάση: κατηγορία ΧΩΡΙΣ όνομα μέχρι να επιβεβαιωθεί η άδεια · κάθε ερώτηση σε μία κατηγορία', src.categories[0].named === false && !/Viewscope/.test(src.categories[0].label) && src.categories.map((c) => c.questions.join()).join('|') === 'Q1|Q2|Q3|Q4');
ok('P16-d καμία επίσημη πηγή στην έρευνα → καμία επώνυμη · Eurostat «blocked» → καμία', clientSources(rs, []).named.length === 0 && clientSources(rs, [{ id: 'a:b' }], { ...REGISTRY, eurostat: { ...REGISTRY.eurostat, status: 'blocked' } }).named.length === 0);

// ── D-037: μοντέλα ανά λειτουργία, αποσύρσεις, αξιολόγηση ──
const rep = deprecationReport('2026-12-07T12:00:00Z', {});
ok('M-a σήμερα: Insights/Advisor/εκτιμήσεις/αναζήτηση σε μοντέλα που σταματούν 14/1/2027 → «σύντομα» (38 ημέρες)', rep.filter((x) => x.risk === 'soon').length >= 9 && rep.find((x) => x.fn === 'estimate')!.days_left === 38, JSON.stringify(rep.map((x) => [x.fn, x.risk, x.days_left])));
const map = modelMap('{"gpt-4.1-mini":"gpt-6-luna","gpt-4o-mini":"gpt-6-luna","gpt-4.1":"gpt-6-sol","bad key!":"x"}');
const rep2 = deprecationReport('2026-12-07T12:00:00Z', { HYPERADAR_MODEL_MAP: '{"gpt-4.1-mini":"gpt-6-luna","gpt-4o-mini":"gpt-6-luna","gpt-4.1":"gpt-6-sol"}' });
ok('M-b μία ρύθμιση (HYPERADAR_MODEL_MAP) αλλάζει ΟΛΑ τα σημεία · άκυρα κλειδιά αγνοούνται · κενή = καμία αλλαγή', mapModel('gpt-4.1', map) === 'gpt-6-sol' && !('bad key!' in map) && mapModel('gpt-4.1', modelMap('')) === 'gpt-4.1' && rep2.filter((x) => x.risk !== 'ok' && x.fn !== 'image').length === 0, JSON.stringify(rep2.filter((x) => x.risk !== 'ok')));
const est = (q: number, lazy = false) => ({ estimates: [{ id: 'a', pct: lazy ? [20, 20, 30, 30] : [23.4, 31.7, 28.2, 16.7 + q] }, { id: 'b', pct: [41.2, 33.9, 24.9] }] });
const ev = evaluate([
  { fn: 'estimate', model: 'gpt-4.1-mini', case: '1', ms: 4000, tokens: { in: 3000, out: 800 }, output: est(0) },
  { fn: 'estimate', model: 'gpt-4.1-mini', case: '2', ms: 4200, tokens: { in: 3000, out: 800 }, output: est(0) },
  { fn: 'estimate', model: 'gpt-6-luna', case: '1', ms: 2500, tokens: { in: 3000, out: 800 }, output: est(0) },
  { fn: 'estimate', model: 'gpt-6-luna', case: '2', ms: 2600, tokens: { in: 3000, out: 800 }, output: est(0) },
  { fn: 'estimate', model: 'cheap-bad', case: '1', ms: 900, tokens: { in: 3000, out: 800 }, output: est(0, true) }
], { baseline: { estimate: 'gpt-4.1-mini' }, now: '2026-12-07T12:00:00Z' });
ok('M-c αξιολόγηση: προτείνεται το φθηνότερο που ΚΡΑΤΑ την ποιότητα και δεν αποσύρεται (όχι το «φθηνό αλλά κακό»)', ev.pick.estimate.model === 'gpt-6-luna' && ev.rows.find((r) => r.model === 'cheap-bad')!.quality < 0.6 && ev.rows.find((r) => r.model === 'gpt-4.1-mini')!.retiring, JSON.stringify(ev.pick));

// ── Εταιρικές αναφορές ──
const stR = { title: 'Συνδρομή <καφέ>', brief: 'x', results: { results: [{ text: 'Ενδιαφέρον', kind: 'estimate', kpi: { label: 'Top-2-box', value: 55.2 } }, { text: 'Υπ', kind: 'hypothesis' }], confidence_label: 'Κατευθυντική', single_source: { from: 'microdata', n: 1000 }, sources: src }, insights: { answer: { text: 'Υπάρχει ενδιαφέρον.' }, findings: [{ text: 'Στην Q1 το 55,2%.' }] } };
const ex = buildReport(stR, { kind: 'executive' });
const wl = buildReport(stR, { kind: 'white_label', brand: { name: 'ACME', logo_url: 'javascript:alert(1)', color: 'red;x' } });
ok('R1 Executive: σήμανση «προσομοίωση», επίπεδο τεκμηρίωσης, σύνοψη, βασικοί αριθμοί, πηγές με σύνδεσμο · υποθέσεις χωρίς αριθμό · ασφαλές HTML', ex.includes(SIMULATION_NOTICE) && /Κατευθυντική/.test(ex) && /55,2%/.test(ex) && /isoc_ec_ib20/.test(ex) && !/<καφέ>/.test(ex) && !/Υπ<\/td>/.test(ex));
ok('R2 White-label: όνομα πελάτη αντί για Hyperadar, ΑΛΛΑ η σήμανση προσομοίωσης/μεθοδολογία μένουν · επικίνδυνο λογότυπο/χρώμα αγνοούνται', /<b>ACME<\/b>/.test(wl) && wl.includes(SIMULATION_NOTICE) && /Μεθοδολογία/.test(wl) && !/javascript:/.test(wl) && !/red;x/.test(wl));

// ── D-035 Α: μέτρηση αξίας ιστορικής βάσης ──
const pv = panelValue([{ id: 'a', dist: [40, 35, 25] }, { id: 'b', dist: [10, 30, 60] }],
  [{ id: 'a', arm: 'full', dist: [38, 36, 26] }, { id: 'b', arm: 'full', dist: [12, 31, 57] }, { id: 'a', arm: 'no_panel', dist: [33, 33, 34] }, { id: 'b', arm: 'no_panel', dist: [20, 35, 45] }, { id: 'a', arm: 'plain_llm', dist: [20, 30, 50] }, { id: 'b', arm: 'plain_llm', dist: [33, 33, 34] }]);
ok('A3 τυφλή σύγκριση: σφάλμα σε μονάδες, σωστή «πρώτη επιλογή», συσχέτιση σειράς · κέρδος πάνελ = διαφορά σφαλμάτων', pv.arms.full.mae_points! < pv.arms.no_panel.mae_points! && pv.panel_gain_points! > 0 && pv.vs_plain_llm_points! > pv.panel_gain_points! && pv.arms.full.top_choice_hit === 1, JSON.stringify(pv.arms));

console.log(`\n${pass}/${pass + fail} πέρασαν`);
if (fail) process.exit(1);
