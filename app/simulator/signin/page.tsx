'use client';

import { useState } from 'react';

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
  const [codeStep, setCodeStep] = useState<null | 'signup' | 'recovery'>(null);
  const [code, setCode] = useState('');
  const [newPass, setNewPass] = useState('');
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
    // Το κουμπί δεν «κλειδώνει» σιωπηλά — λέμε τι λείπει
    if (!email.trim() || !email.includes('@')) { setMsg({ ok: false, text: 'Γράψε το email σου.' }); return; }
    if (pass.length < 6) { setMsg({ ok: false, text: mode === 'in' ? 'Γράψε τον κωδικό σου (τουλάχιστον 6 χαρακτήρες). Αν τον ξέχασες, πάτα «Ξέχασα τον κωδικό μου».' : 'Διάλεξε έναν κωδικό με τουλάχιστον 6 χαρακτήρες — μετά σου στέλνουμε email με 6ψήφιο κωδικό επιβεβαίωσης.' }); return; }
    setBusy(true); setMsg(null);
    try {
      if (mode === 'up') {
        // Στοιχεία εγγραφής → δικός μας πίνακας (με συγκατάθεση για ενημερώσεις)
        try {
          await fetch('/api/hyperadar/survey', { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'lead', email: email.trim(), name, company, role, region, source, purpose, consent }) });
        } catch { /* δεν μπλοκάρει την εγγραφή */ }
      }
      const r = await fetch('/api/hyperadar/auth', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: mode === 'in' ? 'signin' : 'signup', email: email.trim(), password: pass, next })
      });
      const d = await r.json();
      if (!d.ok) { setMsg({ ok: false, text: d.message ?? 'Δεν έγινε — δοκίμασε ξανά.' }); }
      else if (d.session) { window.location.href = d.next || next; return; }
      else if (d.need_code) { setCodeStep(d.kind === 'signup' ? 'signup' : 'recovery'); setMsg({ ok: true, text: d.message }); }
      else setMsg({ ok: true, text: d.message ?? 'Έλεγξε το email σου.' });
    } catch {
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
          {mode === 'in' ? 'Με το email και τον κωδικό σου.' : 'Παίρνεις 4 δωρεάν έρευνες, έως 100 ερωτώμενοι η καθεμία — η πρώτη με όλα τα Pro.'}
        </p>

        <div className="mt-5 flex gap-2">
          <button onClick={() => { setMode('in'); setMsg(null); }} className="rounded-full border px-4 py-1.5 text-sm font-semibold"
            style={mode === 'in' ? { background: '#141413', color: NEON, borderColor: '#141413' } : { borderColor: LINE, color: INK }}>Σύνδεση</button>
          <button onClick={() => { setMode('up'); setMsg(null); }} className="rounded-full border px-4 py-1.5 text-sm font-semibold"
            style={mode === 'up' ? { background: '#141413', color: NEON, borderColor: '#141413' } : { borderColor: LINE, color: INK }}>Εγγραφή</button>
        </div>

        {codeStep && (
          <div className="mt-5 rounded-2xl p-4" style={{ background: '#FAF7F2' }}>
            <p className="text-sm font-semibold">Γράψε τον 6ψήφιο κωδικό από το email</p>
            <p className="mt-1 text-xs" style={{ color: MUT }}>Email: <b>{email}</b></p>
            <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" placeholder="123456"
              className="mt-3 w-full rounded-xl border px-4 py-3 text-center text-2xl font-bold tracking-[0.4em] outline-none" style={{ borderColor: LINE, background: '#fff' }} />
            {codeStep === 'recovery' && (
              <input value={newPass} onChange={(e) => setNewPass(e.target.value)} type="password" placeholder="νέος κωδικός (τουλάχιστον 6 χαρακτήρες)"
                className="mt-3 w-full rounded-xl border px-4 py-3 text-sm outline-none" style={{ borderColor: LINE, background: '#fff' }} />
            )}
            <button onClick={async () => {
                setBusy(true); setMsg(null);
                try {
                  const r = await fetch('/api/hyperadar/auth', { method: 'POST', headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ action: 'verify_code', kind: codeStep, email: email.trim(), code, password: codeStep === 'recovery' ? newPass : pass, next }) });
                  const d = await r.json();
                  if (d.ok && d.session) { window.location.href = d.next || next; return; }
                  setMsg({ ok: Boolean(d.ok), text: d.message ?? 'Δεν έγινε — δοκίμασε ξανά.' });
                } catch { setMsg({ ok: false, text: 'Πρόβλημα σύνδεσης — δοκίμασε ξανά.' }); }
                setBusy(false);
              }}
              disabled={busy || code.replace(/\D/g, '').length < 6 || (codeStep === 'recovery' && newPass.length < 6)}
              className="mt-3 w-full rounded-xl py-3 text-sm font-bold disabled:opacity-50" style={{ background: '#141413', color: NEON }}>
              {busy ? 'Μια στιγμή…' : codeStep === 'recovery' ? 'Όρισε νέο κωδικό και μπες →' : 'Επιβεβαίωση και είσοδος →'}
            </button>
            <button onClick={() => { setCodeStep(null); setCode(''); setMsg(null); }} className="mt-2 text-xs underline" style={{ color: MUT }}>Πίσω</button>
          </div>
        )}
        {!codeStep && (<>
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
        <button onClick={go} disabled={busy}
          className="mt-4 w-full rounded-xl py-3 text-sm font-bold disabled:opacity-50" style={{ background: '#141413', color: NEON }}>
          {busy ? 'Μια στιγμή…' : mode === 'in' ? 'Σύνδεση →' : 'Δημιουργία λογαριασμού →'}
        </button>

        {mode === 'in' && (
          <button onClick={async () => {
              if (!email.trim()) { setMsg({ ok: false, text: 'Γράψε πρώτα το email σου.' }); return; }
              setBusy(true); setMsg(null);
              try {
                const r = await fetch('/api/hyperadar/auth', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'send_code', kind: 'recovery', email: email.trim(), next }) });
                const d = await r.json();
                if (d.ok) setCodeStep('recovery');
                setMsg({ ok: Boolean(d.ok), text: d.message ?? (d.ok ? 'Έλεγξε το email σου.' : 'Δεν έγινε — δοκίμασε ξανά.') });
              } catch { setMsg({ ok: false, text: 'Πρόβλημα σύνδεσης — δοκίμασε ξανά.' }); }
              setBusy(false);
            }}
            className="mt-3 text-xs underline" style={{ color: MUT }}>Ξέχασα τον κωδικό μου</button>
        )}
        </>)}
        {msg && (
          <p className="mt-4 rounded-xl px-4 py-3 text-sm" style={msg.ok ? { background: '#E4F2E9', color: '#1D7A5F' } : { background: '#FBF0F0', color: '#8A3B3B' }}>{msg.text}</p>
        )}
        <p className="mt-5 text-[11px]" style={{ color: MUT }}>Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών · <a href="/hyperadar/terms" className="underline">Όροι</a> · <a href="/hyperadar/privacy" className="underline">Απόρρητο</a></p>
      </div>
    </main>
  );
}
