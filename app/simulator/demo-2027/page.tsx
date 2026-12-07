// HYPERADAR 2027 — Δωρεάν διαδραστικό demo (Φάση 6). Ορατό σε προεπισκοπήσεις ή με HYPERADAR_PRICING_2027=1.
import { notFound } from 'next/navigation';
import Demo2027 from './Demo2027';

export const metadata = { title: 'Hyperadar — Επίδειξη', robots: { index: false, follow: false } };
export default function Page() {
  if (process.env.VERCEL_ENV === 'production' && process.env.HYPERADAR_PRICING_2027 !== '1') notFound();
  return <Demo2027 />;
}
