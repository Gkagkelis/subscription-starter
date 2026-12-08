'use client';
// HYPERADAR 2027 — Δωρεάν διαδραστικό demo. Καμία κλήση AI: αποθηκευμένες ενδεικτικές έρευνες + αποθηκευμένα αποσπάσματα Intelligence.
import { useEffect, useState } from 'react';
import { DEMO_STUDIES, DEMO_STEPS, DEMO_INSIGHTS, DEMO_STRATEGIC, DEMO_ADVISOR } from '@/lib/hyperadar/demoContent';

const NEON = '#D9F21C', INK = '#1F1E1B', MUT = '#6B675F', LINE = '#E8E3D9', PAPER = '#FBFAF7', SERIF = 'Literata, Georgia, serif';
type R = { id: string; text: string; type: string; kind: string | null; distribution: { label: string; pct: number }[] | null; by_age: Record<string, { label: string; pct: number }[]> | null };

export default function Demo2027() {
  const [sid, setSid] = useState(DEMO_STUDIES[0].id);
  const [d, setD] = useState<any>(null);
  const [q, setQ] = useState(0);
  const [tab, setTab] = useState<'results' | 'insights' | 'advisor' | 'strategic'>('results');
  useEffect(() => { setD(null); setQ(0); fetch(`/api/hyperadar/demo?id=${sid}`).then((r) => r.json()).then(setD).catch(() => setD({ error: true })); }, [sid]);
  const rs: R[] = (d?.results ?? []).filter((r: R) => r.distribution?.length);
  const cur = rs[q];
  const ages = cur?.by_age ? Object.keys(cur.by_age) : [];
  return (
    <main style={{ background: PAPER, color: INK, minHeight: '100vh', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <style dangerouslySetInnerHTML={{ __html: `.d-w{max-width:1100px;margin:0 auto;padding:0 20px}.d-c{background:#fff;border:1px solid ${LINE};border-radius:16px;padding:18px}
      .d-t{border:1px solid ${LINE};background:#fff;border-radius:999px;padding:8px 14px;cursor:pointer;color:${INK}}.d-t[aria-pressed="true"]{background:${INK};color:#fff}
      .d-g{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}.d-c ul{list-style:disc;padding-left:20px}
      .d-t:focus-visible,select:focus-visible{outline:3px solid ${NEON};outline-offset:2px}` }} />
      <div className="d-w" style={{ paddingTop: 44 }}>
        <div role="note" style={{ background: `${NEON}66`, borderRadius: 12, padding: '10px 14px', fontSize: 14, marginBottom: 18 }}>
          <b>Επίδειξη.</b> Βλέπεις αποθηκευμένες ενδεικτικές έρευνες του Hyperadar — όχι νέα έρευνα για εσένα. Η επίδειξη δεν χρεώνει και δεν καλεί μοντέλα AI.
        </div>
        <h1 style={{ fontFamily: SERIF, fontSize: 38, margin: '0 0 8px' }}>Δες πώς δουλεύει το Hyperadar</h1>
        <p style={{ color: MUT, fontSize: 17, marginTop: 0 }}>Research. Understand. Decide.</p>
        <ol className="d-g" style={{ listStyle: 'none', padding: 0 }}>{DEMO_STEPS.map((s, i) => <li key={s.t} className="d-c"><div style={{ fontSize: 12, color: MUT }}>Βήμα {i + 1}</div><b>{s.t}</b><div style={{ color: MUT, fontSize: 14, marginTop: 6 }}>{s.d}</div></li>)}</ol>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '26px 0 12px' }}>
          <label htmlFor="d-s" style={{ fontWeight: 600 }}>Ενδεικτική έρευνα:</label>
          <select id="d-s" value={sid} onChange={(e) => setSid(Number(e.target.value))} style={{ padding: '8px 10px', borderRadius: 10, border: `1px solid ${LINE}`, maxWidth: '100%', minWidth: 0 }}>
            {DEMO_STUDIES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
        {d?.brief && <div className="d-c" style={{ marginBottom: 14 }}><div style={{ fontSize: 12, color: MUT }}>Το αρχικό αίτημα</div><div>{d.brief}</div></div>}

        <div role="tablist" aria-label="Ενότητες" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          {([['results', 'Αποτελέσματα'], ['insights', 'Insights'], ['advisor', 'Advisor'], ['strategic', 'Strategic Intelligence']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} aria-pressed={tab === k} className="d-t" onClick={() => setTab(k)}>{l}</button>)}
        </div>

        {tab === 'results' && (
          <section className="d-c" aria-live="polite">
            {!d && <p>Φόρτωση…</p>}
            {d?.error && <p>Η επίδειξη δεν είναι διαθέσιμη αυτή τη στιγμή.</p>}
            {cur && <>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ fontSize: 13, color: MUT }}>Ερώτηση {q + 1} από {rs.length}{cur.kind ? ` · ${cur.kind === 'measured' ? 'μετρημένο από ιστορικά δεδομένα' : 'εκτίμηση (προσομοίωση)'}` : ''}</div>
                <div style={{ display: 'flex', gap: 6 }}><button className="d-t" onClick={() => setQ(Math.max(0, q - 1))} aria-label="Προηγούμενη ερώτηση">←</button><button className="d-t" onClick={() => setQ(Math.min(rs.length - 1, q + 1))} aria-label="Επόμενη ερώτηση">→</button></div>
              </div>
              <h2 style={{ fontFamily: SERIF, fontSize: 21, margin: '10px 0 14px' }}>{cur.text}</h2>
              <div role="img" aria-label="Κατανομή απαντήσεων">
                {cur.distribution!.map((o) => (
                  <div key={o.label} style={{ margin: '7px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}><span>{o.label}</span><b>{String(o.pct).replace('.', ',')}%</b></div>
                    <div style={{ height: 10, background: '#F1EEE7', borderRadius: 6 }}><div style={{ width: `${Math.min(100, o.pct)}%`, height: '100%', background: INK, borderRadius: 6 }} /></div>
                  </div>
                ))}
              </div>
              {ages.length > 0 && (
                <div style={{ overflowX: 'auto', marginTop: 16 }}>
                  <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%' }}>
                    <caption style={{ textAlign: 'left', fontWeight: 600, marginBottom: 6 }}>Ανά ηλικιακή ομάδα (%)</caption>
                    <thead><tr><th scope="col" style={{ textAlign: 'left', padding: 6 }}>Απάντηση</th>{ages.map((a) => <th key={a} scope="col" style={{ padding: 6 }}>{a}</th>)}</tr></thead>
                    <tbody>{cur.distribution!.map((o, i) => <tr key={o.label}><th scope="row" style={{ textAlign: 'left', padding: 6, fontWeight: 400, borderTop: `1px solid ${LINE}` }}>{o.label}</th>{ages.map((a) => <td key={a} style={{ padding: 6, textAlign: 'center', borderTop: `1px solid ${LINE}` }}>{cur.by_age![a]?.[i]?.pct != null ? String(cur.by_age![a][i].pct).replace('.', ',') : '—'}</td>)}</tr>)}</tbody>
                  </table>
                </div>
              )}
            </>}
          </section>
        )}
        {tab === 'insights' && (
          <section className="d-c">
            <div style={{ fontSize: 13, color: MUT }}>Hyperadar Insights · ενδεικτική έρευνα «σαμπουάν» · επίπεδο τεκμηρίωσης: {DEMO_INSIGHTS.level}</div>
            <h2 style={{ fontFamily: SERIF, fontSize: 20 }}>Απάντηση στον στόχο</h2><p>{DEMO_INSIGHTS.answer[0]}</p>
            <h3>Βασικά ευρήματα</h3><ul>{DEMO_INSIGHTS.findings.map((x) => <li key={x}>{x}</li>)}</ul>
            <h3>Ερμηνεία</h3><p>{DEMO_INSIGHTS.interpretation[0]}</p>
            <h3>Προτεινόμενες ενέργειες</h3><ul>{DEMO_INSIGHTS.actions.map((x) => <li key={x}>{x}</li>)}</ul>
            <p style={{ color: MUT, fontSize: 13 }}>{DEMO_INSIGHTS.limitations[0]}</p>
          </section>
        )}
        {tab === 'advisor' && (
          <section className="d-c">
            <div style={{ fontSize: 13, color: MUT, marginBottom: 10 }}>Αποσπάσματα συνομιλίας με τον Hyperadar Advisor πάνω στα δεδομένα της ενδεικτικής έρευνας</div>
            {DEMO_ADVISOR.map((m) => <div key={m.q} style={{ marginBottom: 14 }}><div style={{ background: '#F1EEE7', borderRadius: 12, padding: '10px 12px', marginBottom: 6 }}><b>Ερώτηση:</b> {m.q}</div><div style={{ border: `1px solid ${LINE}`, borderRadius: 12, padding: '10px 12px' }}><b>Advisor:</b> {m.a}</div></div>)}
          </section>
        )}
        {tab === 'strategic' && (
          <section className="d-c">
            <div style={{ fontSize: 13, color: MUT }}>Strategic Intelligence · σύνθεση δύο ενδεικτικών ερευνών (σαμπουάν + ηλιακό πάνελ)</div>
            <h2 style={{ fontFamily: SERIF, fontSize: 20 }}>Σύνοψη για τη διοίκηση</h2><ul>{DEMO_STRATEGIC.executive.map((x) => <li key={x}>{x}</li>)}</ul>
            <h3>Συστάσεις</h3><ul>{DEMO_STRATEGIC.recommendations.map((x) => <li key={x}>{x}</li>)}</ul>
            <h3>Κίνδυνοι</h3><ul>{DEMO_STRATEGIC.risks.map((x) => <li key={x}>{x}</li>)}</ul>
          </section>
        )}
        <div style={{ margin: '26px 0 60px', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <a href="/simulator/pricing-2027" style={{ background: INK, color: '#fff', borderRadius: 12, padding: '12px 18px', textDecoration: 'none', fontWeight: 600 }}>Δες τα πακέτα</a>
        </div>
      </div>
    </main>
  );
}
