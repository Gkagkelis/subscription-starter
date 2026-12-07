// HYPERADAR 2027 — Webhook Polar SANDBOX (ξεχωριστό από το σημερινό webhook παραγωγής) → Credit Engine, ΜΙΑ φορά ανά γεγονός.
import { NextRequest, NextResponse } from 'next/server';
import { verifyWebhook } from '@/lib/hyperadar/polar';
import { flags, serviceDb, entitlementsOf } from '@/lib/hyperadar/engine2027';
import { processEvent } from '@/lib/hyperadar/billing';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const secret = process.env.HYPERADAR_POLAR_SANDBOX_WEBHOOK_SECRET;
  const body = await req.text();
  if (!secret || !verifyWebhook(body, req.headers, secret)) return NextResponse.json({ ok: false }, { status: 403 });
  if (!flags.billing()) return NextResponse.json({ ok: true, ignored: 'billing_2027_disabled' });
  const r = await processEvent(serviceDb(), String(req.headers.get('webhook-id')), body, {
    now: () => new Date().toISOString(), productMeta: () => null, entitlements: (a) => entitlementsOf(a) as any
  });
  return NextResponse.json({ ok: r.status !== 'failed', status: r.status }, { status: r.status === 'failed' ? 500 : 200 });
}
