// HYPERADAR 2027 — Φάση 4 · Εργάτης ουράς (καλείται ΜΟΝΟ από τον ίδιο τον server, το Supabase Cron ή το Vercel Cron)
// Ασφάλεια: μυστικό στην κεφαλίδα (HYPERADAR_WORKER_SECRET ή, για Vercel Cron, Authorization: Bearer CRON_SECRET).
// ΚΛΕΙΣΤΟ από προεπιλογή (HYPERADAR_QUEUE=1 + HYPERADAR_LEDGER=1). Κάθε κλήση: ένα βαρύ βήμα μιας έρευνας, μετά «σκουντά» την επόμενη.
import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { flags, serviceDb } from '@/lib/hyperadar/engine2027';
import { tick, realDeps } from '@/lib/hyperadar/worker';
import { kickWorker, queueReady } from '@/lib/hyperadar/queue';
import { persistCosts } from '@/lib/hyperadar/costlog';

export const runtime = 'nodejs';
export const maxDuration = 60;
const same = (a: string, b: string) => a.length > 0 && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
function authorized(req: NextRequest) {
  const w = process.env.HYPERADAR_WORKER_SECRET || '', c = process.env.CRON_SECRET || '';
  const h = req.headers.get('x-hyperadar-worker') || '', auth = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  return (w.length >= 24 && same(h, w)) || (c.length >= 24 && same(auth, c));
}
async function run(req: NextRequest) {
  if (!(flags.queue() && flags.ledger())) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  if (!authorized(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const db = serviceDb();
  const deps = await realDeps(flags.costlog() ? (rows, ctx) => persistCosts(db, rows, ctx) : undefined);
  const r = await tick(db, deps, { worker: `vercel:${process.env.VERCEL_REGION ?? 'local'}:${Math.random().toString(36).slice(2, 8)}`, budgetMs: 50000 });
  // αλυσίδα: υπάρχει κι άλλη δουλειά και ελεύθερες θέσεις → νέα κλήση (έως 2 παράλληλα)· αλλιώς το Cron κάθε λεπτό
  const q = await queueReady(db).catch(() => null);
  const free = q ? Math.max(0, Number(q.max) - Number(q.running)) : 0;
  const want = q ? Math.min(2, free, Number(q.ready)) : r.more ? 1 : 0;
  if (want > 0) await kickWorker(req.nextUrl.origin, want).catch(() => 0);
  return NextResponse.json({ ok: true, processed: r.processed, steps: r.steps.length, reason: r.reason ?? null, kicked: want });
}
export async function POST(req: NextRequest) { return run(req); }
export async function GET(req: NextRequest) { return run(req); }   // Vercel Cron (GET)
