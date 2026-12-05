'use client';

import { useState } from 'react';
import { createClient } from '@/utils/supabase/client';

// Hyperadar — δική του είσοδος/εγγραφή (email + κωδικός). Χωρίς κωδικούς πρόσκλησης.
const NEON = '#D9F21C';
const INK = '#1F1E1B';
const MUT = '#6B675F';
const LINE = '#E8E3D9';
const SERIF = 'Literata, Georgia, serif';

export default function HyperadarSignin() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const next = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('next') || '/simulator' : '/simulator';

  const go = async () => {
    setBusy(true); setMsg(null);
    const supabase = createClient();
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pass });
        if (error) { setMsg({ ok: false, text: friendly(error.message) }); }
        else { window.location.href = next; return; }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(), password: pass,
          options: { emailRedirectTo: `${window.location.origin}/simulator/signin?next=${encodeURIComponent(next)}` }
        });
        if (error) setMsg({ ok: false, text: friendly(error.message) });
        else if (data.session) { window.location.href = next; return; }
        else setMsg({ ok: true, text: 'Σου στείλαμε email επιβεβαίωσης. Πάτα τον σύνδεσμο μέσα στο email και μετά συνδέσου εδώ με τον κωδικό σου.' });
      }
    } catch (e: any) {
      setMsg({ ok: false, text: 'Πρόβλημα σύνδεσης — δοκίμασε ξανά.' });
    }
    setBusy(false);
  };

  return (
    <main className="min-h-screen px-6 py-16" style={{ background: '#FAF7F2', color: INK }}>
      <div className="mx-auto max-w-md rounded-3xl border bg-white p-8 shadow-sm" style={{ borderColor: LINE }}>
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg text-lg font-black" style={{ background: NEON, color: '#141413' }}>h</span>
          <span className="text-lg font-bold tracking-tight">hyperadar</span>
        </div>
        <h1 className="mt-5 text-2xl font-semibold" style={{ fontFamily: SERIF }}>
          {mode === 'in' ? 'Σύνδεση' : 'Δημιούργησε λογαριασμό'}
        </h1>
        <p className="mt-1 text-sm" style={{ color: MUT }}>
          {mode === 'in' ? 'Με το email και τον κωδικό σου.' : 'Παίρνεις 3 δωρεάν έρευνες με όλα τα χαρακτηριστικά.'}
        </p>

        <div className="mt-5 flex gap-2">
          <button onClick={() => { setMode('in'); setMsg(null); }} className="rounded-full border px-4 py-1.5 text-sm font-semibold"
            style={mode === 'in' ? { background: '#141413', color: NEON, borderColor: '#141413' } : { borderColor: LINE, color: INK }}>Σύνδεση</button>
          <button onClick={() => { setMode('up'); setMsg(null); }} className="rounded-full border px-4 py-1.5 text-sm font-semibold"
            style={mode === 'up' ? { background: '#141413', color: NEON, borderColor: '#141413' } : { borderColor: LINE, color: INK }}>Εγγραφή</button>
        </div>

        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="email"
          className="mt-5 w-full rounded-xl border px-4 py-3 text-sm outline-none" style={{ borderColor: LINE, background: '#FDFCFA' }} />
        <input value={pass} onChange={(e) => setPass(e.target.value)} type="password" placeholder="κωδικός (τουλάχιστον 6 χαρακτήρες)"
          onKeyDown={(e) => e.key === 'Enter' && go()}
          className="mt-3 w-full rounded-xl border px-4 py-3 text-sm outline-none" style={{ borderColor: LINE, background: '#FDFCFA' }} />
        <button onClick={go} disabled={busy || !email.trim() || pass.length < 6}
          className="mt-4 w-full rounded-xl py-3 text-sm font-bold disabled:opacity-50" style={{ background: '#141413', color: NEON }}>
          {busy ? 'Μια στιγμή…' : mode === 'in' ? 'Σύνδεση →' : 'Δημιουργία λογαριασμού →'}
        </button>

        {msg && (
          <p className="mt-4 rounded-xl px-4 py-3 text-sm" style={msg.ok ? { background: '#E4F2E9', color: '#1D7A5F' } : { background: '#FBF0F0', color: '#8A3B3B' }}>{msg.text}</p>
        )}
        <p className="mt-5 text-[11px]" style={{ color: MUT }}>Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών · <a href="/terms" className="underline">Όροι</a> · <a href="/privacy" className="underline">Απόρρητο</a></p>
      </div>
    </main>
  );
}

function friendly(m: string) {
  const s = m.toLowerCase();
  if (s.includes('invalid login')) return 'Λάθος email ή κωδικός.';
  if (s.includes('already registered') || s.includes('already exists')) return 'Υπάρχει ήδη λογαριασμός με αυτό το email — πάτα «Σύνδεση».';
  if (s.includes('email not confirmed')) return 'Δεν έχει επιβεβαιωθεί το email — πάτα τον σύνδεσμο που σου στείλαμε.';
  if (s.includes('password')) return 'Ο κωδικός πρέπει να έχει τουλάχιστον 6 χαρακτήρες.';
  return 'Δεν έγινε: ' + m;
}
