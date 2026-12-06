import { NextRequest, NextResponse } from 'next/server';
import { getCaller } from '@/lib/hyperadar/credits';

// Κοινοποίηση έρευνας: μόνιμος σύνδεσμος μόνο-για-ανάγνωση + αποστολή με email στην ομάδα.
// Αποθήκευση στο hyperadar_usage (result_type = 'share', var = id) — χωρίς νέο πίνακα.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const URL_ = () => process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const KEY = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const H = (x: Record<string, string> = {}) => ({ apikey: KEY(), Authorization: `Bearer ${KEY()}`, 'content-type': 'application/json', ...x });
const SITE = 'https://hyperadar.eu';
const MAX_TO = 5, MAX_EMAILS_DAY = 40;

const newId = () => {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  let s = ''; for (let i = 0; i < 14; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
};
const esc = (v: any) => String(v ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' } as any)[c]);

async function load(id: string) {
  const r = await fetch(`${URL_()}/rest/v1/hyperadar_usage?select=question,user_id&result_type=eq.share&var=eq.${encodeURIComponent(id)}&limit=1`, { headers: H(), cache: 'no-store' });
  const rows = r.ok ? await r.json() : [];
  if (!rows?.[0]?.question) return null;
  try { return { data: JSON.parse(rows[0].question), owner: rows[0].user_id as string | null }; } catch { return null; }
}

export async function GET(req: NextRequest) {
  const id = String(req.nextUrl.searchParams.get('id') ?? '').replace(/[^a-z0-9]/g, '').slice(0, 20);
  if (!id || !URL_() || !KEY()) return NextResponse.json({ ok: false, error: 'not_found' }, { status: 404 });
  const x = await load(id);
  if (!x) return NextResponse.json({ ok: false, error: 'not_found' }, { status: 404 });
  return NextResponse.json({ ok: true, report: x.data });
}

function emailHtml(rep: any, from: string, note: string, link: string) {
  const run = rep.run ?? {};
  const s = run.sample ?? {};
  const rows = (run.results ?? []).filter((r: any) => r.kpi).slice(0, 8).map((r: any) =>
    `<tr><td style="padding:8px 0;border-top:1px solid #EEE9DF;font-size:13px;color:#1F1E1B">${esc(r.text)}</td>
     <td style="padding:8px 0 8px 14px;border-top:1px solid #EEE9DF;font-size:15px;font-weight:bold;white-space:nowrap;color:#1F1E1B">${esc(r.kpi.value)}${r.kpi.unit ? ' ' + esc(r.kpi.unit) : '%'}<div style="font-size:10px;font-weight:normal;color:#6B675F">${esc(r.kpi.label)}</div></td></tr>`).join('');
  const adv = rep.advise;
  const ab = run.ab;
  const abHtml = ab?.variants?.length
    ? `<p style="margin:22px 0 6px;font-size:11px;font-weight:bold;color:#6B675F;letter-spacing:.05em">ΣΥΓΚΡΙΣΗ ΕΚΔΟΧΩΝ · ${esc(ab.verdict_label)}</p><table style="width:100%;border-collapse:collapse">${ab.variants.map((v: any) =>
        `<tr><td style="padding:6px 0;border-top:1px solid #EEE9DF;font-size:13px">${esc(v.key)}. ${esc(v.name)}${ab.winner === v.key ? ' <b>★</b>' : ''}</td><td style="padding:6px 0 6px 14px;border-top:1px solid #EEE9DF;font-size:15px;font-weight:bold;white-space:nowrap">${esc(v.preference)}%<div style="font-size:10px;font-weight:normal;color:#6B675F">προτίμηση</div></td></tr>`).join('')}</table>` : '';
  const recs = adv?.recommendations?.length
    ? `<p style="margin:22px 0 6px;font-size:11px;font-weight:bold;color:#6B675F;letter-spacing:.05em">ΤΙ ΝΑ ΚΑΝΕΙΣ</p><ol style="margin:0;padding-left:18px;font-size:13px;color:#1F1E1B">${adv.recommendations.slice(0, 5).map((f: string) => `<li style="margin:4px 0">${esc(String(f).replace(/^\s*\d+[.)]\s*/, ''))}</li>`).join('')}</ol>` : '';
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:28px;background:#FAF7F2;color:#1F1E1B">
    <p style="margin:0;font-size:15px;font-weight:bold"><span style="display:inline-block;background:#D9F21C;border-radius:6px;padding:2px 7px;margin-right:6px">h</span>hyperadar</p>
    <p style="margin:18px 0 4px;font-size:14px">${esc(from)} μοιράστηκε μαζί σου μια έρευνα:</p>
    <h2 style="margin:0 0 6px;font-family:Georgia,serif;font-size:21px;line-height:1.3">«${esc(rep.brief)}»</h2>
    <p style="margin:0;font-size:12px;color:#6B675F">Δείγμα ${esc(Number(s.n || 0).toLocaleString('el-GR'))} προφίλ · ${esc(s.region)} · ${esc(s.sex)}</p>
    ${note ? `<p style="margin:16px 0 0;padding:12px 14px;background:#fff;border-left:3px solid #141413;font-size:13px">${esc(note)}</p>` : ''}
    ${adv?.headline ? `<p style="margin:22px 0 0;font-size:11px;font-weight:bold;color:#6B675F;letter-spacing:.05em">ΤΟ ΣΥΜΠΕΡΑΣΜΑ</p><p style="margin:4px 0 0;font-family:Georgia,serif;font-size:16px">${esc(adv.headline)}</p>` : ''}
    <p style="margin:22px 0 4px;font-size:11px;font-weight:bold;color:#6B675F;letter-spacing:.05em">ΒΑΣΙΚΑ ΝΟΥΜΕΡΑ</p>
    <table style="width:100%;border-collapse:collapse">${rows}</table>
    ${abHtml}
    ${recs}
    <p style="margin:26px 0"><a href="${link}" style="display:inline-block;background:#141413;color:#D9F21C;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">Δες ολόκληρη την έρευνα →</a></p>
    <p style="font-size:11px;color:#6B675F">Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών · hyperadar.eu</p></div>`;
}

export async function POST(req: NextRequest) {
  const caller = await getCaller();
  if (!caller.user_id) return NextResponse.json({ error: 'login', message: 'Συνδέσου για να μοιραστείς την έρευνα.' }, { status: 401 });
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  if (!URL_() || !KEY()) return NextResponse.json({ error: 'not_configured' }, { status: 503 });

  if (body.action === 'create') {
    const rep = body.report;
    if (!rep?.run?.results?.length) return NextResponse.json({ error: 'need_run' }, { status: 400 });
    if (rep.run) { delete rep.run.published_internal; delete rep.run.me; delete rep.run.ai_debug; }
    if (rep.design) { delete rep.design.me; delete rep.design.ai_debug; }
    if (rep.advise) { delete rep.advise.me; delete rep.advise.ai_debug; }
    rep.shared_at = new Date().toISOString();
    const text = JSON.stringify(rep);
    if (text.length > 1_500_000) return NextResponse.json({ error: 'too_big' }, { status: 413 });
    const id = newId();
    const r = await fetch(`${URL_()}/rest/v1/hyperadar_usage`, {
      method: 'POST', headers: H({ Prefer: 'return=minimal' }),
      body: JSON.stringify({ user_id: caller.user_id, var: id, result_type: 'share', question: text, model: 'share' })
    });
    if (!r.ok) return NextResponse.json({ error: 'store_failed' }, { status: 500 });
    return NextResponse.json({ ok: true, id, url: `${SITE}/simulator?share=${id}` });
  }

  if (body.action === 'email') {
    const id = String(body.id ?? '').replace(/[^a-z0-9]/g, '').slice(0, 20);
    const to: string[] = String(body.to ?? '').split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(x));
    const uniq = Array.from(new Set(to)).slice(0, MAX_TO);
    if (!uniq.length) return NextResponse.json({ error: 'bad_email', message: 'Γράψε τουλάχιστον ένα σωστό email.' }, { status: 400 });
    const x = await load(id);
    if (!x || (x.owner !== caller.user_id && caller.plan !== 'admin')) return NextResponse.json({ error: 'not_found' }, { status: 404 });
    // όριο ημέρας (προστασία από κατάχρηση)
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const c = await fetch(`${URL_()}/rest/v1/hyperadar_usage?select=id&user_id=eq.${caller.user_id}&result_type=eq.share_email&created_at=gte.${since}`, { headers: H({ Prefer: 'count=exact', Range: '0-0' }), cache: 'no-store' });
    const used = Number((c.headers.get('content-range') ?? '').split('/')[1] ?? 0) || 0;
    if (used + uniq.length > MAX_EMAILS_DAY) return NextResponse.json({ error: 'limit', message: 'Έφτασες το όριο αποστολών για σήμερα — δοκίμασε αύριο ή στείλε τον σύνδεσμο.' }, { status: 429 });
    const key = process.env.RESEND_API_KEY;
    if (!key) return NextResponse.json({ error: 'no_mail' }, { status: 503 });
    const from = caller.email ?? 'Ένας συνεργάτης';
    const note = String(body.note ?? '').slice(0, 500);
    const link = `${SITE}/simulator?share=${id}`;
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: process.env.HYPERADAR_FROM || 'Hyperadar <noreply@hyperadar.eu>',
        to: uniq, reply_to: caller.email ?? undefined,
        subject: `Έρευνα Hyperadar: ${String(x.data?.brief ?? '').slice(0, 80)}`,
        html: emailHtml(x.data, from, note, link)
      })
    });
    if (!r.ok) return NextResponse.json({ error: 'send_failed', message: 'Η αποστολή δεν έγινε — δοκίμασε ξανά.' }, { status: 502 });
    await fetch(`${URL_()}/rest/v1/hyperadar_usage`, {
      method: 'POST', headers: H({ Prefer: 'return=minimal' }),
      body: JSON.stringify(uniq.map(() => ({ user_id: caller.user_id, var: id, result_type: 'share_email', model: 'email' })))
    }).catch(() => {});
    return NextResponse.json({ ok: true, sent: uniq.length });
  }

  return NextResponse.json({ error: 'unknown_action' }, { status: 400 });
}
