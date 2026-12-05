import type { Metadata } from 'next';
import type { PropsWithChildren } from 'react';

export const metadata: Metadata = {
  metadataBase: new URL('https://hyperadar.eu'),
  title: 'Hyperadar Studio — Συνθετικές έρευνες',
  description: 'Ρώτησε το κοινό σου. Πάρε απαντήσεις σε δευτερόλεπτα.',
  openGraph: {
    type: 'website',
    siteName: 'Hyperadar',
    locale: 'el_GR',
    title: 'Hyperadar Studio — Συνθετικές έρευνες',
    description: 'Ρώτησε το κοινό σου. Πάρε απαντήσεις σε δευτερόλεπτα.'
  },
  twitter: { card: 'summary_large_image' }
};

export default function SimulatorLayout({ children }: PropsWithChildren) {
  return <>{children}</>;
}
