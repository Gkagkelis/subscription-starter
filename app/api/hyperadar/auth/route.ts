import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { createClient as createAdmin } from '@supabase/supabase-js';

// 6ψήφιος κωδικός με ΔΙΚΟ ΜΑΣ email (Resend) — παρακάμπτει τα email/links της Supabase
async function sendCodeFrom(from: string, email: string, code: string, purpose: 'signup' | 'recovery') {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from,
      to: email,
      subject: purpose === 'signup' ? 'Ο κωδικός επιβεβαίωσης για το Hyperadar' : 'Ο κωδικός επαναφοράς για το Hyperadar',
      html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#1F1E1B">
        <p style="font-size:14px;color:#6B675F">hyperadar</p>
        <h2 style="margin:8px 0">${purpose === 'signup' ? 'Επιβεβαίωση λογαριασμού' : 'Επαναφορά κωδικού'}</h2>
        <p>Γράψε αυτόν τον κωδικό στη σελίδα του Hyperadar:</p>
        <p style="font-size:32px;font-weight:bold;letter-spacing:6px;background:#FAF7F2;padding:14px 18px;border-radius:12px;display:inline-block">${code}</p>
        <p style="font-size:12px;color:#6B675F">Ισχύει για λίγα λεπτά. Αν δεν το ζήτησες εσύ, αγνόησέ το.</p>
      </div>`
    })
  });
  return r.ok;
}

// Αποστολή από το δικό μας domain (hyperadar.eu)· αν δεν έχει επαληθευτεί ακόμη στο Resend,
// δοκιμαστική διεύθυνση του Resend (φτάνει μόνο στο email του ιδιοκτήτη).
async function sendCode(email: string, code: string, purpose: 'signup' | 'recovery') {
  const own = process.env.HYPERADAR_FROM || 'Hyperadar <noreply@hyperadar.eu>';
  if (await sendCodeFrom(own, email, code, purpose)) return true;
  return sendCodeFrom('Hyperadar <onboarding@resend.dev>', email, code, purpose);
}

function admin() {
  return createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL || '', process.env.SUPABASE_SERVICE_ROLE_KEY || '', { auth: { persistSession: false } });
}

export const runtime = 'nodejs';

// Hyperadar — είσοδος/εγγραφή από τον SERVER (τα cookies συνεδρίας γράφονται εδώ).
// Ο browser δεν αγγίζει ποτέ κλειδιά Supabase.
export async function POST(req: NextRequest) {
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, message: 'invalid_json' }, { status: 400 }); }
  const action = String(body.action ?? '');
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  const next = String(body.next ?? '/simulator');
  const noPass = ['reset', 'send_code', 'verify_code'].includes(action) && !(action === 'send_code' && body.kind === 'signup');
  if (!email.includes('@') || (!noPass && password.length < 6)) return NextResponse.json({ ok: false, message: 'Έλεγξε email και κωδικό (τουλάχιστον 6 χαρακτήρες).' }, { status: 400 });

  const supabase = createClient();
  try {
    if (action === 'signin') {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return NextResponse.json({ ok: false, message: friendly(error.message) }, { status: 401 });
      return NextResponse.json({ ok: true, session: Boolean(data.session), next });
    }
    if (action === 'signup') {
      const origin = req.nextUrl.origin;
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { emailRedirectTo: `${origin}/simulator/signin?next=${encodeURIComponent(next)}` }
      });
      if (error) return NextResponse.json({ ok: false, message: friendly(error.message) }, { status: 400 });
      if (data.session) return NextResponse.json({ ok: true, session: true, next });
      // Χρειάζεται επιβεβαίωση: ΔΙΚΟΣ ΜΑΣ 6ψήφιος κωδικός (τα links της Supabase δεν δουλεύουν εδώ)
      const ad = admin();
      const { data: g } = await ad.auth.admin.generateLink({ type: 'signup', email, password });
      const code = (g as any)?.properties?.email_otp;
      if (code && (await sendCode(email, String(code), 'signup')))
        return NextResponse.json({ ok: true, session: false, need_code: true, kind: 'signup', next, message: 'Σου στείλαμε 6ψήφιο κωδικό επιβεβαίωσης στο email. Γράψε τον εδώ.' });
      return NextResponse.json({ ok: true, session: false, next, message: 'Σου στείλαμε email επιβεβαίωσης.' });
    }
    if (action === 'send_code') {
      // kind: 'recovery' (ξέχασα κωδικό) ή 'signup' (νέος λογαριασμός, με password)
      const kind: 'recovery' | 'signup' = body.kind === 'signup' ? 'signup' : 'recovery';
      const ad = admin();
      const { data, error } = kind === 'signup'
        ? await ad.auth.admin.generateLink({ type: 'signup', email, password })
        : await ad.auth.admin.generateLink({ type: 'recovery', email });
      if (error) return NextResponse.json({ ok: false, message: friendly(error.message) }, { status: 400 });
      const code = (data as any)?.properties?.email_otp;
      if (!code) return NextResponse.json({ ok: false, message: 'Δεν βγήκε κωδικός — δοκίμασε ξανά.' }, { status: 500 });
      const sent = await sendCode(email, String(code), kind);
      if (!sent) return NextResponse.json({ ok: false, message: 'Δεν στάλθηκε το email με τον κωδικό.' }, { status: 500 });
      return NextResponse.json({ ok: true, need_code: true, kind, message: 'Σου στείλαμε 6ψήφιο κωδικό στο email. Γράψ' + "'" + ' τον εδώ.' });
    }
    if (action === 'verify_code') {
      const kind: 'recovery' | 'signup' = body.kind === 'signup' ? 'signup' : 'recovery';
      const code = String(body.code ?? '').replace(/\D/g, '').slice(0, 8);
      if (code.length < 6) return NextResponse.json({ ok: false, message: 'Γράψε τον 6ψήφιο κωδικό.' }, { status: 400 });
      const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: kind });
      if (error) return NextResponse.json({ ok: false, message: 'Λάθος ή ληγμένος κωδικός — ζήτα νέο.' }, { status: 401 });
      if (kind === 'recovery' && password.length >= 6) {
        const { error: e2 } = await supabase.auth.updateUser({ password });
        if (e2) return NextResponse.json({ ok: false, message: 'Μπήκες, αλλά ο νέος κωδικός δεν αποθηκεύτηκε: ' + e2.message }, { status: 200 });
      }
      return NextResponse.json({ ok: true, session: Boolean(data.session), next });
    }
    if (action === 'reset') {
      // Σύνδεσμος επαναφοράς κωδικού → η υπάρχουσα ροή της εφαρμογής (/auth/reset_password → /signin/update_password)
      const origin = req.nextUrl.origin;
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/reset_password` });
      if (error) return NextResponse.json({ ok: false, message: friendly(error.message) }, { status: 400 });
      return NextResponse.json({ ok: true, session: false, message: 'Σου στείλαμε email με σύνδεσμο επαναφοράς κωδικού. Πάτα τον, όρισε νέο κωδικό και μετά συνδέσου εδώ.' });
    }
    if (action === 'signout') {
      await supabase.auth.signOut();
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ ok: false, message: 'unknown_action' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ ok: false, message: 'Πρόβλημα σύνδεσης — δοκίμασε ξανά.' }, { status: 500 });
  }
}

function friendly(m: string) {
  const s = (m || '').toLowerCase();
  if (s.includes('invalid login')) return 'Λάθος email ή κωδικός.';
  if (s.includes('already registered') || s.includes('already exists') || s.includes('already been registered')) return 'Υπάρχει ήδη λογαριασμός με αυτό το email — πάτα «Σύνδεση».';
  if (s.includes('email not confirmed')) return 'Δεν έχει επιβεβαιωθεί το email — πάτα τον σύνδεσμο που σου στείλαμε.';
  if (s.includes('password')) return 'Ο κωδικός πρέπει να έχει τουλάχιστον 6 χαρακτήρες.';
  if (s.includes('rate limit')) return 'Πολλές προσπάθειες — περίμενε ένα λεπτό και ξαναδοκίμασε.';
  return 'Δεν έγινε: ' + m;
}
