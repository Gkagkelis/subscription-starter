// HYPERADAR 2027 — Συνθετικές φωτογραφίες των Synthetic Personas του demo (μόνο ανάγνωση, καμία κλήση AI, καμία εγγραφή).
// Επιτρέπονται ΜΟΝΟ οι 2 δημόσιες ενδεικτικές έρευνες και τα πρόσωπα που περιέχει το στιγμιότυπο (DEMO_PERSONAS).
// Οι εικόνες δημιουργήθηκαν από μοντέλο εικόνας κατά την έρευνα — δεν είναι φωτογραφίες πραγματικών ανθρώπων.
import { NextRequest, NextResponse } from 'next/server';
import { DEMO_PERSONAS } from '@/lib/hyperadar/demoContent';
import { newPagesVisible } from '@/lib/hyperadar/publicRoutes';

export const runtime = 'nodejs';
export const revalidate = 86400;

export async function GET(req: NextRequest) {
  if (!newPagesVisible(req.headers.get('host'))) return NextResponse.json({ error: 'not_found' }, { status: 404 });   // πριν το λανσάρισμα: τίποτα νέο ορατό στο hyperadar.eu
  const s = Number(req.nextUrl.searchParams.get('s'));
  const p = String(req.nextUrl.searchParams.get('p') ?? '');
  if (!DEMO_PERSONAS[s]?.some((x) => x.id === p)) return new NextResponse('not found', { status: 404 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '', key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) return new NextResponse('unavailable', { status: 503 });
  try {
    const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=question&result_type=eq.example&id=eq.${s}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, next: { revalidate: 86400 } });
    const rows = r.ok ? await r.json() : [];
    const data: string | undefined = rows[0] ? JSON.parse(rows[0].question)?.photos?.[p] : undefined;
    const m = typeof data === 'string' ? data.match(/^data:(image\/(?:webp|png|jpeg));base64,(.+)$/) : null;
    if (!m) return new NextResponse('not found', { status: 404 });
    return new NextResponse(Buffer.from(m[2], 'base64'), { headers: { 'content-type': m[1], 'cache-control': 'public, max-age=86400, s-maxage=604800, immutable' } });
  } catch {
    return new NextResponse('unavailable', { status: 503 });
  }
}
