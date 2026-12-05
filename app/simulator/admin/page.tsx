'use client';

import { useEffect, useState } from 'react';

// Hyperadar — σελίδα διαχειριστή (μόνο για admin emails): στήσιμο πινάκων πιστώσεων + προϊόντων Stripe
const NEON = '#D9F21C';
const INK = '#1F1E1B';
const MUT = '#6B675F';
const LINE = '#E8E3D9';

export default function HyperadarAdmin() {
  const [diag, setDiag] = useState<any>(null);
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [act, setAct] = useState({ email: '', plan: 'pro', months: '3' });

  const call = async (action: string, extra = '') => {
    setBusy(action);
    try {
      const r = await fetch(`/api/hyperadar/admin?action=${action}${extra}`, { cache: 'no-store' });
      const d = await r.json();
      if (action === 'diag') setDiag(d);
      setLog((l) => [`${action}: ${JSON.stringify(d)}`, ...l]);
      if (action !== 'diag') await call('diag');
    } catch (e: any) {
      setLog((l) => [`${action}: σφάλμα ${String(e?.message ?? e)}`, ...l]);
    }
    setBusy('');
  };

  useEffect(() => { call('diag'); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const notAdmin = diag && diag.error === 'not_found';

  return (
    <main className="min-h-screen px-6 py-10" style={{ background: '#FAF7F2', color: INK }}>
      <div className="mx-auto max-w-2xl">
        <h1 className="text-2xl font-semibold" style={{ fontFamily: 'Literata, Georgia, serif' }}>Hyperadar — Στήσιμο</h1>
        <p className="mt-1 text-sm" style={{ color: MUT }}>Μία φορά, από τον διαχειριστή. Τρέχει με τα κλειδιά που έχει ήδη ο server — δεν χρειάζεται να επικολλήσεις τίποτα.</p>

        {notAdmin && (
          <div className="mt-6 rounded-2xl px-5 py-4 text-sm" style={{ background: '#141413', color: '#fff' }}>
            Πρέπει να είσαι συνδεδεμένος με λογαριασμό διαχειριστή. <a href="/simulator/signin?next=/simulator/admin" className="font-bold underline" style={{ color: NEON }}>Σύνδεση →</a>
          </div>
        )}

        {diag && !notAdmin && (
          <div className="mt-6 rounded-2xl border bg-white p-5 text-sm" style={{ borderColor: LINE }}>
            <p><b>Βάση εφαρμογής:</b> {diag.supabase_ref ?? '—'} · <b>Postgres:</b> {diag.postgres_ref ?? '—'} · {diag.same_database ? '✅ ίδια βάση' : '⚠️ διαφορετική βάση — δεν θα τρέξει migration'}</p>
            <p className="mt-1"><b>Πίνακες πιστώσεων:</b> {diag.tables_exist === true ? '✅ υπάρχουν' : diag.tables_exist === false ? '❌ δεν υπάρχουν' : '—'}</p>
            <p className="mt-1"><b>Stripe:</b> {diag.stripe_mode === 'live' ? 'ζωντανό (live)' : 'δοκιμαστικό (test)'}</p>
            <p className="mt-1"><b>Polar:</b> {diag.polar === 'production' ? '🟢 ζωντανό (πραγματικές πληρωμές)' : diag.polar === 'sandbox' ? 'δοκιμαστικό (sandbox)' : '❌ δεν έχει μπει το POLAR_ACCESS_TOKEN'}{diag.polar !== 'not_configured' && (diag.polar_webhook ? ' · webhook ✅' : ' · webhook —')}</p>
          </div>
        )}

        {!notAdmin && (
          <div className="mt-5 flex flex-wrap gap-3">
            <button onClick={() => call('migrate')} disabled={!!busy || !diag?.same_database}
              className="rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50" style={{ background: '#141413', color: NEON }}>
              {busy === 'migrate' ? 'Στήνω πίνακες…' : '1. Στήσε τους πίνακες πιστώσεων'}
            </button>
            <button onClick={() => call('stripe')} disabled={!!busy}
              className="rounded-xl border px-5 py-3 text-sm font-bold disabled:opacity-50" style={{ borderColor: '#141413', background: '#fff', color: INK }}>
              {busy === 'stripe' ? 'Φτιάχνω προϊόντα…' : '2. Φτιάξε τα προϊόντα Stripe (Starter 99€ · Pro 290€)'}
            </button>
            <button onClick={() => call('polar')} disabled={!!busy || diag?.polar === 'not_configured'}
              className="rounded-xl border px-5 py-3 text-sm font-bold disabled:opacity-50" style={{ borderColor: '#141413', background: '#fff', color: INK }}>
              {busy === 'polar' ? 'Φτιάχνω πακέτα…' : '3. Φτιάξε τα πακέτα στο Polar (1/3/6/12 μήνες)'}
            </button>
            <button onClick={() => call('diag')} disabled={!!busy} className="text-sm underline" style={{ color: MUT }}>↻ Έλεγχος</button>
          </div>
        )}

        {!notAdmin && diag && (
          <div className="mt-8 rounded-2xl border bg-white p-5 text-sm" style={{ borderColor: LINE }}>
            <h2 className="text-lg font-semibold" style={{ fontFamily: 'Literata, Georgia, serif' }}>Ενεργοποίηση πελάτη (χειροκίνητα)</h2>
            <p className="mt-1 text-xs" style={{ color: MUT }}>Για πληρωμή με έμβασμα ή Custom. Ο πελάτης πρέπει να έχει κάνει εγγραφή με αυτό το email. Αν έχει ήδη ενεργό πακέτο, οι μήνες προστίθενται στο τέλος.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input value={act.email} onChange={(e) => setAct({ ...act, email: e.target.value })} placeholder="email πελάτη"
                className="min-w-[220px] flex-1 rounded-lg border px-3 py-2" style={{ borderColor: LINE }} />
              <select value={act.plan} onChange={(e) => setAct({ ...act, plan: e.target.value })} className="rounded-lg border px-3 py-2" style={{ borderColor: LINE }}>
                <option value="starter">Starter</option><option value="pro">Pro</option><option value="custom">Custom</option>
              </select>
              <select value={act.months} onChange={(e) => setAct({ ...act, months: e.target.value })} className="rounded-lg border px-3 py-2" style={{ borderColor: LINE }}>
                {['1', '3', '6', '12'].map((m) => <option key={m} value={m}>{m} {m === '1' ? 'μήνας' : 'μήνες'}</option>)}
              </select>
              <button disabled={!!busy || !act.email.includes('@')}
                onClick={() => call('activate', `&email=${encodeURIComponent(act.email)}&plan=${act.plan}&months=${act.months}`)}
                className="rounded-xl px-4 py-2 font-bold disabled:opacity-50" style={{ background: '#141413', color: NEON }}>
                {busy === 'activate' ? '…' : 'Ενεργοποίηση'}
              </button>
            </div>
          </div>
        )}

        {log.length > 0 && (
          <pre className="mt-6 max-h-80 overflow-auto rounded-2xl border bg-white p-4 text-[11px]" style={{ borderColor: LINE, color: MUT }}>{log.join('\n\n')}</pre>
        )}
      </div>
    </main>
  );
}
