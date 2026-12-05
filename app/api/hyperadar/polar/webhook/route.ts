import { NextRequest, NextResponse } from 'next/server';
import { verifyWebhook, activateFromCheckout } from '@/lib/hyperadar/polar';

export const runtime = 'nodejs';

// Polar → «order.paid»: ενεργοποίηση ακόμη κι αν ο πελάτης έκλεισε τη σελίδα πριν την επιστροφή.
export async function POST(req: NextRequest) {
  const body = await req.text();
  if (!verifyWebhook(body, req.headers)) return NextResponse.json({ ok: false }, { status: 403 });
  let ev: any;
  try { ev = JSON.parse(body); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  if (ev?.type === 'order.paid' || ev?.type === 'checkout.updated') {
    const checkoutId = ev?.type === 'order.paid' ? ev?.data?.checkout_id : ev?.data?.id;
    if (checkoutId) {
      try { await activateFromCheckout(String(checkoutId)); } catch { return NextResponse.json({ ok: false }, { status: 500 }); }
    }
  }
  return NextResponse.json({ ok: true });
}
