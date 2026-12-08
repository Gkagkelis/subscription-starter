// HYPERADAR 2027 — Τεστ ετοιμότητας κυκλοφορίας (Final Release Preparation, 8/12/2026).
// Χωρίς δίκτυο, χωρίς AI, χωρίς βάση. Ελέγχει: κανονικά URLs/redirects ανά στάδιο, ότι ο host του Noraya δεν επηρεάζεται,
// φραγμούς παραγωγής, προστασία της live βάσης από τεστ, μυστικά στο repo, συμφωνία τιμών εμφάνισης ↔ χρέωσης, robots/sitemap.
import { readFileSync, readdirSync, statSync } from 'fs';
import { execSync } from 'child_process';
import { join } from 'path';
import { isLive } from '../lib/hyperadar/liveEnv';
import { hyperadarRoute, hxHref, robotsTxt, sitemapXml, PUBLIC_PAGES, pageMeta } from '../lib/hyperadar/publicRoutes';
import { productSpecs } from '../lib/hyperadar/billing';
import { CATALOG } from '../lib/hyperadar/plans2027';
import { periodPrice } from '../lib/hyperadar/pricingView';

let ok = 0, bad = 0;
const t = (name: string, cond: boolean, info = '') => { if (cond) { ok++; console.log(`✓ ${name}`); } else { bad++; console.log(`✗ ${name} ${info}`); } };
const read = (p: string) => readFileSync(p, 'utf8');
const walk = (d: string, out: string[] = []): string[] => { for (const f of readdirSync(d)) { const p = join(d, f); if (f === 'node_modules' || f.startsWith('.')) continue; statSync(p).isDirectory() ? walk(p, out) : out.push(p); } return out; };

// ── 1. Δρομολόγηση ανά στάδιο
const PATHS = ['/', '/pricing', '/demo', '/studio', '/robots.txt', '/sitemap.xml', '/simulator', '/simulator/pricing', '/simulator/pricing/thanks', '/simulator/pricing-2027', '/simulator/demo-2027', '/simulator/studio-2027', '/simulator/admin', '/simulator/admin-2027', '/hyperadar', '/api/hyperadar/ask'];
t('R1 flags κλειστά → καμία αλλαγή σε ΚΑΝΕΝΑ path (η παραγωγή μένει ίδια μετά το merge)', PATHS.every((p) => hyperadarRoute(p, false, false).kind === 'next'));
t('R2 flags κλειστά ακόμη κι αν είναι ανοιχτό μόνο το Studio → καμία αλλαγή', PATHS.every((p) => hyperadarRoute(p, false, true).kind === 'next'));
const A = (p: string) => hyperadarRoute(p, true, false), B = (p: string) => hyperadarRoute(p, true, true);
t('R3 Στάδιο Α: /pricing και /demo → νέες σελίδες (rewrite, το URL μένει καθαρό)', A('/pricing').kind === 'rewrite' && (A('/pricing') as any).to === '/simulator/pricing-2027' && (A('/demo') as any).to === '/simulator/demo-2027');
t('R4 Στάδιο Α: παλιά /simulator/pricing και προσωρινά -2027 → κανονικά URLs με 307 (αναστρέψιμο)', ['/simulator/pricing', '/simulator/pricing-2027', '/simulator/demo-2027'].every((p) => { const r: any = A(p); return r.kind === 'redirect' && r.status === 307; }));
t('R5 Στάδιο Α: /studio και /simulator/studio-2027 → η σημερινή εφαρμογή /simulator (το νέο Studio δεν ανοίγει χωρίς βάση)', (A('/studio') as any).to === '/simulator' && (A('/simulator/studio-2027') as any).to === '/simulator');
t('R6 Στάδιο Β: /studio → νέο Studio · /simulator/studio-2027 → /studio', B('/studio').kind === 'rewrite' && (B('/studio') as any).to === '/simulator/studio-2027' && (B('/simulator/studio-2027') as any).to === '/studio');
t('R7 Η εφαρμογή /simulator, το /simulator/pricing/thanks (επιστροφή από Polar), το admin και τα API ΔΕΝ αλλάζουν σε κανένα στάδιο', ['/simulator', '/simulator/pricing/thanks', '/simulator/admin', '/simulator/admin-2027', '/api/hyperadar/ask', '/hyperadar', '/'].every((p) => A(p).kind === 'next' && B(p).kind === 'next'));
t('R8 τελική κάθετος: /pricing/ ίδιο με /pricing', (A('/pricing/') as any).to === '/simulator/pricing-2027');
t('R9 σύνδεσμοι: χωρίς flags = URLs προεπισκόπησης · Α = /pricing, /demo, /simulator · Β = /studio',
  hxHref('pricing', false, false) === '/simulator/pricing-2027' && hxHref('studio', false, false) === '/simulator/studio-2027' &&
  hxHref('pricing', true, false) === '/pricing' && hxHref('demo', true, false) === '/demo' && hxHref('studio', true, false) === '/simulator' && hxHref('studio', true, true) === '/studio');

// ── 2. Noraya: ο host του Noraya δεν περνά ΠΟΤΕ από τη δρομολόγηση του Hyperadar
const mw = read('middleware.ts');
const hostIf = mw.indexOf("if (host.includes('hyperadar') || forceHyperadarHost())"), routeCall = mw.indexOf('hyperadarRoute(path)');
t('N1 middleware: η δρομολόγηση 2027 καλείται ΜΟΝΟ μέσα στον έλεγχο host του Hyperadar', hostIf > 0 && routeCall > hostIf && mw.indexOf('return await updateSession(request)') > routeCall);
const changed = execSync('git diff --name-only 2df4887 -- . ; git ls-files --others --exclude-standard', { encoding: 'utf8' }).split('\n').filter(Boolean);
const NORAYA = /^(app\/(agenda|archive|situations|scenarios|people|attacks|strategy-room|psychografima|ps|dashboard|account|admin|onboarding|choose-role|invite|about|impact-test|demo|auth|signin|privacy|terms)\/|app\/api\/(?!hyperadar\/)|supabase\/migrations\/|docs\/|vercel\.json$|utils\/)/;
const touched = changed.filter((f) => NORAYA.test(f));
t('N3 κανένα αρχείο του Noraya (σελίδες, API, migrations, cron) δεν άλλαξε σε σχέση με την παραγωγή 2df4887', touched.length === 0, touched.join(', '));
t('N4 το OPENAI_MODEL (Noraya) δεν διαβάζεται από τον κώδικα 2027', !walk('lib/hyperadar').some((f) => /\.tsx?$/.test(f) && /process\.env\.OPENAI_MODEL\b/.test(read(f))));

// ── 3. Φραγμοί «ζωντανού» site. ΕΥΡΗΜΑ 8/12: το hyperadar.eu είναι domain του branch gsrl-build → VERCEL_ENV=preview. Άρα ΟΧΙ VERCEL_ENV μόνο.
const ENV0 = { ...process.env };
const live = (env: Record<string, string | undefined>, host?: string) => { for (const k of ['VERCEL_ENV', 'VERCEL_GIT_COMMIT_REF', 'HYPERADAR_LIVE']) delete process.env[k]; Object.assign(process.env, env); const r = isLive(host); for (const k of ['VERCEL_ENV', 'VERCEL_GIT_COMMIT_REF', 'HYPERADAR_LIVE']) { if (ENV0[k] === undefined) delete process.env[k]; else process.env[k] = ENV0[k]; } return r; };
t('Z1 hyperadar.eu (Preview του gsrl-build) αναγνωρίζεται ως ΖΩΝΤΑΝΟ: από το branch ΚΑΙ από το host (ακόμα κι αν λείπει το ένα)',
  live({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'gsrl-build' }) && live({ VERCEL_ENV: 'preview' }, 'hyperadar.eu') && live({ VERCEL_ENV: 'preview' }, 'www.hyperadar.eu:443') && live({ VERCEL_ENV: 'production' }) && live({ HYPERADAR_LIVE: '1' }));
t('Z2 προεπισκόπηση hyperadar-2027 στο vercel.app → ΟΧΙ ζωντανό (εκεί επιτρέπονται ενδεικτικά δεδομένα)', !live({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'hyperadar-2027' }, 'subscription-starter-git-hyp-062890-vangelis-gkagkelis-projects.vercel.app'));
const gateFiles = walk('app/simulator').concat(walk('app/api/hyperadar'), ['middleware.ts']).filter((f) => /\.(ts|tsx)$/.test(f));
const soleEnvGate = gateFiles.filter((f) => /VERCEL_ENV (===|!==) 'production'/.test(read(f)));
t('Z3 κανένας φραγμός του Hyperadar δεν βασίζεται μόνο στο VERCEL_ENV', soleEnvGate.length === 0, soleEnvGate.join(', '));
for (const [p, needle] of [['app/simulator/pricing-2027/page.tsx', /isLive\(headers\(\)\.get\('host'\)\) && !publicMode\(\)/], ['app/simulator/demo-2027/page.tsx', /isLive\(headers\(\)\.get\('host'\)\) && !publicMode\(\)/], ['app/simulator/studio-2027/page.tsx', /if \(live && !studioMode\(\)/], ['app/simulator/admin-2027/page.tsx', /if \(live && process\.env\.HYPERADAR_ADMIN_2027 !== '1'\)/]] as const)
  t(`P1 ${p.split('/')[2]}: κρυφή στο ζωντανό site χωρίς flag`, needle.test(read(p)));
t('P2 ενδεικτικά δεδομένα (fixtures) Studio/Admin ΠΟΤΕ στο ζωντανό site', ['app/simulator/studio-2027/page.tsx', 'app/simulator/admin-2027/page.tsx'].every((p) => /const fixturesAllowed = !live;/.test(read(p))));
t('P3 πάγκοι αξιολόγησης μοντέλων (model-bench, intel-bench) κλειστοί στο ζωντανό site + μόνο admin', ['app/api/hyperadar/model-bench/route.ts', 'app/api/hyperadar/intel-bench/route.ts'].every((p) => /if \(isLive\(req\.headers\.get\('host'\)\)\) return/.test(read(p)) && /admin/.test(read(p))));
t('P3b API demo/φωτογραφιών/τιμών: κλειστά στο hyperadar.eu πριν το Στάδιο Α (καμία διαρροή τιμών πριν το λανσάρισμα)', ['app/api/hyperadar/demo/route.ts', 'app/api/hyperadar/demo/photo/route.ts', 'app/api/hyperadar/billing/route.ts'].every((p) => /if \(!newPagesVisible\(req\.headers\.get\('host'\)\)\)/.test(read(p))));
t('P3c middleware: η «πρόβα» (HYPERADAR_FORCE_HOST) δεν ενεργοποιείται ποτέ στο ζωντανό', /const forceHyperadarHost = \(\) => !isLive\(\) && process\.env\.HYPERADAR_FORCE_HOST === '1'/.test(read('middleware.ts')));
t('P4 Studio χωρίς βάση 2027: δεν ανοίγει στο Στάδιο Α (ούτε σελίδα ούτε API)', /flags\.ledger\(\)/.test(read('app/api/hyperadar/studio/route.ts')) && hxHref('studio', true, false) === '/simulator');
t('P5 αγορές 2027: κλειστές χωρίς HYPERADAR_BILLING_2027 · παραγωγή Polar ΜΟΝΟ με HYPERADAR_BILLING_2027_PRODUCTION', (() => { const s = read('app/api/hyperadar/billing/route.ts'); return /if \(!flags\.billing\(\) \|\| !\(PROD_OK\(\) \|\| SANDBOX\(\)\)\) return NextResponse\.json\(\{ error: 'purchases_closed'/.test(s) && /HYPERADAR_BILLING_2027_PRODUCTION === '1'/.test(s); })());
t('P6 ο συγχρονισμός προϊόντων Polar δεν τρέχει ποτέ στην παραγωγή αυτόματα', /production_sync_requires_manual_approval/.test(read('app/api/hyperadar/billing/route.ts')));

// ── 4. Προστασία της live βάσης από δοκιμές
const scriptFiles = walk('scripts').filter((f) => /\.(ts|mjs|js|sh|sql)$/.test(f) && !f.endsWith('test-release.ts'));
const liveRefs = scriptFiles.filter((f) => /hcjjtggmgpkqfeicbcul|supabase\.co/.test(read(f)));
t('L1 κανένα script δοκιμών δεν δείχνει στη live βάση (μόνο τοπική Postgres 127.0.0.1)', liveRefs.length === 0, liveRefs.join(', '));
t('L2 τα τεστ βάσης συνδέονται μόνο σε 127.0.0.1', /127\.0\.0\.1/.test(read('scripts/pg/db.mjs')) || /127\.0\.0\.1/.test(read('scripts/pg/start-local-pg.sh')));
t('L3 αναζητήσεις σε λειτουργία δοκιμής δεν γράφουν στη βιβλιοθήκη (αιτία των γραμμών 378/379 — διορθώθηκε)', /if \(!testMode\) await libraryPutNote/.test(read('lib/hyperadar/ladder.ts')) && /if \(!testMode && out/.test(read('lib/hyperadar/web.ts')));
t('L4 κανένα migration 2027 στον φάκελο που εφαρμόζεται αυτόματα (supabase/migrations) — μόνο στα drafts', !readdirSync('supabase/migrations').some((f) => /2027|hyperadar_(ledger|queue|intel|billing)/.test(f)));

// ── 5. Μυστικά στο repo
const tracked = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter((f) => f && !/\.(png|jpe?g|webp|gif|mp4|pdf|docx|xlsx|gz|ico|woff2?)$/.test(f) && f !== 'tsconfig.tsbuildinfo');
const SECRET = [/sk-(proj-)?[A-Za-z0-9_-]{24,}/, /polar_(oat|pat|whs)_[A-Za-z0-9]{16,}/, /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.eyJpc3MiOiJzdXBhYmFzZSI[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/, /whsec_[A-Za-z0-9]{20,}/, /-----BEGIN (RSA |EC )?PRIVATE KEY-----/];
const leaks: string[] = [];
for (const f of tracked) { let s = ''; try { s = read(f); } catch { continue; } if (SECRET.some((r) => r.test(s))) leaks.push(f); }
t('S1 κανένα κλειδί/μυστικό σε αρχείο του repo', leaks.length === 0, leaks.join(', '));
t('S2 κανένα αρχείο .env με τιμές στο repo', !tracked.some((f) => /(^|\/)\.env($|\.local$|\.production$)/.test(f)));

// ── 6. Τιμές: ό,τι βλέπει ο πελάτης = ό,τι θα χρεωθεί
const specs = productSpecs();
const shownOk = specs.filter((s) => s.meta.kind === 'plan').every((s) => {
  const p = CATALOG[s.meta.plan as keyof typeof CATALOG];
  const shown = s.meta.period === 'once' ? p.prices.once : periodPrice(p.id as any, s.meta.period as any)?.charge;
  return shown === s.price_eur && s.price_amount === s.price_eur * 100 && s.tax_behavior === 'inclusive' && s.price_currency === 'eur';
});
t(`€1 ${specs.length} προϊόντα χρέωσης: ποσό χρέωσης (λεπτά) = εμφανιζόμενη τιμή × 100, ΦΠΑ συμπεριλαμβάνεται, EUR`, shownOk && specs.length === 14);
const exp: Record<string, number[]> = { one: [9], explore: [29], launch: [39], growth: [79], starter: [99, 535, 950], pro: [290, 1566, 2784], business: [499, 2695, 4790] };
t('€2 τιμές D-011 στον κατάλογο χρέωσης (One 9 · Explore 29 · Launch 39 · Growth 79 · Starter 99/535/950 · Pro 290/1566/2784 · Business 499/2695/4790)',
  Object.entries(exp).every(([id, v]) => JSON.stringify(specs.filter((s) => s.meta.plan === id).map((s) => s.price_eur)) === JSON.stringify(v)));
t('€3 Enterprise δεν έχει προϊόν χρέωσης (μόνο επικοινωνία)', !specs.some((s) => s.meta.plan === 'enterprise'));

t('€4 webhook 2027: ξεχωριστό μυστικό παραγωγής ΜΟΝΟ με HYPERADAR_BILLING_2027_PRODUCTION=1 · υπογραφή πριν από οτιδήποτε', (() => { const w = read('app/api/hyperadar/billing/webhook/route.ts'); return /HYPERADAR_BILLING_2027_PRODUCTION === '1' \? process\.env\.HYPERADAR_POLAR_WEBHOOK_SECRET : process\.env\.HYPERADAR_POLAR_SANDBOX_WEBHOOK_SECRET/.test(w) && w.indexOf('verifyWebhook') < w.indexOf('processEvent(serviceDb()'); })());
t('T1 πηγή δεδομένων: παντού «74.503 … 2000–2025» (καμία αντίφαση ετών)', !['app/simulator/demo-2027/Demo2027.tsx', 'lib/hyperadar/pricingContent.ts', 'app/hyperadar/page.tsx', 'lib/hyperadar/sources.ts'].some((p) => /74\.503[^\n]{0,60}2015–2025/.test(read(p))));

// ── 7. SEO
const rb = robotsTxt(), sm = sitemapXml('2026-12-08');
t('SEO1 robots: κρύβει API, admin, Studio, σύνδεση · δείχνει sitemap', ['/api/', '/simulator/admin', '/studio', '/simulator/studio-2027', '/simulator/signin'].every((p) => rb.includes(`Disallow: ${p}`)) && rb.includes('Sitemap: https://hyperadar.eu/sitemap.xml'));
t('SEO2 sitemap: ΜΟΝΟ δημόσιες σελίδες, κανένα -2027/admin/studio/api', PUBLIC_PAGES.length === 5 && !/2027|admin|studio|\/api\//.test(sm) && sm.includes('<loc>https://hyperadar.eu/pricing</loc>'));
const mA: any = pageMeta('pricing', true), mOff: any = pageMeta('pricing', false);
t('SEO3 metadata: Στάδιο Α → index + canonical https://hyperadar.eu/pricing · χωρίς flag → noindex (όπως σήμερα)', mA.robots.index === true && mA.alternates.canonical === 'https://hyperadar.eu/pricing' && mOff.robots.index === false);
t('SEO4 Studio/Admin πάντα noindex', ['app/simulator/studio-2027/page.tsx', 'app/simulator/admin-2027/page.tsx'].every((p) => /index: false/.test(read(p))));
t('SEO5 το «ζωντανό» στο sitemap/robots = hyperadar.eu', robotsTxt().includes('https://hyperadar.eu/sitemap.xml'));

console.log(`\n${ok}/${ok + bad} πέρασαν`);
if (bad) process.exit(1);
