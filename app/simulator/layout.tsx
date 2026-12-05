import type { Metadata } from 'next';
import type { PropsWithChildren } from 'react';

export const metadata: Metadata = {
  title: 'Hyperadar Studio — Συνθετικές έρευνες',
  description: 'Ρώτησε το κοινό σου. Πάρε απαντήσεις σε δευτερόλεπτα.'
};

export default function SimulatorLayout({ children }: PropsWithChildren) {
  return <>{children}</>;
}
