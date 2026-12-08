// HYPERADAR 2027 — ΕΝΔΕΙΚΤΙΚΑ δεδομένα (fixtures) για την οπτική αξιολόγηση του Studio και του Admin στην προεπισκόπηση.
// ΔΕΝ είναι πραγματικοί πελάτες, έρευνες ή οικονομικά στοιχεία. Φορτώνονται ΜΟΝΟ εκτός παραγωγής (page.tsx) και
// εμφανίζονται ΠΑΝΤΑ με σήμανση «Ενδεικτικά δεδομένα». Καμία ανάγνωση ή εγγραφή στη βάση.
import type { PlanId } from './plans2027';

export type FxStudy = { id: string; title: string; brief: string; type: 'quick' | 'basic' | 'plus' | 'deep' | 'strategic'; status: 'draft' | 'queued' | 'running' | 'completed' | 'failed'; created: string; n?: number; audience?: string; project?: string; retention?: string; insights?: boolean; advisor?: boolean };
export type FxJob = { id: string; title: string; type: string; stage: number; total: number; stages: string[]; started: string };
export type StudioVM = {
  fixture?: string; account: string; role?: string;
  plan: { id: PlanId | null; name: string; family: 'prepaid' | 'subscription' | 'enterprise' | 'none'; status: 'active' | 'cancelling' | 'past_due' | 'expired' | 'none'; until?: string; renews?: string };
  credits?: { month: number; monthTotal: number; monthExpires?: string; extra: number; extraExpires?: string };
  rights?: { quick?: number; basic?: number; plus?: number; expires?: string };
  units?: { used: number; total: number; label: string };
  personasNew?: { used: number; total: number };
  intel?: { comparisons?: [number, number]; strategic?: [number, number] };
  jobs: FxJob[]; studies: FxStudy[];
  projects: { name: string; studies: number; updated: string; restricted?: boolean }[];
  audiences: { name: string; detail: string; used: number }[];
  analyses: { title: string; kind: 'comparison' | 'strategic' | 'executive'; studies: number; date: string }[];
  personas: { name: string; detail: string; study: string }[];
  exports: string[];
  team?: { name: string; role: string }[];
  problem?: string;
};

const STAGES = ['Στην ουρά', 'Ερωτηματολόγιο & δείγμα', 'Απαντήσεις', 'Έλεγχος ποιότητας', 'Συνθετικά προφίλ', 'Αποθήκευση'];
const base = { jobs: [], studies: [], projects: [], audiences: [], analyses: [], personas: [], exports: [] };
const S = (o: Partial<FxStudy> & Pick<FxStudy, 'id' | 'title' | 'type' | 'status' | 'created'>): FxStudy => ({ brief: '', ...o });

const PRO_STUDIES: FxStudy[] = [
  S({ id: 'f1', title: 'Νέα σειρά κρέμας προσώπου: τιμή και κανάλι διάθεσης', brief: 'Ποια τιμή αντέχει μια κρέμα προσώπου 50 ml με φυσικά συστατικά και από πού θα την αγόραζαν γυναίκες 25–54;', type: 'deep', status: 'completed', created: '2026-12-05T10:12:00Z', n: 1500, audience: 'Γυναίκες 25–54, πανελλαδικά', project: 'Λανσάρισμα 2027', insights: true, advisor: true }),
  S({ id: 'f2', title: 'Συνδρομή γευμάτων για εργαζόμενους: πρόθεση και συχνότητα', brief: 'Θα πλήρωναν εργαζόμενοι στην Αττική για εβδομαδιαία συνδρομή έτοιμων γευμάτων; Πόσο συχνά και σε ποια τιμή;', type: 'plus', status: 'completed', created: '2026-12-02T08:40:00Z', n: 1000, audience: 'Εργαζόμενοι 25–44, Αττική', project: 'Πελάτης: Foodbox', insights: true, advisor: true }),
  S({ id: 'f3', title: 'Μήνυμα καμπάνιας: «φτιαγμένο εδώ» ή «δοκιμασμένο από ειδικούς»;', brief: 'Σύγκριση δύο εκδοχών μηνύματος για νέο απορρυπαντικό.', type: 'plus', status: 'completed', created: '2026-11-27T15:05:00Z', n: 800, audience: 'Υπεύθυνοι αγορών νοικοκυριού', project: 'Λανσάρισμα 2027', insights: true }),
  S({ id: 'f4', title: 'Γνώση μάρκας μετά την καμπάνια φθινοπώρου', brief: 'Πόσοι θυμούνται τη μάρκα και από πού την είδαν;', type: 'basic', status: 'completed', created: '2026-11-18T09:30:00Z', n: 500, audience: 'Γενικός πληθυσμός 18–64', project: 'Brand tracking', insights: true }),
  S({ id: 'f5', title: 'Ηλεκτρικά πατίνια: εμπόδια αγοράς', brief: 'Τι εμποδίζει νέους 18–34 να αγοράσουν ηλεκτρικό πατίνι;', type: 'basic', status: 'completed', created: '2026-11-10T12:00:00Z', n: 500, audience: 'Άνδρες και γυναίκες 18–34' }),
  S({ id: 'f6', title: 'Υπηρεσία κατοικίδιων κατ’ οίκον', brief: 'Υπάρχει ζήτηση για κτηνίατρο στο σπίτι στη Θεσσαλονίκη;', type: 'plus', status: 'draft', created: '2026-12-07T18:22:00Z', audience: 'Κάτοχοι κατοικίδιων, Θεσσαλονίκη' })
];

export const STUDIO_FIXTURES: Record<string, StudioVM> = {
  new: { ...base, fixture: 'new', account: 'Νέος χρήστης (ενδεικτικό)', plan: { id: 'explore', name: 'Explore', family: 'prepaid', status: 'active', until: '2027-01-07' }, rights: { basic: 4, expires: '2027-01-07' }, exports: ['PDF'] },
  few: { ...base, fixture: 'few', account: 'Μικρή επιχείρηση (ενδεικτικό)', plan: { id: 'growth', name: 'Growth', family: 'prepaid', status: 'active', until: '2026-12-29' }, rights: { basic: 3, plus: 2, expires: '2026-12-29' }, units: { used: 3, total: 15, label: 'μηνύματα Advisor (5 ανά Plus)' },
    studies: [S({ id: 'g1', title: 'Σπιτικά γλυκά σε βαζάκι: ποιοι θα τα αγόραζαν;', brief: 'Θέλω να πουλήσω σπιτικά γλυκά κουταλιού online. Ποιο κοινό και σε ποια τιμή;', type: 'plus', status: 'completed', created: '2026-12-03T11:00:00Z', n: 1000, audience: 'Γενικός πληθυσμός 25–64', insights: true, advisor: true }),
      S({ id: 'g2', title: 'Συσκευασία δώρου για τα Χριστούγεννα', brief: 'Ποια συσκευασία δώρου προτιμούν;', type: 'basic', status: 'completed', created: '2026-12-01T16:20:00Z', n: 500, audience: 'Γυναίκες 25–54', insights: true }),
      S({ id: 'g3', title: 'Τιμή για σετ δοκιμής', type: 'basic', status: 'completed', created: '2026-11-30T10:00:00Z', n: 500, audience: 'Γενικός πληθυσμός', insights: true })],
    exports: ['PDF', 'Συγκεντρωτικό CSV'] },
  pro: { ...base, fixture: 'pro', account: 'Agency (ενδεικτικό)', role: 'Κάτοχος', plan: { id: 'pro', name: 'Pro', family: 'subscription', status: 'active', renews: '2027-01-05' },
    credits: { month: 62, monthTotal: 100, monthExpires: '2027-01-05', extra: 10, extraExpires: '2027-11-20' }, units: { used: 41, total: 100, label: 'μονάδες Advisor & Personas' }, personasNew: { used: 7, total: 20 }, intel: { comparisons: [2, 3] },
    jobs: [{ id: 'j1', title: 'Νέα γεύση παγωτού: αποδοχή και τιμή', type: 'deep', stage: 2, total: 6, stages: STAGES, started: '2026-12-08T07:58:00Z' }],
    studies: PRO_STUDIES,
    projects: [{ name: 'Λανσάρισμα 2027', studies: 2, updated: '2026-12-05' }, { name: 'Πελάτης: Foodbox', studies: 1, updated: '2026-12-02' }, { name: 'Brand tracking', studies: 1, updated: '2026-11-18' }],
    audiences: [{ name: 'Γυναίκες 25–54, πανελλαδικά', detail: '1.500 προφίλ · όλες οι περιοχές', used: 3 }, { name: 'Εργαζόμενοι 25–44, Αττική', detail: '1.000 προφίλ · Αττική', used: 1 }],
    analyses: [{ title: 'Κρέμα προσώπου: Deep vs συνδρομή γευμάτων — κοινά μοτίβα τιμής', kind: 'comparison', studies: 2, date: '2026-12-06' }],
    personas: [{ name: 'Ελένη, 38, λογίστρια', detail: 'Αγοράζει από φαρμακείο, ευαίσθητη στην τιμή', study: 'Νέα σειρά κρέμας προσώπου' }, { name: 'Νίκος, 29, developer', detail: 'Παραγγέλνει φαγητό 3 φορές την εβδομάδα', study: 'Συνδρομή γευμάτων' }],
    exports: ['PDF', 'Συγκεντρωτικό CSV', 'Ατομικά δεδομένα CSV (Excel)', 'SPSS'],
    team: [{ name: 'Μαρία Κ.', role: 'Κάτοχος' }, { name: 'Γιώργος Π.', role: 'Ερευνητής' }, { name: 'Άννα Λ.', role: 'Ερευνητής' }] },
  business: { ...base, fixture: 'business', account: 'Εταιρεία τροφίμων (ενδεικτικό)', role: 'Διαχειριστής', plan: { id: 'business', name: 'Business', family: 'subscription', status: 'active', renews: '2027-03-01' },
    credits: { month: 132, monthTotal: 200, monthExpires: '2026-12-31', extra: 0 }, units: { used: 118, total: 250, label: 'μονάδες Advisor & Personas' }, personasNew: { used: 22, total: 60 }, intel: { comparisons: [1, 3], strategic: [7, 10] },
    jobs: [{ id: 'j2', title: 'Στρατηγική 2027: νέες κατηγορίες προϊόντων', type: 'strategic', stage: 4, total: 6, stages: STAGES, started: '2026-12-08T07:40:00Z' }],
    studies: [S({ id: 'b1', title: 'Ετήσια εικόνα κατηγορίας: γαλακτοκομικά', brief: 'Συνήθειες αγοράς, κανάλια και κριτήρια επιλογής στα γαλακτοκομικά.', type: 'strategic', status: 'completed', created: '2026-12-01T09:00:00Z', n: 5000, audience: 'Υπεύθυνοι αγορών νοικοκυριού', project: 'Στρατηγική 2027', insights: true, advisor: true }), ...PRO_STUDIES.slice(0, 4).map((x) => ({ ...x, id: 'b' + x.id }))],
    projects: [{ name: 'Στρατηγική 2027', studies: 3, updated: '2026-12-06' }, { name: 'Νέα προϊόντα', studies: 2, updated: '2026-12-05' }, { name: 'Διοίκηση — εμπιστευτικό', studies: 1, updated: '2026-11-29', restricted: true }],
    audiences: [{ name: 'Υπεύθυνοι αγορών νοικοκυριού', detail: '5.000 προφίλ · πανελλαδικά', used: 4 }],
    analyses: [{ title: 'Στρατηγικές επιλογές 2027: σύνθεση 6 ερευνών και εταιρικών δεδομένων', kind: 'strategic', studies: 6, date: '2026-12-06' }, { title: 'Executive report για το Δ.Σ. — Δεκέμβριος', kind: 'executive', studies: 4, date: '2026-12-04' }],
    personas: [{ name: 'Σοφία, 44, μητέρα δύο παιδιών', detail: 'Ψωνίζει μία φορά την εβδομάδα σε σούπερ μάρκετ', study: 'Ετήσια εικόνα κατηγορίας' }],
    exports: ['PDF', 'Συγκεντρωτικό CSV', 'Ατομικά δεδομένα CSV (Excel)', 'SPSS', 'White-label αναφορές', 'Executive reports'],
    team: [{ name: 'Δ. Αλεξίου', role: 'Κάτοχος' }, { name: 'Κ. Μαρκου', role: 'Διαχειριστής' }, { name: 'Ε. Σταύρου', role: 'Ερευνητής' }, { name: 'Π. Νικολάου', role: 'Ερευνητής' }, { name: 'Λ. Γεωργίου', role: 'Αναγνώστης' }] },
  expired: { ...base, fixture: 'expired', account: 'Πρώην συνδρομητής (ενδεικτικό)', plan: { id: 'starter', name: 'Starter', family: 'subscription', status: 'expired', until: '2026-11-30' },
    studies: PRO_STUDIES.slice(1, 5).map((x) => ({ ...x, retention: '2027-11-30' })), exports: ['PDF', 'Συγκεντρωτικό CSV'] },
  running: { ...base, fixture: 'running', account: 'Χρήστης με έρευνα σε εξέλιξη (ενδεικτικό)', plan: { id: 'launch', name: 'Launch', family: 'prepaid', status: 'active', until: '2027-01-02' }, rights: { basic: 2, plus: 1, expires: '2027-01-02' }, units: { used: 0, total: 3, label: 'μηνύματα Advisor στην Plus' },
    jobs: [{ id: 'j3', title: 'Κατάστημα ποδηλάτων: τι θέλουν οι πελάτες από το service;', type: 'basic', stage: 3, total: 6, stages: STAGES, started: '2026-12-08T08:05:00Z' }],
    studies: [S({ id: 'r1', title: 'Κατάστημα ποδηλάτων: τι θέλουν οι πελάτες από το service;', type: 'basic', status: 'running', created: '2026-12-08T08:05:00Z', n: 500, audience: 'Ποδηλάτες 18–54' })], exports: ['PDF'] },
  error: { ...base, fixture: 'error', account: 'Ενδεικτικός λογαριασμός', plan: { id: null, name: '—', family: 'none', status: 'none' }, problem: 'temporary' }
};
STUDIO_FIXTURES.one = { ...base, fixture: 'one', account: 'Πρώτη γνωριμία (ενδεικτικό)', plan: { id: 'one', name: 'One', family: 'prepaid', status: 'active', until: '2027-01-07' }, rights: { quick: 1, expires: '2027-01-07' }, exports: ['PDF'] };
STUDIO_FIXTURES.starter = { ...base, fixture: 'starter', account: 'Μικρομεσαία επιχείρηση (ενδεικτικό)', plan: { id: 'starter', name: 'Starter', family: 'subscription', status: 'active', renews: '2027-01-03' },
  credits: { month: 18, monthTotal: 30, monthExpires: '2027-01-03', extra: 0 }, units: { used: 9, total: 30, label: 'μηνύματα Advisor' },
  studies: PRO_STUDIES.slice(1, 5), projects: [{ name: 'Πελάτης: Foodbox', studies: 1, updated: '2026-12-02' }, { name: 'Brand tracking', studies: 1, updated: '2026-11-18' }],
  audiences: [{ name: 'Εργαζόμενοι 25–44, Αττική', detail: '1.000 προφίλ · Αττική', used: 1 }], exports: ['PDF', 'Συγκεντρωτικό CSV'] };
STUDIO_FIXTURES.enterprise = { ...STUDIO_FIXTURES.business, fixture: 'enterprise', account: 'Όμιλος (ενδεικτικό)', plan: { id: 'enterprise', name: 'Enterprise', family: 'enterprise', status: 'active', renews: '2027-09-01' },
  credits: { month: 640, monthTotal: 1000, monthExpires: '2026-12-31', extra: 0 }, units: { used: 410, total: 1000, label: 'μονάδες Advisor & Personas (κατά σύμβαση)' }, personasNew: { used: 31, total: 150 }, intel: { comparisons: [6, 10], strategic: [18, 25] } };
// Ετικέτες προεπισκόπησης: όλα τα συμφωνημένα πακέτα + ειδικές καταστάσεις
export const STUDIO_FIXTURE_LABELS: [string, string][] = [['one', 'One'], ['new', 'Explore · νέος χρήστης'], ['running', 'Launch · έρευνα σε εξέλιξη'], ['few', 'Growth'], ['starter', 'Starter'], ['pro', 'Pro'], ['business', 'Business'], ['enterprise', 'Enterprise'], ['expired', 'Ληγμένο πακέτο'], ['error', 'Προσωρινό πρόβλημα']];

// ── Admin ──
export const ADMIN_FIXTURE = {
  period: 'Τελευταίες 30 ημέρες (ενδεικτικά)',
  customers: { total: 412, paying: 138, new30: 57, churn30: 6 },
  revenue: { gross30: 18640, net30: 14270, mrr: 9870, prepaid30: 4210 },
  sales: [{ plan: 'One', n: 64, gross: 576 }, { plan: 'Explore', n: 52, gross: 1508 }, { plan: 'Launch', n: 29, gross: 1131 }, { plan: 'Growth', n: 13, gross: 1027 }, { plan: 'Starter', n: 48, gross: 4752 }, { plan: 'Pro', n: 27, gross: 7830 }, { plan: 'Business', n: 4, gross: 1996 }],
  margin: [{ plan: 'Explore', net: 23.39, ai: 0.62 }, { plan: 'Growth', net: 63.71, ai: 2.31 }, { plan: 'Starter', net: 79.84, ai: 4.4 }, { plan: 'Pro', net: 233.87, ai: 12.6 }, { plan: 'Business', net: 402.42, ai: 24.1 }],
  ai: { cost30: 812.4, byFn: [['Εκτιμήσεις απαντήσεων', 286.2], ['Σχεδιασμός & έλεγχος ποιότητας', 171.9], ['Αναζητήσεις', 118.7], ['Advisor', 97.3], ['Strategic', 64.8], ['Φωτογραφίες Personas', 41.2], ['Λοιπά', 32.3]] as [string, number][], failed30: 37, downgrades30: 0 },
  studies: { total30: 1964, byType: [['Quick', 61], ['Basic', 1012], ['Plus', 611], ['Deep', 236], ['Strategic', 44]] as [string, number][], avgMin: { basic: 1.6, plus: 2.4, deep: 4.1, strategic: 6.3 } },
  costByType: [['Quick', 61, 0.06], ['Basic', 1012, 0.11], ['Plus', 611, 0.29], ['Deep', 236, 0.62], ['Strategic', 44, 1.31]] as [string, number, number][],
  errors: [{ at: '2026-12-08T06:12:00Z', what: 'OpenAI 429 (όριο ρυθμού)', detail: 'Η ουρά περίμενε 40″ και συνέχισε· καμία χαμένη έρευνα' }, { at: '2026-12-07T22:41:00Z', what: 'Αποτυχία έρευνας Deep', detail: 'Λήξη χρόνου στο βήμα «Απαντήσεις» μετά από 3 προσπάθειες · τα credits αποδεσμεύτηκαν' }],
  queue: { running: 6, queued: 11, max: 8, waitP50s: 42, failed24h: 2, paused: false },
  alerts: [
    { tone: 'warn' as const, title: '3 πληρωμές σε εκκρεμότητα', text: 'Συνδρομές Pro/Starter με αποτυχημένη πληρωμή — το Polar ξαναδοκιμάζει. Δεν δόθηκαν νέα credits.' },
    { tone: 'info' as const, title: '1 δεύτερη αγορά One', text: 'Ένας πελάτης αγόρασε δεύτερη φορά το One. Δόθηκε κανονικά — προτείνεται επιστροφή χρημάτων.' },
    { tone: 'bad' as const, title: 'Η βάση πλησιάζει το όριο του πακέτου', text: '412 MB από 500 MB (82%).' }
  ],
  infra: { dbMB: 412, dbLimitMB: 500, storageMB: 38, tables: [['hyperadar_studies', 186], ['hyperadar_job_parts', 94], ['hyperadar_ai_costs', 41], ['hyperadar_ledger', 22]] as [string, number][] },
  audit: [
    { at: '2026-12-07T19:22:00Z', who: 'admin', what: 'Ρύθμιση ουράς', detail: 'global_max_running: 6 → 8' },
    { at: '2026-12-06T11:05:00Z', who: 'admin', what: 'Διόρθωση credits', detail: 'Λογαριασμός …4f2a: +10 extra · «αποζημίωση αποτυχημένης έρευνας»' },
    { at: '2026-12-05T09:40:00Z', who: 'σύστημα', what: 'Νέα έκδοση ρυθμίσεων μοντέλων', detail: '#3 — Strategic: astra low' }
  ]
};
