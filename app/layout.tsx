import { Metadata } from 'next';
import Footer from '@/components/ui/Footer';
import Navbar from '@/components/ui/Navbar';
import { Toaster } from '@/components/ui/Toasts/toaster';
import PilotGuard from '@/components/PilotGuard';
import ChromeGate from '@/components/hyperadar/ChromeGate';
import { PropsWithChildren, Suspense } from 'react';
import { headers } from 'next/headers';
import { getURL } from '@/utils/helpers';
import 'styles/main.css';

const title = 'Next.js Subscription Starter';
const description = 'Brought to you by Vercel, Stripe, and Supabase.';

export const metadata: Metadata = {
  metadataBase: new URL(getURL()),
  title: title,
  description: description,
  openGraph: {
    title: title,
    description: description
  }
};

export default async function RootLayout({ children }: PropsWithChildren) {
  // Στο δικό του domain (hyperadar.eu) το Hyperadar δεν δείχνει ποτέ το κέλυφος του Noraya
  const host = (headers().get('host') ?? '').toLowerCase();
  const hyperadarHost = host.includes('hyperadar');
  return (
    <html lang={hyperadarHost ? 'el' : 'en'}>
      <body className="bg-black">
        <ChromeGate hide={hyperadarHost}><Navbar /></ChromeGate>
        <main
          id="skip"
          className="min-h-[calc(100dvh-4rem)] md:min-h[calc(100dvh-5rem)]"
        >
          {children}
        </main>
        <ChromeGate hide={hyperadarHost}><Footer /></ChromeGate>
        <Suspense>
          <Toaster />
        </Suspense>
        {!hyperadarHost && <PilotGuard />}
      </body>
    </html>
  );
}
