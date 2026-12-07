// HYPERADAR 2027 — My Hyperadar Studio (Φάση 6). Ορατό σε προεπισκοπήσεις ή με HYPERADAR_PRICING_2027=1· το API απαιτεί HYPERADAR_LEDGER=1.
import { notFound } from 'next/navigation';
import Studio2027 from './Studio2027';

export const metadata = { title: 'My Hyperadar Studio', robots: { index: false, follow: false } };
export default function Page() {
  if (process.env.VERCEL_ENV === 'production' && process.env.HYPERADAR_PRICING_2027 !== '1') notFound();
  return <Studio2027 />;
}
