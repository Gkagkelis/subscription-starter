import { NextRequest, NextResponse } from 'next/server';
import { concept } from '@/lib/hyperadar/concept';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  return NextResponse.json(
    concept({
      description: String(body.description ?? '').slice(0, 500),
      price: body.price != null ? Number(body.price) : undefined,
      age: body.age,
      sex: body.sex,
      edu: body.edu,
      urban: body.urban,
      years: body.years
    })
  );
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const nums = (k: string) => sp.get(k)?.split(',').map(Number).filter((n) => !Number.isNaN(n));
  return NextResponse.json(
    concept({
      description: sp.get('desc') ?? '',
      price: sp.get('price') ? Number(sp.get('price')) : undefined,
      age: nums('age'),
      sex: nums('sex'),
      urban: nums('urban')
    })
  );
}
