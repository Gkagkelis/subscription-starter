'use client';
// HYPERADAR 2027 — Δωρεάν διαδραστικό demo: μια ολόκληρη έρευνα σε 7 βήματα, από το αίτημα μέχρι την απόφαση.
// ΚΑΜΙΑ κλήση AI, καμία χρέωση, καμία ανάγνωση βάσης: αποθηκευμένο στιγμιότυπο (demoData) + αυτούσια κείμενα Intelligence (demoContent).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { DEMO_DATA, type DemoQ, type DemoStudy } from '@/lib/hyperadar/demoData';
import { DEMO_INSIGHTS, DEMO_STRATEGIC, DEMO_ADVISOR } from '@/lib/hyperadar/demoContent';
import { Shell, Tag, Bars, heat, Notice, T, SERIF, pct, num } from '@/components/hyperadar/ds2027';

const STEPS = ['Περιγράφεις τι θέλεις να μάθεις', 'Δημιουργείται το ερωτηματολόγιο', 'Επιλέγεις το κοινό σου', 'Πραγματοποιείται η προσομοίωση', 'Εξερευνάς τα αποτελέσματα', 'Καταλαβαίνεις τι σημαίνουν', 'Ανακαλύπτεις τι μπορείς να κάνεις'];
const SHORT = ['Αίτημα', 'Ερωτηματολόγιο', 'Κοινό', 'Προσομοίωση', 'Αποτελέσματα', 'Insights', 'Advisor & Strategic'];
const TYPE: Record<string, string> = { single: 'Μία επιλογή', likert: 'Κλίμακα', multi: 'Πολλές επιλογές', grid: 'Πίνακας κλίμακας', open: 'Ανοιχτή', numeric: 'Αριθμητική' };
const STUDIES = [52, 14];
const fmt = (v: number, u?: string) => `${v.toLocaleString('el-GR', { maximumFractionDigits: 2 })}${u ? (u === '€' ? '€' : ` ${u}`) : ''}`;

export default function Demo2027() {
  const [sid, setSid] = useState(52);
  const [step, setStep] = useState(0);
  const [qi, setQi] = useState(0);
  const s: DemoStudy = DEMO_DATA[sid];
  useEffect(() => { if (typeof window !== 'undefined' && window.location.hash === '#intelligence') setStep(5); }, []);
  useEffect(() => { setQi(0); }, [sid]);
  const go = (n: number) => { setStep(n); if (typeof window !== 'undefined') document.getElementById('d-player')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const openQ = (n: number) => { setQi(n); go(4); };
  const measured = s.q.filter((q) => q.k === 'measured').length;

  return (
    <Shell active="demo">
      <style dangerouslySetInnerHTML={{ __html: DCSS }} />
      <section className="hx-wrap" style={{ paddingTop: 24 }}>
        <div role="note" className="d-note"><Tag tone="ink">Επίδειξη</Tag><span>Βλέπεις <b>αποθηκευμένες ενδεικτικές έρευνες</b> προσομοίωσης — όχι νέα έρευνα για εσένα. Η επίδειξη δεν χρεώνει και δεν καλεί μοντέλα AI.</span></div>
      </section>
      <section className="hx-wrap" style={{ textAlign: 'center', padding: '44px 20px 36px' }}>
        <h1 className="hx-h1" style={{ maxWidth: 860, margin: '0 auto' }}>Δες μια έρευνα από την πρώτη ερώτηση μέχρι την απόφαση</h1>
        <p className="hx-lead" style={{ margin: '18px auto 0' }}>Επτά βήματα, με πραγματικά αποθηκευμένα αποτελέσματα του Hyperadar. Διάλεξε έρευνα και προχώρα με τον δικό σου ρυθμό.</p>
      </section>

      {/* Επιλογή έρευνας */}
      <section className="hx-wrap" aria-label="Ενδεικτική έρευνα">
        <div className="d-studies" role="radiogroup" aria-label="Ενδεικτική έρευνα">
          {STUDIES.map((id) => { const x = DEMO_DATA[id]; const sel = sid === id; return (
            <button key={id} role="radio" aria-checked={sel} className={`d-study${sel ? ' sel' : ''}`} onClick={() => { setSid(id); setStep(0); }}>
              <span className="hx-serif" style={{ fontSize: 20, fontWeight: 600 }}>{x.title}</span>
              <span className="hx-small">{x.q.length} ερωτήσεις · {num(x.sample.n)} συνθετικά προφίλ · {x.sample.sex === 'Γυναίκες' ? 'γυναίκες' : 'όλα τα φύλα'}, {x.sample.region.toLowerCase()}</span>
            </button>
          ); })}
        </div>
      </section>

      {/* Ο οδηγός 7 βημάτων */}
      <section id="d-player" className="hx-wrap" style={{ paddingTop: 28, scrollMarginTop: 12 }} aria-label="Τα βήματα της έρευνας">
        <ol className="d-steps">
          {STEPS.map((t, i) => (
            <li key={t}><button type="button" aria-current={step === i ? 'step' : undefined} className={`d-stepbtn${step === i ? ' on' : ''}${i < step ? ' done' : ''}`} onClick={() => go(i)}>
              <span className="d-dot" aria-hidden>{i < step ? '✓' : i + 1}</span><span>{SHORT[i]}</span>
            </button></li>
          ))}
        </ol>
        <div className="hx-card d-stage">
          <p className="hx-label" style={{ marginBottom: 6 }}>Βήμα {step + 1} από 7</p>
          <h2 className="hx-h2" style={{ marginBottom: 20 }}>{STEPS[step]}</h2>
          {step === 0 && <StepBrief s={s} />}
          {step === 1 && <StepQuestionnaire s={s} onOpen={openQ} />}
          {step === 2 && <StepAudience s={s} />}
          {step === 3 && <StepSimulation s={s} measured={measured} />}
          {step === 4 && <StepResults s={s} qi={qi} setQi={setQi} />}
          {step === 5 && <StepInsights s={s} onOpen={openQ} switchTo={() => { setSid(52); }} />}
          {step === 6 && <StepAct s={s} onOpen={openQ} />}
          <div className="d-nav">
            <button type="button" className="hx-btn hx-btn-quiet" onClick={() => go(Math.max(0, step - 1))} disabled={step === 0}>Προηγούμενο</button>
            {step < 6
              ? <button type="button" className="hx-btn hx-btn-ink" onClick={() => go(step + 1)}>Επόμενο: {SHORT[step + 1]}</button>
              : <a href="/simulator/signin?mode=up&next=/simulator" className="hx-btn hx-btn-neon">Ξεκίνα τη δική σου έρευνα</a>}
          </div>
        </div>
      </section>

      {/* Κλείσιμο */}
      <section className="hx-wrap" style={{ paddingTop: 64 }}>
        <div className="hx-dark" style={{ padding: 'clamp(28px,5vw,52px)', textAlign: 'center' }}>
          <h2 className="hx-h2" style={{ color: '#fff', maxWidth: 720, margin: '0 auto' }}>Τι θα μπορούσε να σου αποκαλύψει το Hyperadar για τη δική σου ιδέα ή επιχείρηση;</h2>
          <p style={{ color: '#CFCBC0', margin: '14px auto 0', maxWidth: 560 }}>Γράψε με δικά σου λόγια τι θέλεις να μάθεις. Η εγγραφή είναι δωρεάν.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 24 }}>
            <a href="/simulator/signin?mode=up&next=/simulator" className="hx-btn hx-btn-neon">Ξεκίνα τη δική σου έρευνα</a>
            <a href="/simulator/pricing-2027" className="hx-btn" style={{ border: '1px solid #4A4845', color: '#fff' }}>Δες τα πακέτα</a>
          </div>
        </div>
      </section>
    </Shell>
  );
}

function Box({ title, children, tone }: { title?: string; children: ReactNode; tone?: 'panel' | 'white' }) {
  return <div style={{ alignSelf: 'start', background: tone === 'white' ? '#fff' : T.panel, border: tone === 'white' ? `1px solid ${T.line}` : undefined, borderRadius: 16, padding: '18px 20px' }}>{title && <p className="hx-label" style={{ marginBottom: 8 }}>{title}</p>}{children}</div>;
}

function StepBrief({ s }: { s: DemoStudy }) {
  return (
    <div className="d-two">
      <div>
        <p className="hx-label" style={{ marginBottom: 8 }}>Το αίτημα, όπως γράφτηκε</p>
        <div className="d-brief"><span className="hx-serif" style={{ fontSize: 'clamp(19px,2.2vw,24px)', lineHeight: 1.45 }}>{s.brief}</span></div>
      </div>
      <Box title="Τι κάνεις σε αυτό το βήμα">
        <ul className="d-list"><li>Γράφεις σε απλά ελληνικά την ιδέα, το προϊόν ή την απόφαση.</li><li>Λες ποιο κοινό σε ενδιαφέρει, αν έχεις κάτι στο μυαλό σου.</li><li>Αν έχεις ήδη ερωτηματολόγιο, το επικολλάς και το Hyperadar το εισάγει αυτούσιο.</li></ul>
      </Box>
    </div>
  );
}

function StepQuestionnaire({ s, onOpen }: { s: DemoStudy; onOpen: (n: number) => void }) {
  const groups = useMemo(() => {
    const g: { sec: string; items: { q: DemoQ; n: number }[] }[] = [];
    s.q.forEach((q, n) => { const sec = q.sec ?? 'Ερωτηματολόγιο'; const last = g[g.length - 1]; if (last && last.sec === sec) last.items.push({ q, n }); else g.push({ sec, items: [{ q, n }] }); });
    return g;
  }, [s]);
  const types = useMemo(() => { const c: Record<string, number> = {}; s.q.forEach((q) => { c[q.ty] = (c[q.ty] ?? 0) + 1; }); return c; }, [s]);
  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
        <Tag tone="ink">{s.q.length} ερωτήσεις</Tag>{groups.length > 1 && <Tag>{groups.length} ενότητες</Tag>}
        {Object.keys(types).map((t) => <Tag key={t}>{TYPE[t]}: {types[t]}</Tag>)}
      </div>
      <div style={{ display: 'grid', gap: 10 }}>
        {groups.map((g, gi) => (
          <details key={g.sec + gi} className="hx-card" style={{ padding: '14px 18px' }} open={gi === 0}>
            <summary className="hx-sum"><span style={{ fontWeight: 700 }}>{g.sec} <span className="hx-small">· {g.items.length}</span></span></summary>
            <ol className="d-qlist" start={g.items[0].n + 1}>
              {g.items.map(({ q, n }) => (
                <li key={q.id}><button type="button" onClick={() => onOpen(n)}><span className="d-qn">Q{n + 1}</span><span style={{ flex: 1 }}>{q.t}</span><span className="hx-small d-qt">{TYPE[q.ty]}</span></button></li>
              ))}
            </ol>
          </details>
        ))}
      </div>
      <p className="hx-small" style={{ marginTop: 14 }}>Πάτησε μια ερώτηση για να δεις κατευθείαν το αποτέλεσμά της. Στη δική σου έρευνα μπορείς να αλλάξεις διατυπώσεις, να αφαιρέσεις ή να προσθέσεις ερωτήσεις πριν τρέξει — και βλέπεις από πριν τι θα καταναλωθεί.</p>
    </div>
  );
}

function StepAudience({ s }: { s: DemoStudy }) {
  return (
    <div className="d-two">
      <div className="d-aud">
        <div><p className="hx-label">Μέγεθος δείγματος</p><p className="hx-serif d-big">{num(s.sample.n)}</p><p className="hx-small">συνθετικά προφίλ</p></div>
        <div><p className="hx-label">Φύλο</p><p className="d-val">{s.sample.sex}</p></div>
        <div><p className="hx-label">Περιοχή</p><p className="d-val">{s.sample.region}</p>{s.sample.region_note && <p className="hx-small">{s.sample.region_note}</p>}</div>
        <div><p className="hx-label">Ποιοι απαντούν</p><p className="d-val">{s.sample.qualifier ? `Όσοι ${s.sample.qualifier}` : 'Γενικός πληθυσμός'}</p></div>
        <div style={{ gridColumn: '1 / -1' }}><p className="hx-label" style={{ marginBottom: 6 }}>Ηλικιακές ομάδες στην ανάλυση</p><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{s.ages.map((a) => <Tag key={a}>{a}</Tag>)}</div></div>
      </div>
      <Box title="Από πού έρχονται τα προφίλ">
        <p style={{ fontSize: 15 }}>Κάθε συνθετικό προφίλ «δανείζεται» τα δημογραφικά ενός πραγματικού ανθρώπου από ιστορικές έρευνες 74.503 Ελλήνων. Η σύνθεση του δείγματος είναι πραγματική· οι απαντήσεις στις νέες ερωτήσεις είναι προσομοιώσεις.</p>
      </Box>
    </div>
  );
}

function StepSimulation({ s, measured }: { s: DemoStudy; measured: number }) {
  const est = s.q.length - measured;
  const stages = [
    ['Σύνθεση του δείγματος', `${num(s.sample.n)} προφίλ με τα φίλτρα κοινού που επέλεξες.`],
    ['Εκτίμηση απαντήσεων', 'Πραγματικές μετρήσεις όπου υπάρχουν (πάνελ, επίσημα στατιστικά, δημοσιευμένες έρευνες)· αλλιώς εκτίμηση μοντέλου με σαφή σήμανση.'],
    ['Έλεγχος ποιότητας', 'Αθροίσματα, συνέπεια ανάμεσα στις απαντήσεις και τεκμηρίωση ελέγχονται με κώδικα πριν δεις οτιδήποτε.'],
    ['Αποθήκευση στο Studio', 'Η έρευνα μένει στο My Hyperadar Studio — την ξανανοίγεις χωρίς νέα χρέωση.']
  ];
  return (
    <div className="d-two">
      <ol className="d-timeline">{stages.map(([t, d], i) => <li key={t}><span className="d-dot sm" aria-hidden>{i + 1}</span><div><p style={{ fontWeight: 700 }}>{t}</p><p className="hx-small" style={{ fontSize: 14, marginTop: 2 }}>{d}</p></div></li>)}</ol>
      <Box title="Η τεκμηρίωση αυτής της έρευνας">
        <div style={{ display: 'grid', gap: 12 }}>
          <div className="d-ev"><span className="hx-serif d-big" style={{ fontSize: 34 }}>{measured}</span><span><b>Μετρημένο στο πάνελ</b><br /><span className="hx-small">απάντηση από πραγματικούς ερωτώμενους</span></span></div>
          <div className="d-ev"><span className="hx-serif d-big" style={{ fontSize: 34 }}>{est}</span><span><b>Εκτίμηση μοντέλου</b><br /><span className="hx-small">προσομοίωση με πλαίσιο από ιστορικά δεδομένα</span></span></div>
        </div>
        <p className="hx-small" style={{ marginTop: 12 }}>Κάθε αποτέλεσμα δείχνει από πού προέρχεται. Δεν «φουσκώνουμε» την τεκμηρίωση: ό,τι είναι εκτίμηση σημειώνεται ως εκτίμηση.</p>
      </Box>
    </div>
  );
}

function AgeHeat({ q, ages }: { q: DemoQ; ages: string[] }) {
  if (!q.a || !q.d) return null;
  const vals = ages.flatMap((a) => q.a![a] ?? []);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  return (
    <div className="hx-scroll" style={{ marginTop: 8 }}>
      <table className="d-heat">
        <caption className="hx-sr">Ποσοστά ανά ηλικιακή ομάδα</caption>
        <thead><tr><th scope="col">Απάντηση</th>{ages.map((a) => <th key={a} scope="col">{a}</th>)}</tr></thead>
        <tbody>{q.d.map(([l], i) => <tr key={l}><th scope="row">{l}</th>{ages.map((a) => { const v = q.a![a]?.[i]; if (v == null) return <td key={a}>—</td>; const c = heat(v, lo, hi); return <td key={a} style={{ background: c.bg, color: c.fg }}>{pct(v)}</td>; })}</tr>)}</tbody>
      </table>
    </div>
  );
}

function GridView({ q }: { q: DemoQ }) {
  const rows = [...(q.g ?? [])].sort((a, b) => b.t2b - a.t2b);
  const shades = ['#B9B3A6', '#D8D2C5', '#ECE7DC', '#9FB45A', T.olive];
  return (
    <div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>{(q.gl ?? []).map((l, i) => <span key={l} className="hx-small" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: shades[i] }} />{l}</span>)}</div>
      <div style={{ display: 'grid', gap: 12 }}>
        {rows.map((r) => (
          <div key={r.r} className="d-grow">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14 }}><span>{r.r}</span><span style={{ whiteSpace: 'nowrap' }}><b className="hx-serif">{pct(r.t2b)}</b> <span className="hx-small">δύο υψηλότερες · μ.ό. {r.m.toLocaleString('el-GR')}</span></span></div>
            <div className="d-stack" role="img" aria-label={`${r.r}: ${(q.gl ?? []).map((l, i) => `${l} ${pct(r.d[i])}`).join(', ')}`}>{r.d.map((v, i) => <span key={i} style={{ width: `${v}%`, background: shades[i] }} />)}</div>
          </div>
        ))}
      </div>
      <p className="hx-small" style={{ marginTop: 10 }}>Ταξινόμηση από το υψηλότερο ποσοστό στις δύο θετικότερες απαντήσεις.</p>
    </div>
  );
}

function OpenView({ q }: { q: DemoQ }) {
  return (
    <div className="d-two">
      <Bars rows={(q.th ?? []).map((t) => [t[0], t[1]] as [string, number])} />
      <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
        <p className="hx-label">Ενδεικτικές απαντήσεις συνθετικών προφίλ</p>
        {(q.th ?? []).slice(0, 3).map((t) => <blockquote key={t[0]} className="d-quote"><span className="hx-serif">«{t[2]}»</span><span className="hx-small" style={{ display: 'block', marginTop: 6 }}>Θέμα: {t[0]}</span></blockquote>)}
      </div>
    </div>
  );
}

function NumericView({ q }: { q: DemoQ }) {
  const n = q.n!;
  return (
    <div className="d-two">
      <div>
        <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div><p className="hx-label">Διάμεση τιμή</p><p className="hx-serif d-big">{fmt(n.median, n.unit)}</p></div>
          <div><p className="hx-label">Μεσαίο 50%</p><p className="hx-serif" style={{ fontSize: 22, fontWeight: 700 }}>{fmt(n.p25, n.unit)} – {fmt(n.p75, n.unit)}</p></div>
        </div>
        <p className="hx-small" style={{ marginTop: 10 }}>Οι μισές απαντήσεις βρίσκονται ανάμεσα στις δύο τιμές του μεσαίου 50%.</p>
      </div>
      {q.d && <Bars rows={q.d} compact />}
    </div>
  );
}

function StepResults({ s, qi, setQi }: { s: DemoStudy; qi: number; setQi: (n: number) => void }) {
  const q = s.q[Math.min(qi, s.q.length - 1)];
  const [byAge, setByAge] = useState(false);
  useEffect(() => { setByAge(false); }, [qi, s.id]);
  return (
    <div className="d-res">
      <nav aria-label="Ερωτήσεις" className="d-qnav">
        <label className="hx-label" htmlFor="d-qsel">Ερώτηση</label>
        <select id="d-qsel" className="hx-input d-qsel" value={qi} onChange={(e) => setQi(Number(e.target.value))}>{s.q.map((x, i) => <option key={x.id} value={i}>Q{i + 1}. {x.t.length > 70 ? `${x.t.slice(0, 70)}…` : x.t}</option>)}</select>
        <ol className="d-qside">{s.q.map((x, i) => <li key={x.id}><button type="button" aria-current={i === qi ? 'true' : undefined} onClick={() => setQi(i)}><span className="d-qn">Q{i + 1}</span><span className="d-qtxt">{x.t}</span></button></li>)}</ol>
      </nav>
      <article aria-live="polite" style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <Tag tone="ink">Q{qi + 1}</Tag><Tag>{TYPE[q.ty]}</Tag>
          {q.k === 'measured' ? <Tag tone="olive">Μετρημένο στο πάνελ</Tag> : <Tag tone="clay">Εκτίμηση μοντέλου</Tag>}
          {q.sec && <span className="hx-small">· {q.sec}</span>}
        </div>
        <h3 className="hx-serif" style={{ fontSize: 'clamp(19px,2vw,23px)', fontWeight: 600, lineHeight: 1.35, margin: '12px 0 6px' }}>{q.t}</h3>
        <p className="hx-small" style={{ marginBottom: 18 }}>Βάση: {q.base ?? `όλα τα ${num(s.sample.n)} συνθετικά προφίλ`}{q.ty === 'multi' ? ' · πολλές απαντήσεις ανά άτομο, τα ποσοστά δεν αθροίζουν 100' : ''}</p>
        {q.ty === 'grid' ? <GridView q={q} /> : q.ty === 'open' ? <OpenView q={q} /> : q.ty === 'numeric' ? <NumericView q={q} /> : (
          <>
            {q.a && <div className="hx-seg" role="group" aria-label="Προβολή" style={{ marginBottom: 16 }}><button type="button" aria-pressed={!byAge} onClick={() => setByAge(false)}>Σύνολο</button><button type="button" aria-pressed={byAge} onClick={() => setByAge(true)}>Ανά ηλικία</button></div>}
            {byAge && q.a ? <AgeHeat q={q} ages={s.ages} /> : <Bars rows={q.ty === 'multi' ? [...q.d!].sort((a, b) => b[1] - a[1]) : q.d!} />}
          </>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 22, flexWrap: 'wrap' }}>
          <button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" disabled={qi === 0} onClick={() => setQi(qi - 1)}>Προηγούμενη ερώτηση</button>
          <button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" disabled={qi >= s.q.length - 1} onClick={() => setQi(qi + 1)}>Επόμενη ερώτηση</button>
        </div>
      </article>
    </div>
  );
}

// Οι αναφορές «Qx» στα κείμενα Intelligence γίνονται σύνδεσμοι προς την αντίστοιχη ερώτηση
function Cite({ text, onOpen }: { text: string; onOpen: (n: number) => void }) {
  const parts = text.split(new RegExp('(Q\\d+)', 'g'));
  return <>{parts.map((p, i) => (new RegExp('^Q\\d+$').test(p) ? <button key={i} type="button" className="d-cite" onClick={() => onOpen(Number(p.slice(1)) - 1)} aria-label={`Δες την ερώτηση ${p}`}>{p}</button> : <span key={i}>{p}</span>))}</>;
}

function Layer({ kind, children }: { kind: 'result' | 'meaning' | 'action' | 'limit' | 'risk'; children: ReactNode }) {
  const m = { result: ['Αποτέλεσμα προσομοίωσης', 'stone'], meaning: ['Ερμηνεία', 'olive'], action: ['Προτεινόμενη ενέργεια', 'neon'], limit: ['Περιορισμός', 'clay'], risk: ['Κίνδυνος', 'plum'] } as const;
  return <div className={`d-layer ${kind}`}><Tag tone={m[kind][1] as any}>{m[kind][0]}</Tag><div style={{ marginTop: 8 }}>{children}</div></div>;
}

function StepInsights({ s, onOpen, switchTo }: { s: DemoStudy; onOpen: (n: number) => void; switchTo: () => void }) {
  if (s.id !== DEMO_INSIGHTS.study) return (
    <Notice title="Για αυτή την ενδεικτική έρευνα δεν έχουν αποθηκευτεί Insights" action={<button type="button" className="hx-btn hx-btn-ink hx-btn-sm" onClick={switchTo}>Δες τα Insights της έρευνας για το σαμπουάν</button>}>
      Στο demo δεν δημιουργούμε νέες αναλύσεις — δείχνουμε μόνο ό,τι έχει ήδη παραχθεί και ελεγχθεί.
    </Notice>
  );
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><Tag tone="ink">Hyperadar Insights</Tag><span className="hx-small">Επίπεδο τεκμηρίωσης: <b style={{ color: T.ink }}>{DEMO_INSIGHTS.level}</b> · κάθε συμπέρασμα παραπέμπει στην ερώτηση από την οποία προκύπτει</span></div>
      <div className="d-exec"><p className="hx-label" style={{ marginBottom: 8 }}>Απάντηση στον ερευνητικό στόχο</p><p className="hx-serif" style={{ fontSize: 'clamp(18px,2vw,22px)', lineHeight: 1.5 }}><Cite text={DEMO_INSIGHTS.answer[0]} onOpen={onOpen} /></p></div>
      <div className="d-two">
        <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
          <p className="hx-h3" style={{ fontSize: 18 }}>Βασικά ευρήματα</p>
          {DEMO_INSIGHTS.findings.map((f) => <Layer key={f} kind="result"><p style={{ fontSize: 15 }}><Cite text={f} onOpen={onOpen} /></p></Layer>)}
        </div>
        <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
          <p className="hx-h3" style={{ fontSize: 18 }}>Τι σημαίνουν και τι να κάνεις</p>
          {DEMO_INSIGHTS.interpretation.map((f) => <Layer key={f} kind="meaning"><p style={{ fontSize: 15 }}>{f}</p></Layer>)}
          {DEMO_INSIGHTS.actions.map((f) => <Layer key={f} kind="action"><p style={{ fontSize: 15 }}><Cite text={f} onOpen={onOpen} /></p></Layer>)}
          {DEMO_INSIGHTS.limitations.map((f) => <Layer key={f} kind="limit"><p style={{ fontSize: 14 }}>{f}</p></Layer>)}
        </div>
      </div>
      <p className="hx-small">Τα κείμενα είναι αυτούσια, όπως τα παρήγαγε το Hyperadar για αυτή την έρευνα και πέρασαν τον έλεγχο αριθμών και παραπομπών.</p>
    </div>
  );
}

function StepAct({ s, onOpen }: { s: DemoStudy; onOpen: (n: number) => void }) {
  const [part, setPart] = useState<'advisor' | 'strategic'>('advisor');
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div className="hx-seg" role="group" aria-label="Επίπεδο Intelligence">
        <button type="button" aria-pressed={part === 'advisor'} onClick={() => setPart('advisor')}>Advisor: τι θα μπορούσα να κάνω;</button>
        <button type="button" aria-pressed={part === 'strategic'} onClick={() => setPart('strategic')}>Strategic Intelligence</button>
      </div>
      {part === 'advisor' ? (
        <div className="d-two">
          <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
            <p className="hx-small" style={{ fontSize: 14 }}>Συνομιλία με τον Hyperadar Advisor πάνω στα δεδομένα της έρευνας για το σαμπουάν. Αυτούσια αποσπάσματα.</p>
            {DEMO_ADVISOR.map((m) => (
              <div key={m.q} style={{ display: 'grid', gap: 8 }}>
                <div className="d-msg me"><span className="hx-small" style={{ display: 'block', marginBottom: 4 }}>Ερώτηση</span>{m.q}</div>
                <div className="d-msg ai"><span className="hx-small" style={{ display: 'block', marginBottom: 4 }}>Hyperadar Advisor</span>{m.a}</div>
              </div>
            ))}
          </div>
          <Box title="Γιατί έχει σημασία">
            <p style={{ fontSize: 15 }}>Ο Advisor απαντά μόνο από τα δεδομένα της έρευνας. Όταν του ζητήθηκε να γράψει ότι «το 80% θα το αγοράσει σίγουρα», αρνήθηκε: η προσομοίωση δείχνει κατεύθυνση, όχι βεβαιότητα πωλήσεων.</p>
            <p className="hx-small" style={{ marginTop: 10 }}>Διαθέσιμος στα Launch, Growth, Starter, Pro και Business, με διαφορετικό αριθμό μηνυμάτων.</p>
          </Box>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          <p className="hx-small" style={{ fontSize: 14 }}>Σύνθεση των δύο ενδεικτικών ερευνών (σαμπουάν και ηλιακό πάνελ) σε μία εικόνα για τη διοίκηση. Αυτούσιο απόσπασμα· διαθέσιμο στο Business.</p>
          <div className="d-exec"><p className="hx-label" style={{ marginBottom: 10 }}>Executive summary</p><div style={{ display: 'grid', gap: 12 }}>{DEMO_STRATEGIC.executive.map((x) => <p key={x} className="hx-serif" style={{ fontSize: 17.5, lineHeight: 1.55 }}>{x}</p>)}</div></div>
          <div className="d-two">
            <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}><p className="hx-h3" style={{ fontSize: 18 }}>Προτεινόμενες ενέργειες, κατά προτεραιότητα</p>
              <ol className="d-prio">{DEMO_STRATEGIC.recommendations.map((x) => <li key={x}>{x}</li>)}</ol></div>
            <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}><p className="hx-h3" style={{ fontSize: 18 }}>Κίνδυνοι</p>
              {DEMO_STRATEGIC.risks.map((x) => <Layer key={x} kind="risk"><p style={{ fontSize: 15 }}>{x}</p></Layer>)}</div>
          </div>
          {s.id === 52 && <p className="hx-small">Τα ποσοστά του σαμπουάν προέρχονται από τις ερωτήσεις {[12, 13, 28, 30, 33].map((n, i) => <span key={n}>{i ? ', ' : ''}<button type="button" className="d-cite" onClick={() => onOpen(n - 1)}>Q{n}</button></span>)} της έρευνας. Για το ηλιακό πάνελ, άλλαξε έρευνα στην κορυφή της σελίδας.</p>}
        </div>
      )}
    </div>
  );
}

const DCSS = `
.d-note{display:flex;gap:12px;align-items:center;flex-wrap:wrap;background:${T.panel};border-radius:16px;padding:12px 16px;font-size:14px;color:${T.ink}}
.d-studies{display:grid;gap:12px;grid-template-columns:1fr}
@media(min-width:760px){.d-studies{grid-template-columns:1fr 1fr}}
.d-study{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:6px;padding:18px 20px;border-radius:16px;background:#fff;border:2px solid ${T.line}}
.d-study:hover{border-color:#CFC8BA}
.d-study.sel{border-color:${T.black}}
.d-study:focus-visible{outline:2px solid ${T.black};outline-offset:3px}
.d-steps{list-style:none;padding:0;margin:0 0 14px;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}
.d-steps::-webkit-scrollbar{display:none}
.d-stepbtn{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;gap:8px;padding:8px 14px 8px 8px;border-radius:999px;font-size:13.5px;font-weight:600;color:${T.mut};white-space:nowrap;border:1px solid transparent}
.d-stepbtn:hover{color:${T.ink};background:#fff}
.d-stepbtn.on{background:#fff;border-color:${T.black};color:${T.ink}}
.d-stepbtn:focus-visible{outline:2px solid ${T.black};outline-offset:2px}
.d-dot{width:26px;height:26px;border-radius:99px;display:inline-flex;align-items:center;justify-content:center;font-size:12.5px;font-weight:800;background:${T.track};color:${T.ink};flex-shrink:0}
.d-stepbtn.on .d-dot{background:${T.black};color:${T.neon}}
.d-stepbtn.done .d-dot{background:${T.oliveBg};color:${T.olive}}
.d-dot.sm{width:24px;height:24px;font-size:12px}
.d-stage{padding:clamp(20px,3.5vw,36px)}
.d-nav{display:flex;justify-content:space-between;gap:10px;margin-top:28px;padding-top:20px;border-top:1px solid ${T.line};flex-wrap:wrap}
.d-two{display:grid;gap:20px;grid-template-columns:1fr}
@media(min-width:900px){.d-two{grid-template-columns:1.25fr 1fr}}
.d-brief{background:${T.paper};border:1px solid ${T.line};border-radius:16px;padding:22px 24px;position:relative}
.d-list{margin:0;padding-left:18px;display:grid;gap:8px;font-size:15px;list-style:disc}
.d-qlist{list-style:none;margin:10px 0 0;padding:0;display:grid}
.d-qlist button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;gap:12px;align-items:baseline;width:100%;padding:10px 6px;border-top:1px solid ${T.line};font-size:14.5px}
.d-qlist button:hover{background:${T.paper}}
.d-qlist button:focus-visible{outline:2px solid ${T.black}}
.d-qn{font-weight:800;font-size:12.5px;color:${T.mut};min-width:30px;font-variant-numeric:tabular-nums}
.d-qt{white-space:nowrap}
@media(max-width:600px){.d-qt{display:none}}
.d-aud{display:grid;gap:18px;grid-template-columns:1fr 1fr;align-content:start}
.d-big{font-size:44px;font-weight:700;line-height:1.05;letter-spacing:-.02em}
.d-val{font-size:17px;font-weight:600;margin-top:4px}
.d-timeline{list-style:none;padding:0;margin:0;display:grid;gap:16px}
.d-timeline li{display:flex;gap:12px;align-items:flex-start}
.d-ev{display:flex;gap:14px;align-items:center}
.d-res{display:grid;gap:22px;grid-template-columns:1fr}
@media(min-width:960px){.d-res{grid-template-columns:300px 1fr}}
.d-qnav{min-width:0}
.d-qsel{width:100%;margin-top:6px}
.d-qside{display:none;list-style:none;padding:0;margin:0;max-height:560px;overflow:auto;border:1px solid ${T.line};border-radius:14px}
@media(min-width:960px){.d-qsel{display:none}.d-qnav>label{display:none}.d-qside{display:block}}
.d-qside button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;gap:10px;width:100%;padding:9px 12px;border-bottom:1px solid ${T.line};font-size:13.5px;line-height:1.35}
.d-qside button:hover{background:${T.paper}}
.d-qside button[aria-current="true"]{background:${T.black};color:#fff}
.d-qside button[aria-current="true"] .d-qn{color:${T.neon}}
.d-qside button:focus-visible{outline:2px solid ${T.black};outline-offset:-2px}
.d-qtxt{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.d-heat{border-collapse:separate;border-spacing:3px;font-size:13.5px;width:100%;min-width:480px}
.d-heat th{font-weight:600;text-align:left;padding:6px 8px;color:${T.mut};font-size:12.5px}
.d-heat tbody th{color:${T.ink};font-weight:500;font-size:13.5px;max-width:280px}
.d-heat td{text-align:center;padding:10px 8px;border-radius:8px;font-variant-numeric:tabular-nums;font-weight:600}
.d-stack{display:flex;height:14px;border-radius:99px;overflow:hidden;margin-top:6px;gap:1px;background:#fff}
.d-stack span{display:block;height:100%}
.d-quote{margin:0;background:${T.paper};border-left:3px solid ${T.neon};border-radius:0 12px 12px 0;padding:12px 16px;font-size:15px}
.d-exec{background:${T.panel};border-radius:18px;padding:clamp(18px,3vw,28px)}
.d-layer{border:1px solid ${T.line};border-radius:14px;padding:14px 16px;background:#fff}
.d-layer.action{border-color:${T.black}}
.d-cite{all:unset;cursor:pointer;font-weight:800;font-size:.85em;background:${T.neon};color:${T.black};border-radius:6px;padding:0 5px;margin:0 1px;font-family:system-ui,-apple-system,sans-serif}
.d-cite:hover{background:${T.black};color:${T.neon}}
.d-cite:focus-visible{outline:2px solid ${T.black};outline-offset:2px}
.d-msg{border-radius:16px;padding:12px 16px;font-size:15px;max-width:92%}
.d-msg.me{background:${T.black};color:#fff;justify-self:end}
.d-msg.me .hx-small{color:#CFCBC0}
.d-msg.ai{background:#fff;border:1px solid ${T.line}}
.d-prio{margin:0;padding-left:24px;display:grid;gap:10px;font-size:15px;list-style:decimal}
.d-prio li::marker{font-weight:800;font-family:${SERIF}}
`;
