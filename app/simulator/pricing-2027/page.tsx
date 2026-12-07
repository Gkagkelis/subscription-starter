// HYPERADAR 2027 — Σελίδα τιμών (Φάση 6). Ορατή ΜΟΝΟ σε προεπισκοπήσεις ή με HYPERADAR_PRICING_2027=1 — η σημερινή /simulator/pricing ΔΕΝ αλλάζει.
import { notFound } from 'next/navigation';
import Pricing2027 from './Pricing2027';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Hyperadar — Τιμές 2027', robots: { index: false, follow: false } };

export default function Page() {
  if (process.env.VERCEL_ENV === 'production' && process.env.HYPERADAR_PRICING_2027 !== '1') notFound();
  return <Pricing2027 />;
}
