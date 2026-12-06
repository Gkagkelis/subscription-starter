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
  twitter: { card: 'summary_large_image' },
  icons: {
    icon: [
      { url: '/hyperadar-icon-48.png', sizes: '48x48', type: 'image/png' },
      { url: '/hyperadar-icon-192.png', sizes: '192x192', type: 'image/png' }
    ],
    apple: '/hyperadar-apple-icon.png'
  }
};

export default function SimulatorLayout({ children }: PropsWithChildren) {
  return <>{children}</>;
}
