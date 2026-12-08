'use client';
// HYPERADAR 2027 — My Hyperadar Studio: Ο προσωπικός σου χώρος έρευνας (SPEC §25 · ADDENDUM §1). Μόνο ανάγνωση — καμία χρέωση, καμία κλήση AI.
import { useEffect, useState } from 'react';

const NEON = '#D9F21C', INK = '#1F1E1B', MUT = '#6B675F', LINE = '#E8E3D9', PAPER = '#FBFAF7', SERIF = 'Literata, Georgia, serif';
const TYPE: Record<string, string> = { quick: 'Quick', basic: 'Basic', plus: 'Plus', deep: 'Deep', strategic: 'Strategic' };
const STATUS: Record<string, string> = { draft: 'Πρόχειρο', queued: 'Στην ουρά', running: 'Σε εξέλιξη', completed: 'Ολοκληρώθηκε', failed: 'Δεν ολοκληρώθηκε', cancelled: 'Ακυρώθηκε' };
const STAGE: Record<string, string> = { queued: 'Στην ουρά', start: 'Ερωτηματολόγιο & δείγμα', run: 'Απαντήσεις', chunk: 'Απαντήσεις', qc: 'Έλεγχος ποιότητας', micro: 'Συνθετικά προφίλ', save: 'Αποθήκευση' };
const dt = (s?: string | null) => (s ? new Date(s).toLocaleDateString('el-GR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const call = (body: any) => fetch('/api/hyperadar/studio', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, j: await r.json().catch(() => ({})) }));

export default function Studio2027() {
  const [ov, setOv] = useState<any>(null); const [err, setErr] = useState('');
  const [list, setList] = useState<any>(null); const [q, setQ] = useState(''); const [type, setType] = useState(''); const [status, setStatus] = useState('');
  const [open, setOpen] = useState<any>(null);
  useEffect(() => { call({ action: 'overview' }).then(({ status, j }) => (status === 401 ? setErr('login') : status !== 200 ? setErr(j.error ?? 'error') : setOv(j))); }, []);
  useEffect(() => { const t = setTimeout(() => call({ action: 'studies', q, type: type || undefined, status: status || undefined }).then(({ j }) => setList(j)), 250); return () => clearTimeout(t); }, [q, type, status]);
  useEffect(() => { if (!ov?.jobs?.length) return; const t = setInterval(() => call({ action: 'overview' }).then(({ j }) => j?.ok && setOv(j)), 8000); return () => clearInterval(t); }, [ov?.jobs?.length]);
  const b = ov?.balances ?? {};
  if (err === 'login') return <main style={{ padding: 40, fontFamily: 'Inter, sans-serif' }}><a href="/simulator/signin?next=/simulator/studio-2027">Συνδέσου</a> για να δεις το Studio σου.</main>;
  return (
    <main style={{ background: PAPER, color: INK, minHeight: '100vh', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <style dangerouslySetInnerHTML={{ __html: `.s-w{max-width:1150px;margin:0 auto;padding:0 20px}.s-c{background:#fff;border:1px solid ${LINE};border-radius:16px;padding:16px}
      .s-g{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}.s-in{border:1px solid ${LINE};border-radius:10px;padding:9px 11px;font-size:14px;background:#fff}
      .s-in:focus-visible,.s-row:focus-visible{outline:3px solid ${NEON};outline-offset:2px}.s-row{all:unset;cursor:pointer;display:block;width:100%;box-sizing:border-box}` }} />
      <div className="s-w" style={{ paddingTop: 40 }}>
        <p style={{ margin: 0, color: MUT, fontSize: 13, letterSpacing: '.1em', textTransform: 'uppercase' }}>My Hyperadar Studio</p>
        <h1 style={{ fontFamily: SERIF, fontSize: 34, margin: '6px 0 18px' }}>Ο προσωπικός σου χώρος έρευνας</h1>
        {err && err !== 'login' && <p role="alert">Το Studio δεν είναι διαθέσιμο αυτή τη στιγμή.</p>}
        <section aria-label="Πακέτο και υπόλοιπα" className="s-g">
          <div className="s-c"><div style={{ fontSize: 12, color: MUT }}>Πακέτο</div><div style={{ fontFamily: SERIF, fontSize: 22 }}>{ov?.plan?.name ?? '—'}</div>
            {(ov?.entitlements ?? []).filter((e: any) => e.family === 'subscription').map((e: any) => <div key={e.plan} style={{ fontSize: 12.5, color: MUT }}>{e.cancel_at_period_end ? `Λήγει ${dt(e.period_end)}` : `Ανανέωση ${dt(e.period_end)}`}{e.status === 'past_due' ? ' · εκκρεμεί πληρωμή' : ''}</div>)}
            {(ov?.entitlements ?? []).filter((e: any) => e.family === 'prepaid').map((e: any, i: number) => <div key={i} style={{ fontSize: 12.5, color: MUT }}>{e.plan}: ισχύει έως {dt(e.ends_at)}</div>)}</div>
          {(b.credits_month ?? 0) + (b.credits_extra ?? 0) + (b.credits_legacy ?? 0) > 0 && <div className="s-c"><div style={{ fontSize: 12, color: MUT }}>Credits</div><div style={{ fontSize: 26, fontWeight: 700 }}>{(b.credits_month ?? 0) + (b.credits_extra ?? 0) + (b.credits_legacy ?? 0)}</div>
            <div style={{ fontSize: 12.5, color: MUT }}>Μηνιαία {b.credits_month ?? 0}{b.credits_month_expires ? ` (έως ${dt(b.credits_month_expires)})` : ''} · extra {b.credits_extra ?? 0}{b.credits_extra_next_expiry ? ` (έως ${dt(b.credits_extra_next_expiry)})` : ''}{b.credits_legacy ? ` · παλαιότερα ${b.credits_legacy}` : ''}</div>
            <div style={{ fontSize: 12, color: MUT, marginTop: 4 }}>Basic 1 · Plus 3 · Deep 8 · Strategic 20</div></div>}
          {(b.quick || b.basic || b.plus) ? <div className="s-c"><div style={{ fontSize: 12, color: MUT }}>Έρευνες πακέτου</div><div style={{ fontSize: 15 }}>{[b.quick ? `${b.quick} Quick` : '', b.basic ? `${b.basic} Basic` : '', b.plus ? `${b.plus} Plus` : ''].filter(Boolean).join(' · ')}</div><div style={{ fontSize: 12.5, color: MUT }}>Ισχύουν έως {dt(b.rights_expire)}</div></div> : null}
          <div className="s-c"><div style={{ fontSize: 12, color: MUT }}>Advisor & Personas</div><div style={{ fontSize: 22, fontWeight: 700 }}>{b.advisor_msgs ?? 0}</div><div style={{ fontSize: 12.5, color: MUT }}>μηνύματα/μονάδες αυτόν τον μήνα</div></div>
          {(b.comparisons || b.strategic) ? <div className="s-c"><div style={{ fontSize: 12, color: MUT }}>Hyperadar Intelligence</div><div style={{ fontSize: 14 }}>Συγκριτικές: {b.comparisons ?? 0}</div><div style={{ fontSize: 14 }}>Στρατηγικές αναλύσεις: {b.strategic ?? 0}</div></div> : null}
        </section>

        {(ov?.jobs ?? []).length > 0 && <section className="s-c" style={{ marginTop: 14 }} aria-live="polite"><b>Σε εξέλιξη</b>
          {ov.jobs.map((j: any) => <div key={j.id} style={{ marginTop: 8, fontSize: 14 }}>{STAGE[String(j.stage).split(':')[0]] ?? j.stage} · βήμα {(j.stage_no ?? 0) + 1} από {j.stage_total ?? '—'}<div style={{ height: 6, background: '#F1EEE7', borderRadius: 4, marginTop: 4 }}><div style={{ height: '100%', width: `${Math.round((((j.stage_no ?? 0) + 1) / Math.max(1, j.stage_total ?? 1)) * 100)}%`, background: INK, borderRadius: 4 }} /></div></div>)}
          <div style={{ fontSize: 12, color: MUT, marginTop: 6 }}>Η έρευνα συνεχίζει ακόμη κι αν κλείσεις τη σελίδα. Θα ειδοποιηθείς όταν ολοκληρωθεί.</div></section>}

        <section style={{ marginTop: 22 }} aria-labelledby="s-lib">
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 id="s-lib" style={{ fontFamily: SERIF, fontSize: 24, margin: 0 }}>Οι έρευνές μου</h2>
            <a href="/simulator" style={{ background: INK, color: '#fff', padding: '10px 14px', borderRadius: 10, textDecoration: 'none', fontWeight: 600 }}>Νέα έρευνα</a>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
            <input className="s-in" aria-label="Αναζήτηση" placeholder="Αναζήτηση…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="s-in" aria-label="Τύπος" value={type} onChange={(e) => setType(e.target.value)}><option value="">Όλοι οι τύποι</option>{Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select className="s-in" aria-label="Κατάσταση" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Όλες</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
          {!list && <p style={{ color: MUT }}>Φόρτωση…</p>}
          {list?.studies?.length === 0 && <div className="s-c" style={{ color: MUT }}>Δεν υπάρχουν ακόμη έρευνες. Ξεκίνα την πρώτη σου — θα αποθηκευτεί εδώ αυτόματα.</div>}
          <div className="s-g">{(list?.studies ?? []).map((s: any) => (
            <button key={s.id} className="s-row" onClick={() => call({ action: 'study', id: s.id }).then(({ j }) => setOpen(j.study ?? null))} aria-label={`Άνοιγμα: ${s.title}`}>
              <div className="s-c" style={{ height: '100%' }}>
                <div style={{ fontSize: 12, color: MUT }}>{TYPE[s.research_type] ?? '—'} · {STATUS[s.status] ?? s.status}</div>
                <div style={{ fontWeight: 600, margin: '4px 0' }}>{s.title}</div>
                <div style={{ fontSize: 12.5, color: MUT }}>{dt(s.created_at)}{s.n ? ` · ${s.n.toLocaleString('el-GR')} προφίλ` : ''}</div>
                <div style={{ fontSize: 12, color: MUT, marginTop: 4 }}>{s.retention_until ? `Διατηρείται έως ${dt(s.retention_until)}` : 'Διατηρείται όσο είναι ενεργή η συνδρομή + 12 μήνες'}</div>
              </div>
            </button>))}</div>
        </section>

        {open && <section className="s-c" style={{ margin: '18px 0 60px' }} aria-labelledby="s-open">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><h2 id="s-open" style={{ fontFamily: SERIF, fontSize: 22, margin: 0 }}>{open.title}</h2><button className="s-in" onClick={() => setOpen(null)}>Κλείσιμο</button></div>
          <p style={{ color: MUT }}>{open.brief}</p>
          {(open.results?.results ?? []).slice(0, 50).map((r: any, i: number) => { const top = (r.distribution ?? []).slice().sort((a: any, b: any) => b.pct - a.pct)[0]; return <div key={i} style={{ borderTop: `1px solid ${LINE}`, padding: '8px 0', fontSize: 14 }}><b>Q{i + 1}.</b> {r.text}{top ? <span style={{ color: MUT }}> — {top.label}: {String(top.pct).replace('.', ',')}%</span> : null}</div>; })}
          <p style={{ fontSize: 12, color: MUT }}>Η επαναπροβολή δεν χρεώνει και δεν καλεί ξανά μοντέλα AI.</p>
        </section>}
      </div>
    </main>
  );
}
