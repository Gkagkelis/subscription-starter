import { NextRequest, NextResponse } from 'next/server';
import { verifyWebhook, activateFromCheckout, polarMode } from '@/lib/hyperadar/polar';
import { flags, serviceDb, entitlementsOf } from '@/lib/hyperadar/engine2027';
import { processEvent } from '@/lib/hyperadar/billing';

export const runtime = 'nodejs';

// Polar → webhooks.
//  • Σημερινά πακέτα (legacy 2026.1): «order.paid» → ενεργοποίηση ακόμη κι αν ο πελάτης έκλεισε τη σελίδα (όπως σήμερα).
//  • Hyperadar 2027 (flag HYPERADAR_BILLING_2027 + migration 009): κάθε γεγονός → Credit Engine, ΜΙΑ φορά (webhook-id),
//    ΜΟΝΟ σε sandbox μέχρι ρητό «ναι» του ιδιοκτήτη για παραγωγή.
export async function POST(req: NextRequest) {
  const body = await req.text();
  if (!verifyWebhook(body, req.headers)) return NextResponse.json({ ok: false }, { status: 403 });
  let ev: any;
  try { ev = JSON.parse(body); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const is2027 = ev?.data?.product?.metadata?.hyperadar === '2027';
  if (is2027) {
    if (!flags.billing() || (polarMode() === 'production' && process.env.HYPERADAR_BILLING_2027_PRODUCTION !== '1')) return NextResponse.json({ ok: true, ignored: 'billing_2027_disabled' });
    const db = serviceDb();
    const r = await processEvent(db, String(req.headers.get('webhook-id')), body, {
      now: () => new Date().toISOString(),
      productMeta: () => null,       // τα γεγονότα του Polar φέρουν το προϊόν με τα metadata του καταλόγου
      entitlements: (a) => entitlementsOf(a) as any
    });
    // αποτυχία → 500 ώστε το Polar να ξαναστείλει (η επανάληψη είναι ασφαλής)
    return NextResponse.json({ ok: r.status !== 'failed', status: r.status }, { status: r.status === 'failed' ? 500 : 200 });
  }
  if (ev?.type === 'order.paid' || ev?.type === 'checkout.updated') {
    const checkoutId = ev?.type === 'order.paid' ? ev?.data?.checkout_id : ev?.data?.id;
    if (checkoutId) {
      try { await activateFromCheckout(String(checkoutId)); } catch { return NextResponse.json({ ok: false }, { status: 500 }); }
    }
  }
  return NextResponse.json({ ok: true });
}
