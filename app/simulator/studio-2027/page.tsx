// HYPERADAR 2027 — My Hyperadar Studio (Φάση 6). Στην παραγωγή ορατό ΜΟΝΟ στο Στάδιο Β (NEXT_PUBLIC_HYPERADAR_2027_STUDIO=1, κανονικό URL /studio) ή με HYPERADAR_PRICING_2027=1· το API απαιτεί HYPERADAR_LEDGER=1.
// ?preview=<κατάσταση>: ΕΝΔΕΙΚΤΙΚΑ δεδομένα για οπτικό έλεγχο — ΜΟΝΟ εκτός παραγωγής, χωρίς καμία κλήση API ή βάσης.
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { isLive } from '@/lib/hyperadar/liveEnv';

import Studio2027 from './Studio2027';
import { studioMode } from '@/lib/hyperadar/publicRoutes';

export const metadata = { title: 'My Hyperadar Studio', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default function Page({ searchParams }: { searchParams?: { preview?: string } }) {
  const live = isLive(headers().get('host'));
  if (live && !studioMode() && process.env.HYPERADAR_PRICING_2027 !== '1') notFound();
  const fixturesAllowed = !live;   // ενδεικτικά δεδομένα ΠΟΤΕ στο ζωντανό site
  return <Studio2027 preview={fixturesAllowed ? searchParams?.preview : undefined} fixturesAllowed={fixturesAllowed} />;
}
