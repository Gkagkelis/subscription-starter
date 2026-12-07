// HYPERADAR 2027 — Δεδομένα του δωρεάν demo: ΜΟΝΟ ανάγνωση αποθηκευμένων ενδεικτικών ερευνών (καμία κλήση AI, καμία εγγραφή).
import { NextRequest, NextResponse } from 'next/server';
import { DEMO_STUDIES } from '@/lib/hyperadar/demoContent';

export const runtime = 'nodejs';
export const revalidate = 3600;

export async function GET(req: NextRequest) {
  const id = Number(req.nextUrl.searchParams.get('id') ?? DEMO_STUDIES[0].id);
  if (!DEMO_STUDIES.some((s) => s.id === id)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '', key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=question&result_type=eq.example&id=eq.${id}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, next: { revalidate: 3600 } });
  const rows = r.ok ? await r.json() : [];
  if (!rows[0]) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const j = JSON.parse(rows[0].question);
  // μόνο ό,τι χρειάζεται η επίδειξη — όχι εσωτερικά πεδία (QC, πηγές εσωτερικής χρήσης)
  const results = (j.run?.results ?? []).slice(0, 40).map((x: any) => ({ id: x.id, text: x.text, type: x.type, kind: x.kind ?? null, distribution: Array.isArray(x.distribution) ? x.distribution.slice(0, 12) : null, by_age: x.by_age ?? null, by_sex: x.by_sex ?? null, numeric: x.numeric ?? null, confidence: x.confidence ?? null }));
  return NextResponse.json({ ok: true, id, brief: j.brief ?? '', goal: j.design?.goal ?? null, n: j.run?.sample?.n ?? j.run?.n ?? null, age_groups: j.run?.age_groups ?? null, results });
}
