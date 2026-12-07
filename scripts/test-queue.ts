// HYPERADAR 2027 — Φάση 4 · τεστ κανόνων ουράς, ρόλων χώρων εργασίας και «μίας πηγής αλήθειας» (χωρίς βάση, χωρίς AI)
import { planStages, nextStage, kindFor, classify, backoff, degraded, viewOf, ceilingFor, maxParallelFor, stageLabel, CHUNK } from '../lib/hyperadar/queue';
import { permits, seatsOf, kindOf, hashToken, newInviteToken, ROLES_BY_KIND } from '../lib/hyperadar/workspaces';
import { fromMicrodata, singleSourceGaps } from '../lib/hyperadar/single';
import { toMQ } from '../lib/hyperadar/microdata';
import { allocate, rng } from '../lib/hyperadar/microcore';
import { CATALOG } from '../lib/hyperadar/plans2027';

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

console.log(`\n${pass}/${pass + fail} πέρασαν`);
if (fail) process.exit(1);
