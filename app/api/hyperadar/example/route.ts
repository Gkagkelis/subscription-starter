import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';

// Δημόσιο «Δες ένα παράδειγμα»: μια πραγματική έρευνα που όρισε ο διαχειριστής.
// Αποθηκεύεται στο hyperadar_usage (result_type = 'example') — ο πιο πρόσφατος ισχύει.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const URL_ = () => process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const KEY = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const H = () => ({ apikey: KEY(), Authorization: `Bearer ${KEY()}`, 'content-type': 'application/json' });

let cache: { at: number; data: any } | null = null;

export async function GET() {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) return NextResponse.json({ ok: true, example: cache.data });
  if (!URL_() || !KEY()) return NextResponse.json({ ok: false, error: 'not_configured' }, { status: 503 });
  const r = await fetch(`${URL_()}/rest/v1/hyperadar_usage?select=question&result_type=eq.example&order=created_at.desc&limit=1`, { headers: H(), cache: 'no-store' });
  const rows = r.ok ? await r.json() : [];
  if (!rows?.[0]?.question) return NextResponse.json({ ok: false, error: 'no_example' }, { status: 404 });
  let data: any = null;
  try { data = JSON.parse(rows[0].question); } catch { /* */ }
  if (!data) return NextResponse.json({ ok: false, error: 'bad_example' }, { status: 500 });
  if (data.run) delete data.run.published_internal;
  cache = { at: Date.now(), data };
  return NextResponse.json({ ok: true, example: data });
}

export async function POST(req: NextRequest) {
  const caller = await getCaller();
  if (caller.plan !== 'admin') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  const ex = body?.example;
  if (!ex?.run?.results?.length) return NextResponse.json({ error: 'need_run' }, { status: 400 });
  // Δημόσιο → χωρίς εσωτερικά στοιχεία (πηγές, πιστώσεις, debug)
  if (ex.run) { delete ex.run.published_internal; delete ex.run.me; delete ex.run.ai_debug; }
  if (ex.design) { delete ex.design.me; delete ex.design.ai_debug; }
  if (ex.advise) { delete ex.advise.me; delete ex.advise.ai_debug; }
  const text = JSON.stringify(ex);
  if (text.length > 1_500_000) return NextResponse.json({ error: 'too_big', size: text.length }, { status: 413 });
  const r = await fetch(`${URL_()}/rest/v1/hyperadar_usage`, {
    method: 'POST', headers: { ...H(), Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: caller.user_id, var: 'example', result_type: 'example', question: text, model: 'example' })
  });
  if (!r.ok) return NextResponse.json({ error: 'store_failed', detail: (await r.text()).slice(0, 300) }, { status: 500 });
  cache = null;
  return NextResponse.json({ ok: true, size: text.length });
}
