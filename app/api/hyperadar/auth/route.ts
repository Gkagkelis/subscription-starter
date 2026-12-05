import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';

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
  if (!email.includes('@') || (action !== 'reset' && password.length < 6)) return NextResponse.json({ ok: false, message: 'Έλεγξε email και κωδικό (τουλάχιστον 6 χαρακτήρες).' }, { status: 400 });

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
      // Αν η Supabase δεν απαιτεί επιβεβαίωση email, υπάρχει ήδη συνεδρία
      return NextResponse.json({ ok: true, session: Boolean(data.session), next,
        message: data.session ? null : 'Σου στείλαμε email επιβεβαίωσης. Πάτα τον σύνδεσμο μέσα στο email και μετά συνδέσου εδώ με τον κωδικό σου.' });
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
