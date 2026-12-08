// HYPERADAR 2027 — Κανονικά δημόσια URLs, redirects, robots/sitemap (Final Release Preparation, 8/12/2026).
// ΟΛΑ πίσω από flags που διαβάζονται στο build (NEXT_PUBLIC_*) → με τα flags κλειστά η συμπεριφορά είναι ΑΚΡΙΒΩΣ η σημερινή.
//   NEXT_PUBLIC_HYPERADAR_2027_PUBLIC=1  → Στάδιο Α: νέα δημόσια εικόνα (/pricing, /demo) — οι αγορές μένουν κλειστές χωρίς HYPERADAR_BILLING_2027
//   NEXT_PUBLIC_HYPERADAR_2027_STUDIO=1  → Στάδιο Β: My Hyperadar Studio στο /studio (χρειάζεται migrations + HYPERADAR_LEDGER)
// Ισχύει ΜΟΝΟ για τον host του Hyperadar — ποτέ για τον host του Noraya (ελέγχεται στο middleware και στο test-release).

import { isLive } from './liveEnv';

export const SITE = 'https://hyperadar.eu';
export const publicMode = () => process.env.NEXT_PUBLIC_HYPERADAR_2027_PUBLIC === '1';
export const studioMode = () => process.env.NEXT_PUBLIC_HYPERADAR_2027_STUDIO === '1';

export type HxPage = 'pricing' | 'demo' | 'studio';

/** Ο σύνδεσμος που δείχνουν οι σελίδες για κάθε προορισμό. Χωρίς flags = τα σημερινά URLs προεπισκόπησης. */
export function hxHref(page: HxPage, pub: boolean = publicMode(), studio: boolean = studioMode()): string {
  if (page === 'pricing') return pub ? '/pricing' : '/simulator/pricing-2027';
  if (page === 'demo') return pub ? '/demo' : '/simulator/demo-2027';
  // Studio: πριν το Στάδιο Β οι πελάτες συνεχίζουν στη σημερινή εφαρμογή (/simulator), που ήδη λέγεται «Hyperadar Studio»
  if (pub) return studio ? '/studio' : '/simulator';
  return '/simulator/studio-2027';
}

export type RouteDecision = { kind: 'next' } | { kind: 'rewrite'; to: string } | { kind: 'redirect'; to: string; status: 307 | 308 };

/**
 * Απόφαση δρομολόγησης για τον host του Hyperadar (καλείται ΜΟΝΟ όταν ο host είναι του Hyperadar).
 * Τα redirects είναι 307 (προσωρινά) ώστε η επαναφορά να μη «κολλάει» σε cache φυλλομετρητών· γίνονται 308 μόνο μετά από σταθερή λειτουργία.
 */
export function hyperadarRoute(path: string, pub: boolean = publicMode(), studio: boolean = studioMode()): RouteDecision {
  if (!pub) return { kind: 'next' };
  const p = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  switch (p) {
    case '/pricing': return { kind: 'rewrite', to: '/simulator/pricing-2027' };
    case '/demo': return { kind: 'rewrite', to: '/simulator/demo-2027' };
    case '/studio': return studio ? { kind: 'rewrite', to: '/simulator/studio-2027' } : { kind: 'redirect', to: '/simulator', status: 307 };
    case '/robots.txt': return { kind: 'rewrite', to: '/api/hyperadar/seo/robots' };
    case '/sitemap.xml': return { kind: 'rewrite', to: '/api/hyperadar/seo/sitemap' };
    // Παλιά/προσωρινά URLs → κανονικά (κρατούν το query, π.χ. ?preview= δεν υπάρχει στην παραγωγή)
    case '/simulator/pricing': return { kind: 'redirect', to: '/pricing', status: 307 };
    case '/simulator/pricing-2027': return { kind: 'redirect', to: '/pricing', status: 307 };
    case '/simulator/demo-2027': return { kind: 'redirect', to: '/demo', status: 307 };
    case '/simulator/studio-2027': return { kind: 'redirect', to: studio ? '/studio' : '/simulator', status: 307 };
    default: return { kind: 'next' };
  }
}

/** Δημόσιες σελίδες (για sitemap). Ιδιωτικές: /simulator (εφαρμογή), /studio, /simulator/admin*, /api — noindex / Disallow. */
export const PUBLIC_PAGES: { path: string; priority: number; freq: 'weekly' | 'monthly' | 'yearly' }[] = [
  { path: '/', priority: 1, freq: 'weekly' },
  { path: '/pricing', priority: 0.9, freq: 'monthly' },
  { path: '/demo', priority: 0.8, freq: 'monthly' },
  { path: '/hyperadar/terms', priority: 0.2, freq: 'yearly' },
  { path: '/hyperadar/privacy', priority: 0.2, freq: 'yearly' }
];

export function robotsTxt(): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /simulator/admin',
    'Disallow: /simulator/admin-2027',
    'Disallow: /simulator/studio-2027',
    'Disallow: /studio',
    'Disallow: /simulator/signin',
    'Disallow: /simulator/pricing/thanks',
    '',
    `Sitemap: ${SITE}/sitemap.xml`,
    ''
  ].join('\n');
}

export function sitemapXml(lastmod: string): string {
  const urls = PUBLIC_PAGES.map((p) => `  <url><loc>${SITE}${p.path === '/' ? '/' : p.path}</loc><lastmod>${lastmod}</lastmod><changefreq>${p.freq}</changefreq><priority>${p.priority.toFixed(1)}</priority></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** Metadata των νέων δημόσιων σελίδων: index μόνο στο Στάδιο Α· αλλιώς noindex (όπως σήμερα). */
export function pageMeta(page: 'pricing' | 'demo', pub: boolean = publicMode()) {
  const M = {
    pricing: { title: 'Τιμές και πακέτα — Hyperadar', description: 'Πακέτα προσομοιωμένης έρευνας αγοράς για μία έρευνα, για ομάδες και για επιχειρήσεις. Προπληρωμένα πακέτα ή συνδρομή, με Hyperadar Intelligence.' },
    demo: { title: 'Δες μια ολοκληρωμένη έρευνα — Hyperadar demo', description: 'Δωρεάν διαδραστική περιήγηση σε δύο πραγματικές προσομοιωμένες έρευνες: αποτελέσματα, Insights, Advisor, Strategic Intelligence και Synthetic Personas.' }
  }[page];
  if (!pub) return { title: page === 'pricing' ? 'Hyperadar — Τιμές 2027' : 'Hyperadar — Επίδειξη', robots: { index: false, follow: false } };
  const url = `${SITE}/${page}`;
  return {
    metadataBase: new URL(SITE), title: M.title, description: M.description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: { type: 'website' as const, siteName: 'Hyperadar', locale: 'el_GR', url, title: M.title, description: M.description, images: ['/simulator/opengraph-image.png'] },
    twitter: { card: 'summary_large_image' as const, title: M.title, description: M.description }
  };
}

/** Οι νέες δημόσιες σελίδες (και τα API που τις τροφοδοτούν) είναι ορατές; Εκτός live: πάντα. Στο live: μόνο στο Στάδιο Α ή με το παλιό flag. */
export function newPagesVisible(host?: string | null): boolean {
  return !isLive(host) || publicMode() || process.env.HYPERADAR_PRICING_2027 === '1';
}
