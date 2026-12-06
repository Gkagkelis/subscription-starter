'use client';

import { useEffect, useState } from 'react';

// Επιστροφή από το checkout του Polar → ενεργοποίηση πακέτου
const NEON = '#D9F21C';
const INK = '#1F1E1B';
const MUT = '#6B675F';
const SERIF = 'Literata, Georgia, serif';

export default function Thanks() {
  const [st, setSt] = useState<{ phase: 'wait' | 'ok' | 'pending' | 'err'; plan?: string; until?: string; extra?: number; extra_total?: number }>({ phase: 'wait' });

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('checkout_id');
    if (!id) { setSt({ phase: 'err' }); return; }
    let tries = 0;
    const tick = async () => {
      tries += 1;
      try {
        const r = await fetch('/api/hyperadar/polar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'confirm', checkout_id: id }) });
        const d = await r.json();
        if (d.ok) { setSt({ phase: 'ok', plan: d.plan, until: d.until, extra: d.extra, extra_total: d.extra_total }); return; }
        if (['open', 'confirmed'].includes(d.status) && tries < 10) { setSt({ phase: 'pending' }); setTimeout(tick, 2500); return; }
        setSt({ phase: tries >= 10 ? 'pending' : 'err' });
      } catch { if (tries < 10) setTimeout(tick, 2500); else setSt({ phase: 'err' }); }
    };
    tick();
  }, []);

  const until = st.until ? new Date(st.until).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const label = st.plan === 'pro' ? 'Pro' : st.plan === 'starter' ? 'Starter' : st.plan ?? '';

  return (
    <main className="flex min-h-screen items-center justify-center px-6" style={{ background: '#FAF7F2', color: INK }}>
      <div className="max-w-md rounded-3xl border bg-white p-8 text-center" style={{ borderColor: '#E8E3D9' }}>
        <a href="/hyperadar" className="mx-auto flex w-fit items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg text-lg font-black" style={{ background: NEON, color: '#141413' }}>h</span>
          <span className="text-xl font-bold tracking-tight">hyperadar</span>
        </a>
        {st.phase === 'wait' && <p className="mt-5" style={{ color: MUT }}>Επιβεβαιώνω την πληρωμή…</p>}
        {st.phase === 'pending' && <p className="mt-5" style={{ color: MUT }}>Η πληρωμή επεξεργάζεται. Θα ενεργοποιηθεί σε λίγα λεπτά — μπορείς να πας στο Studio.</p>}
        {st.phase === 'ok' && (
          <>
            <h1 className="mt-5 text-2xl font-semibold" style={{ fontFamily: SERIF }}>Ευχαριστούμε!</h1>
            {st.extra
              ? <p className="mt-2">Προστέθηκαν <b>{st.extra} έξτρα έρευνες</b> στον λογαριασμό σου{st.extra_total ? <> (σύνολο έξτρα: <b>{st.extra_total}</b>)</> : ''}. Δεν λήγουν με τη μηνιαία ανανέωση.</p>
              : <p className="mt-2">Το <b>{label}</b> σου είναι ενεργό{until ? <> έως <b>{until}</b></> : ''}.</p>}
            <p className="mt-1 text-xs" style={{ color: MUT }}>Εφάπαξ πληρωμή — δεν θα γίνει καμία αυτόματη χρέωση. Η επιβεβαίωση έρχεται με email· το τιμολόγιο (με επωνυμία και ΑΦΜ) το κατεβάζεις από τον σύνδεσμο του email.</p>
          </>
        )}
        {st.phase === 'err' && <p className="mt-5" style={{ color: '#8A3B3B' }}>Δεν βρήκα την πληρωμή. Αν χρεώθηκες, γράψε μας στο info@viewscope.gr και το τακτοποιούμε αμέσως.</p>}
        <a href="/simulator" className="mt-6 inline-block rounded-xl px-5 py-3 text-sm font-bold" style={{ background: '#141413', color: NEON }}>Στο Studio →</a>
      </div>
    </main>
  );
}
