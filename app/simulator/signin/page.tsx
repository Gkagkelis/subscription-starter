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
  const [mode, setMode] = useState<'in' | 'up'>(
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === 'up' ? 'up' : 'in'
  );
  const [purpose, setPurpose] = useState('');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [region, setRegion] = useState('');
  const [source, setSource] = useState('');
  const [consent, setConsent] = useState(false);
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
        // Στοιχεία εγγραφής → δικός μας πίνακας (με συγκατάθεση για ενημερώσεις)
        try {
          await fetch('/api/hyperadar/survey', { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'lead', email: email.trim(), name, company, role, region, source, purpose, consent }) });
        } catch { /* δεν μπλοκάρει την εγγραφή */ }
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
          {mode === 'in' ? 'Με το email και τον κωδικό σου.' : 'Παίρνεις 4 δωρεάν έρευνες — η πρώτη με όλα τα Pro.'}
        </p>

        <div className="mt-5 flex gap-2">
          <button onClick={() => { setMode('in'); setMsg(null); }} className="rounded-full border px-4 py-1.5 text-sm font-semibold"
            style={mode === 'in' ? { background: '#141413', color: NEON, borderColor: '#141413' } : { borderColor: LINE, color: INK }}>Σύνδεση</button>
          <button onClick={() => { setMode('up'); setMsg(null); }} className="rounded-full border px-4 py-1.5 text-sm font-semibold"
            style={mode === 'up' ? { background: '#141413', color: NEON, borderColor: '#141413' } : { borderColor: LINE, color: INK }}>Εγγραφή</button>
        </div>

        {mode === 'up' && (
          <div className="mt-5 grid grid-cols-2 gap-3">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ονοματεπώνυμο" className="col-span-2 rounded-xl border px-4 py-3 text-sm outline-none" style={{ borderColor: LINE, background: '#FDFCFA' }} />
            <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Εταιρεία / brand" className="rounded-xl border px-4 py-3 text-sm outline-none" style={{ borderColor: LINE, background: '#FDFCFA' }} />
            <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-xl border px-3 py-3 text-sm outline-none" style={{ borderColor: LINE, background: '#FDFCFA', color: role ? INK : MUT }}>
              <option value="">Ιδιότητα…</option>
              <option value="brand">Brand / εταιρεία</option>
              <option value="agency">Διαφημιστική / agency</option>
              <option value="creator">Creator / influencer</option>
              <option value="consultant">Σύμβουλος / ερευνητής</option>
              <option value="media">ΜΜΕ</option>
              <option value="student">Φοιτητής / ακαδημαϊκός</option>
              <option value="other">Άλλο</option>
            </select>
            <select value={region} onChange={(e) => setRegion(e.target.value)} className="rounded-xl border px-3 py-3 text-sm outline-none" style={{ borderColor: LINE, background: '#FDFCFA', color: region ? INK : MUT }}>
              <option value="">Περιοχή…</option>
              {['Αττική', 'Θεσσαλονίκη', 'Κρήτη', 'Πελοπόννησος', 'Κεντρική Μακεδονία', 'Θεσσαλία', 'Ήπειρος', 'Δυτική Ελλάδα', 'Στερεά Ελλάδα', 'Ανατ. Μακεδονία & Θράκη', 'Δυτική Μακεδονία', 'Νησιά Αιγαίου', 'Ιόνια Νησιά', 'Κύπρος', 'Εξωτερικό'].map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <select value={purpose} onChange={(e) => setPurpose(e.target.value)} className="col-span-2 rounded-xl border px-3 py-3 text-sm outline-none" style={{ borderColor: LINE, background: '#FDFCFA', color: purpose ? INK : MUT }}>
              <option value="">Γιατί εγγράφεσαι;</option>
              <option value="product">Νέο προϊόν / λανσάρισμα</option>
              <option value="research">Έρευνα αγοράς</option>
              <option value="campaign">Καμπάνια / διαφήμιση</option>
              <option value="content">Περιεχόμενο / κανάλι</option>
              <option value="pricing">Τιμολόγηση</option>
              <option value="academic">Ακαδημαϊκή χρήση</option>
              <option value="curious">Απλώς περιέργεια</option>
            </select>
            <select value={source} onChange={(e) => setSource(e.target.value)} className="rounded-xl border px-3 py-3 text-sm outline-none" style={{ borderColor: LINE, background: '#FDFCFA', color: source ? INK : MUT }}>
              <option value="">Πώς μας βρήκες;</option>
              <option value="viewscope">Από το viewscope.gr</option>
              <option value="social">Social media</option>
              <option value="referral">Σύσταση</option>
              <option value="search">Αναζήτηση</option>
              <option value="event">Εκδήλωση / παρουσίαση</option>
              <option value="other">Άλλο</option>
            </select>
          </div>
        )}
        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="email"
          className="mt-5 w-full rounded-xl border px-4 py-3 text-sm outline-none" style={{ borderColor: LINE, background: '#FDFCFA' }} />
        <input value={pass} onChange={(e) => setPass(e.target.value)} type="password" placeholder="κωδικός (τουλάχιστον 6 χαρακτήρες)"
          onKeyDown={(e) => e.key === 'Enter' && go()}
          className="mt-3 w-full rounded-xl border px-4 py-3 text-sm outline-none" style={{ borderColor: LINE, background: '#FDFCFA' }} />
        {mode === 'up' && (
          <label className="mt-3 flex items-start gap-2 text-[12px]" style={{ color: MUT }}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
            <span>Θέλω να λαμβάνω ενημερώσεις και προσφορές του Hyperadar στο email μου. Μπορώ να το αλλάξω όποτε θέλω.</span>
          </label>
        )}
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
