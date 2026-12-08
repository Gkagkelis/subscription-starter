// HYPERADAR 2027 — My Hyperadar Studio (Φάση 6). Ορατό σε προεπισκοπήσεις ή με HYPERADAR_PRICING_2027=1· το API απαιτεί HYPERADAR_LEDGER=1.
// ?preview=<κατάσταση>: ΕΝΔΕΙΚΤΙΚΑ δεδομένα για οπτικό έλεγχο — ΜΟΝΟ εκτός παραγωγής, χωρίς καμία κλήση API ή βάσης.
import { notFound } from 'next/navigation';
import Studio2027 from './Studio2027';

export const metadata = { title: 'My Hyperadar Studio', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default function Page({ searchParams }: { searchParams?: { preview?: string } }) {
  if (process.env.VERCEL_ENV === 'production' && process.env.HYPERADAR_PRICING_2027 !== '1') notFound();
  const fixturesAllowed = process.env.VERCEL_ENV !== 'production';
  return <Studio2027 preview={fixturesAllowed ? searchParams?.preview : undefined} fixturesAllowed={fixturesAllowed} />;
}
