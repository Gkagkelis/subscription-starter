import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';
import { polarConfigured, polarMode, listPackages, createCheckout, activateFromCheckout, type Period } from '@/lib/hyperadar/polar';

export const runtime = 'nodejs';
export const maxDuration = 30;

// Hyperadar × Polar — εφάπαξ πακέτα
//   GET                              → διαθέσιμα πακέτα (για τη σελίδα τιμών)
//   POST {action:'checkout', plan, period}  → link πληρωμής (απαιτεί σύνδεση)
//   POST {action:'confirm', checkout_id}    → ενεργοποίηση μετά την πληρωμή
export async function GET() {
  if (!polarConfigured()) return NextResponse.json({ enabled: false, packages: [] });
  try {
    const packages = await listPackages();
    return NextResponse.json({ enabled: packages.length > 0, mode: polarMode(), packages: packages.map(({ plan, period, months, amount }) => ({ plan, period, months, amount })) });
  } catch {
    return NextResponse.json({ enabled: false, packages: [], error: 'polar_unreachable' });
  }
}

export async function POST(req: NextRequest) {
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, message: 'invalid_json' }, { status: 400 }); }
  if (!polarConfigured()) return NextResponse.json({ ok: false, message: 'Οι πληρωμές δεν έχουν ενεργοποιηθεί ακόμη.' }, { status: 503 });
  const caller = await getCaller();
  if (!caller.user_id) return NextResponse.json({ ok: false, login: true, message: 'Συνδέσου πρώτα.' }, { status: 401 });

  if (body.action === 'checkout') {
    const plan = String(body.plan ?? '');
    const period = String(body.period ?? '') as Period;
    try {
      const pkg = (await listPackages()).find((p) => p.plan === plan && p.period === period);
      if (!pkg) return NextResponse.json({ ok: false, message: 'Το πακέτο δεν είναι διαθέσιμο αυτή τη στιγμή.' }, { status: 404 });
      const c = await createCheckout({ productId: pkg.id, userId: caller.user_id, email: caller.email, origin: req.nextUrl.origin });
      return NextResponse.json({ ok: true, url: c.url });
    } catch {
      return NextResponse.json({ ok: false, message: 'Δεν άνοιξε η πληρωμή — δοκίμασε ξανά σε λίγο.' }, { status: 502 });
    }
  }

  if (body.action === 'confirm') {
    const id = String(body.checkout_id ?? '');
    if (!id) return NextResponse.json({ ok: false, message: 'missing_checkout' }, { status: 400 });
    try {
      const r = await activateFromCheckout(id, caller.user_id);
      return NextResponse.json(r);
    } catch {
      return NextResponse.json({ ok: false, status: 'error' }, { status: 502 });
    }
  }

  return NextResponse.json({ ok: false, message: 'unknown_action' }, { status: 400 });
}
