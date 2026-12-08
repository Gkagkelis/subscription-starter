// HYPERADAR 2027 — Κέντρο διοίκησης (Φάση 7). Τα πραγματικά δεδομένα δίνονται ΜΟΝΟ σε admin (έλεγχος στο API).
// ?preview=1: ΕΝΔΕΙΚΤΙΚΑ δεδομένα για οπτικό έλεγχο — ΜΟΝΟ εκτός παραγωγής, χωρίς κλήσεις API και χωρίς δυνατότητα αλλαγών.
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { isLive } from '@/lib/hyperadar/liveEnv';

import Admin2027 from './Admin2027';

export const metadata = { title: 'Hyperadar — Κέντρο διοίκησης', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default function Page({ searchParams }: { searchParams?: { preview?: string } }) {
  const live = isLive(headers().get('host'));
  if (live && process.env.HYPERADAR_ADMIN_2027 !== '1') notFound();
  const fixturesAllowed = !live;   // ενδεικτικά δεδομένα ΠΟΤΕ στο ζωντανό site
  return <Admin2027 preview={fixturesAllowed && searchParams?.preview === '1'} fixturesAllowed={fixturesAllowed} />;
}
