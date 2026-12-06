import type { Metadata } from 'next';
import type { PropsWithChildren } from 'react';

// Εικονίδιο καρτέλας (favicon) μόνο για τις σελίδες του Hyperadar
export const metadata: Metadata = {
  icons: {
    icon: [
      { url: '/hyperadar-icon-48.png', sizes: '48x48', type: 'image/png' },
      { url: '/hyperadar-icon-192.png', sizes: '192x192', type: 'image/png' }
    ],
    apple: '/hyperadar-apple-icon.png'
  }
};

export default function HyperadarLayout({ children }: PropsWithChildren) {
  return <>{children}</>;
}
