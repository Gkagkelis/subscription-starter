import { NextRequest, NextResponse } from 'next/server';
import { stats, position } from '@/lib/hyperadar/market';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  const cat = req.nextUrl.searchParams.get('cat');
  const price = req.nextUrl.searchParams.get('price');
  if (!cat) return NextResponse.json({ error: 'missing_cat' }, { status: 400 });
  return NextResponse.json(price ? position(cat, Number(price)) : stats(cat));
}
