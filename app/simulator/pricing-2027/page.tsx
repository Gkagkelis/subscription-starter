// HYPERADAR 2027 — Σελίδα τιμών (Φάση 6). Στην παραγωγή ορατή ΜΟΝΟ με NEXT_PUBLIC_HYPERADAR_2027_PUBLIC=1 (κανονικό URL /pricing) ή HYPERADAR_PRICING_2027=1.
// Οι αγορές μένουν κλειστές μέχρι HYPERADAR_BILLING_2027=1 + επαληθευμένο Polar (έλεγχος στο /api/hyperadar/billing).
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { isLive } from '@/lib/hyperadar/liveEnv';

import Pricing2027 from './Pricing2027';
import { pageMeta, publicMode } from '@/lib/hyperadar/publicRoutes';

export const dynamic = 'force-dynamic';
export const metadata = pageMeta('pricing');

export default function Page() {
  if (isLive(headers().get('host')) && !publicMode() && process.env.HYPERADAR_PRICING_2027 !== '1') notFound();
  return <Pricing2027 />;
}
