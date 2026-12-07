// HYPERADAR 2027 — Admin & Analytics (Φάση 7). Τα δεδομένα δίνονται ΜΟΝΟ σε admin (έλεγχος στο API).
import { notFound } from 'next/navigation';
import Admin2027 from './Admin2027';

export const metadata = { title: 'Hyperadar 2027 — Admin', robots: { index: false, follow: false } };
export default function Page() {
  if (process.env.VERCEL_ENV === 'production' && process.env.HYPERADAR_ADMIN_2027 !== '1') notFound();
  return <Admin2027 />;
}
