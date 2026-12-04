import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import path from 'path';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  const cat = req.nextUrl.searchParams.get('cat');
  const price = req.nextUrl.searchParams.get('price');
  if (!cat) return NextResponse.json({ error: 'missing_cat' }, { status: 400 });

  const script = path.join(process.cwd(), 'python', 'market.py');
  const args = [script, '--cat', cat];
  if (price) args.push('--price', price);

  const out = await new Promise<string>((resolve, reject) => {
    execFile('python3', args, { timeout: 25000, maxBuffer: 10 * 1024 * 1024 }, (err, stdout) =>
      err ? reject(err) : resolve(stdout)
    );
  }).catch((e) => null);

  if (!out) return NextResponse.json({ error: 'engine_failed' }, { status: 500 });
  try {
    return NextResponse.json(JSON.parse(out));
  } catch {
    return NextResponse.json({ error: 'bad_output' }, { status: 500 });
  }
}
