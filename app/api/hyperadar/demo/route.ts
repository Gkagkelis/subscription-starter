// HYPERADAR 2027 — Δεδομένα του δωρεάν demo: ΜΟΝΟ το αποθηκευμένο στιγμιότυπο των ενδεικτικών ερευνών (lib/hyperadar/demoData.ts).
// Καμία κλήση AI, καμία ανάγνωση/εγγραφή στη βάση, κανένα κλειδί υπηρεσίας σε δημόσια διαδρομή.
import { NextRequest, NextResponse } from 'next/server';
import { DEMO_DATA } from '@/lib/hyperadar/demoData';
import { newPagesVisible } from '@/lib/hyperadar/publicRoutes';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  if (!newPagesVisible(req.headers.get('host'))) return NextResponse.json({ error: 'not_found' }, { status: 404 });   // πριν το λανσάρισμα: τίποτα νέο ορατό στο hyperadar.eu
  const id = Number(req.nextUrl.searchParams.get('id') ?? 52);
  const s = DEMO_DATA[id];
  if (!s) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return NextResponse.json({ ok: true, ...s }, { headers: { 'cache-control': 'public, max-age=3600' } });
}
