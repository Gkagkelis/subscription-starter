// HYPERADAR 2027 — Δωρεάν διαδραστικό demo (Φάση 6). Στην παραγωγή ορατό ΜΟΝΟ με NEXT_PUBLIC_HYPERADAR_2027_PUBLIC=1 (κανονικό URL /demo) ή HYPERADAR_PRICING_2027=1.
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { isLive } from '@/lib/hyperadar/liveEnv';

import Demo2027 from './Demo2027';
import { pageMeta, publicMode } from '@/lib/hyperadar/publicRoutes';

export const metadata = pageMeta('demo');
export default function Page() {
  if (isLive(headers().get('host')) && !publicMode() && process.env.HYPERADAR_PRICING_2027 !== '1') notFound();
  return <Demo2027 />;
}
