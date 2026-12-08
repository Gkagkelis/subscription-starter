'use client';
// HYPERADAR 2027 — Δωρεάν διαδραστικό demo: μια ολόκληρη Simulated Research σε 7 βήματα + Synthetic Personas.
// ΚΑΜΙΑ κλήση AI, καμία χρέωση: αποθηκευμένο στιγμιότυπο (demoData) + αυτούσια κείμενα Intelligence/Advisor/Personas (demoContent).
// Οι φωτογραφίες των συνθετικών προσώπων σερβίρονται μόνο-ανάγνωση από /api/hyperadar/demo/photo.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { DEMO_DATA, studyIdentity, questionBase, type DemoQ, type DemoStudy } from '@/lib/hyperadar/demoData';
import { DEMO_INSIGHTS, DEMO_STRATEGIC, DEMO_ADVISOR_BIZ, DEMO_PERSONAS, PERSONA_PROMPTS, STRATEGIC_SECTIONS, type DemoPersona } from '@/lib/hyperadar/demoContent';
import { Shell, Tag, Bars, heat, HeatLegend, Notice, T, SERIF, pct, num } from '@/components/hyperadar/ds2027';
import { hxHref } from '@/lib/hyperadar/publicRoutes';

const STEPS = ['Περιγράφεις τι θέλεις να μάθεις', 'Δημιουργείται το ερωτηματολόγιο', 'Επιλέγεις το κοινό σου', 'Πραγματοποιείται η προσομοίωση', 'Εξερευνάς τα αποτελέσματα', 'Καταλαβαίνεις τι σημαίνουν', 'Ανακαλύπτεις τι μπορείς να κάνεις'];
const SHORT = ['Αίτημα', 'Ερωτηματολόγιο', 'Κοινό', 'Προσομοίωση', 'Αποτελέσματα', 'Insights', 'Advisor & Strategic'];
const TYPE: Record<string, string> = { single: 'Μία επιλογή', likert: 'Κλίμακα', multi: 'Πολλές επιλογές', grid: 'Πίνακας κλίμακας', open: 'Ανοιχτή', numeric: 'Αριθμητική' };
const STUDIES = [52, 14];
const PIE = [T.black, T.olive, '#9FB45A', T.clay, T.plum, '#8E897E'];
const fmt = (v: number, u?: string) => `${v.toLocaleString('el-GR', { maximumFractionDigits: 2 })}${u ? (u === '€' ? '€' : ` ${u}`) : ''}`;
const STANCE: Record<string, [string, 'olive' | 'stone' | 'clay']> = { positive: ['Θετική στάση', 'olive'], neutral: ['Ουδέτερη στάση', 'stone'], negative: ['Επιφυλακτική στάση', 'clay'] };

export default function Demo2027() {
  const [sid, setSid] = useState(52);
  const [step, setStep] = useState(0);
  const [qi, setQi] = useState(0);
  const s: DemoStudy = DEMO_DATA[sid];
  useEffect(() => { if (typeof window === 'undefined') return; if (window.location.hash === '#intelligence') setStep(5); if (window.location.hash === '#personas') document.getElementById('personas')?.scrollIntoView(); }, []);
  useEffect(() => { setQi(0); }, [sid]);
  const go = (n: number) => { setStep(n); if (typeof window !== 'undefined') document.getElementById('d-player')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const openQ = (n: number) => { setQi(n); go(4); };

  return (
    <Shell active="demo">
      <style dangerouslySetInnerHTML={{ __html: DCSS }} />
      <section className="hx-wrap" style={{ paddingTop: 24 }}>
        <div role="note" className="d-note"><Tag tone="ink">Επίδειξη</Tag><span>Βλέπεις <b>αποθηκευμένες ενδεικτικές προσομοιωμένες έρευνες</b> — όχι νέα έρευνα για εσένα. Η επίδειξη δεν χρεώνει και δεν καλεί μοντέλα AI.</span></div>
      </section>
      <section className="hx-wrap" style={{ textAlign: 'center', padding: '44px 20px 36px' }}>
        <h1 className="hx-h1" style={{ maxWidth: 860, margin: '0 auto' }}>Δες μια έρευνα από την πρώτη ερώτηση μέχρι την απόφαση</h1>
        <p className="hx-lead" style={{ margin: '18px auto 0' }}>Επτά βήματα με πραγματικά αποθηκευμένα αποτελέσματα του Hyperadar — από τα γραφήματα στα Insights, στον Advisor, στο Strategic Intelligence και στα συνθετικά πρόσωπα του κοινού σου.</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 22 }}><a href="#d-player" className="hx-btn hx-btn-ink">Ξεκίνα την περιήγηση</a><a href="#personas" className="hx-btn hx-btn-line">Γνώρισε τα συνθετικά πρόσωπα</a></div>
      </section>

      <section className="hx-wrap" aria-label="Ενδεικτική έρευνα">
        <div className="d-studies" role="radiogroup" aria-label="Ενδεικτική έρευνα">
          {STUDIES.map((id) => { const x = DEMO_DATA[id]; const sel = sid === id; return (
            <button key={id} role="radio" aria-checked={sel} className={`d-study${sel ? ' sel' : ''}`} onClick={() => { setSid(id); setStep(0); }}>
              <span className="hx-serif" style={{ fontSize: 20, fontWeight: 600 }}>{x.title}</span>
              <span className="hx-small">{x.q.length} ερευνητικές ερωτήσεις · {num(x.sample.n)} συνθετικά προφίλ · {x.sample.sex === 'Γυναίκες' ? 'γυναίκες' : 'όλα τα φύλα'}, {x.sample.region.toLowerCase()}</span>
            </button>
          ); })}
        </div>
      </section>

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
          {step === 3 && <StepSimulation s={s} />}
          {step === 4 && <StepResults s={s} qi={qi} setQi={setQi} />}
          {step === 5 && <StepInsights s={s} onOpen={openQ} switchTo={() => setSid(52)} />}
          {step === 6 && <StepAct s={s} onOpen={openQ} />}
          <div className="d-nav">
            <button type="button" className="hx-btn hx-btn-quiet" onClick={() => go(Math.max(0, step - 1))} disabled={step === 0}>Προηγούμενο</button>
            {step < 6
              ? <button type="button" className="hx-btn hx-btn-ink" onClick={() => go(step + 1)}>Επόμενο: {SHORT[step + 1]}</button>
              : <a href="#personas" className="hx-btn hx-btn-ink">Επόμενο: Synthetic Personas</a>}
          </div>
        </div>
      </section>

      <Personas s={s} />

      <section className="hx-wrap" style={{ paddingTop: 64 }}>
        <div className="hx-dark" style={{ padding: 'clamp(28px,5vw,52px)', textAlign: 'center' }}>
          <h2 className="hx-h2" style={{ color: '#fff', maxWidth: 720, margin: '0 auto' }}>Τι θα μπορούσε να σου αποκαλύψει το Hyperadar για τη δική σου ιδέα ή επιχείρηση;</h2>
          <p style={{ color: '#CFCBC0', margin: '14px auto 0', maxWidth: 560 }}>Γράψε με δικά σου λόγια τι θέλεις να μάθεις. Η εγγραφή είναι δωρεάν.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 24 }}>
            <a href="/simulator/signin?mode=up&next=/simulator" className="hx-btn hx-btn-neon">Ξεκίνα τη δική σου έρευνα</a>
            <a href={hxHref('pricing')} className="hx-btn" style={{ border: '1px solid #4A4845', color: '#fff' }}>Δες τα πακέτα</a>
          </div>
          <p style={{ color: '#9D988D', fontSize: 13, marginTop: 22 }}>Human Data. Artificial Intelligence. Real Decisions.</p>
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
        <Tag tone="ink">{s.q.length} ερευνητικές ερωτήσεις</Tag>{groups.length > 1 && <Tag>{groups.length} ενότητες</Tag>}
        {Object.keys(types).map((t) => <Tag key={t}>{TYPE[t]}: {types[t]}</Tag>)}
      </div>
      <div style={{ display: 'grid', gap: 10 }}>
        {groups.map((g, gi) => (
          <details key={g.sec + gi} className="hx-card" open={gi === 0}>
            <summary className="hx-sum" style={{ padding: '14px 18px' }}><span style={{ fontWeight: 700 }}>{g.sec} <span className="hx-small">· {g.items.length}</span></span></summary>
            <ol className="d-qlist">
              {g.items.map(({ q, n }) => (
                <li key={q.id}><button type="button" onClick={() => onOpen(n)}><span className="d-qn">Q{n + 1}</span><span style={{ flex: 1 }}>{q.t}</span><span className="hx-small d-qt">{TYPE[q.ty]}</span></button></li>
              ))}
            </ol>
          </details>
        ))}
      </div>
      <p className="hx-small" style={{ marginTop: 14 }}>Πάτησε μια ερώτηση για να δεις κατευθείαν το αποτέλεσμά της. Στη δική σου έρευνα αλλάζεις διατυπώσεις, αφαιρείς ή προσθέτεις ερωτήσεις πριν τρέξει — και βλέπεις από πριν τι θα καταναλωθεί.</p>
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
        <div><p className="hx-label">Κοινό</p><p className="d-val">{s.sample.qualifier ? `Όσες ${s.sample.qualifier}` : 'Γενικός πληθυσμός'}</p></div>
        <div style={{ gridColumn: '1 / -1' }}><p className="hx-label" style={{ marginBottom: 6 }}>Ηλικιακές ομάδες στην ανάλυση</p><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{s.ages.map((a) => <Tag key={a}>{a}</Tag>)}</div></div>
      </div>
      <Box title="Από πού έρχονται τα συνθετικά προφίλ">
        <p style={{ fontSize: 15 }}>Κάθε συνθετικό προφίλ παίρνει τα δημογραφικά του (ηλικία, φύλο, περιοχή, μόρφωση, νοικοκυριό) από έναν πραγματικό ερωτώμενο ιστορικών ελληνικών ερευνών. Τα συνθετικά προφίλ δεν είναι συμμετέχοντες σε νέα έρευνα: οι απαντήσεις τους στις νέες ερωτήσεις προσομοιώνονται.</p>
      </Box>
    </div>
  );
}

// «Η ταυτότητα της έρευνας» — αριθμοί από τα αποθηκευμένα δεδομένα (studyIdentity), όχι από απλό πολλαπλασιασμό
function Identity({ s }: { s: DemoStudy }) {
  const id = studyIdentity(s);
  const cards: [string, string, string][] = [['Synthetic Profiles', num(id.profiles), 'Συνθετικά προφίλ'], ['Research Questions', num(id.questions), 'Ερευνητικές ερωτήσεις'], ['Simulated Responses', num(id.responses), 'Προσομοιωμένες απαντήσεις']];
  const tones = [[T.stoneBg, T.stone], [T.oliveBg, T.olive], [T.plumBg, T.plum]];
  return (
    <section aria-labelledby="d-id" className="d-identity">
      <h3 id="d-id" className="hx-h3">Η ταυτότητα της έρευνας</h3>
      <div className="d-idcards">
        {cards.map(([en, v, gr], i) => (
          <div key={en} className="d-idcard" style={{ background: tones[i][0], color: tones[i][1] }}>
            <p style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: '.01em' }}>{en}</p>
            <p className="hx-serif" style={{ fontSize: 'clamp(36px,4.4vw,52px)', fontWeight: 700, lineHeight: 1, margin: '14px 0 8px', fontVariantNumeric: 'tabular-nums' }}>{v}</p>
            <p style={{ fontSize: 14.5, fontWeight: 600 }}>{gr}</p>
          </div>
        ))}
      </div>
      <p className="hx-small" style={{ marginTop: 10, fontSize: 13 }}>
        Μία προσομοιωμένη απάντηση ανά συνθετικό προφίλ σε κάθε ερώτηση που το αφορά{id.limited.length ? `: ${id.questions - id.limited.length} ερωτήσεις × ${num(id.profiles)} και ${id.limited.map((l) => `η Q${l.i + 1}, που αφορά μόνο ${num(l.n)} προφίλ`).join(', ')}` : ` (${id.questions} × ${num(id.profiles)})`}. Αποθηκεύονται οι συγκεντρωτικές εκτιμήσεις· οι ατομικές εγγραφές (Synthetic Response Records) ανασυνθέτονται με κώδικα όταν τις ζητήσεις, ώστε τα σύνολα να συμφωνούν ακριβώς. Οι αριθμοί περιγράφουν το μέγεθος της προσομοίωσης — όχι στατιστική ακρίβεια.
      </p>
      <div className="d-human">
        <p className="hx-serif" style={{ fontSize: 'clamp(19px,2.2vw,24px)', fontWeight: 600 }}>Human Data. Artificial Intelligence. Real Decisions.</p>
        <p style={{ marginTop: 8, fontSize: 15.5 }}>Πραγματικά ιστορικά ερευνητικά δεδομένα και τεχνητή νοημοσύνη συνδυάζονται σε μια νέα προσέγγιση έρευνας αγοράς.</p>
        <p className="hx-small" style={{ marginTop: 10, fontSize: 13.5 }}>Τα ιστορικά δεδομένα 74.503 πραγματικών ερωτώμενων (2000–2025) δίνουν τη σύνθεση κάθε δείγματος και, όταν μια ερώτηση έχει ήδη μετρηθεί, την ίδια την απάντηση. Επίσημα στατιστικά και δημοσιευμένες έρευνες δίνουν πλαίσιο. Το μοντέλο AI εκτιμά τις υπόλοιπες απαντήσεις και κάθε αποτέλεσμα δείχνει από πού προέρχεται — σε αυτή την έρευνα, {id.measured === 0 ? 'καμία ερώτηση δεν είχε προηγούμενη μέτρηση στο πάνελ, οπότε όλες οι απαντήσεις είναι εκτιμήσεις με πλαίσιο' : `${id.measured === 1 ? '1 ερώτηση απαντήθηκε' : `${id.measured} ερωτήσεις απαντήθηκαν`} από μετρήσεις του πάνελ και οι υπόλοιπες είναι εκτιμήσεις με πλαίσιο`}.</p>
      </div>
    </section>
  );
}

function StepSimulation({ s }: { s: DemoStudy }) {
  const stages = [
    ['Σύνθεση του δείγματος', `${num(s.sample.n)} συνθετικά προφίλ με τα φίλτρα κοινού που επέλεξες.`],
    ['Προσομοίωση απαντήσεων', 'Πραγματικές μετρήσεις όπου υπάρχουν· αλλιώς εκτίμηση του μοντέλου με πλαίσιο από ιστορικά δεδομένα και επίσημα στατιστικά.'],
    ['Έλεγχος ποιότητας', 'Αθροίσματα, βάσεις ερωτήσεων, συνέπεια ανάμεσα στις απαντήσεις και τεκμηρίωση ελέγχονται με κώδικα πριν δεις οτιδήποτε.'],
    ['Αποθήκευση στο Studio', 'Η έρευνα μένει στο My Hyperadar Studio — την ξανανοίγεις χωρίς νέα χρέωση.']
  ];
  return (
    <div style={{ display: 'grid', gap: 26 }}>
      <Identity s={s} />
      <ol className="d-timeline d-tl4">{stages.map(([t, d], i) => <li key={t}><span className="d-dot sm" aria-hidden>{i + 1}</span><div><p style={{ fontWeight: 700 }}>{t}</p><p className="hx-small" style={{ fontSize: 14, marginTop: 2 }}>{d}</p></div></li>)}</ol>
    </div>
  );
}

function AgeHeat({ q, ages }: { q: DemoQ; ages: string[] }) {
  if (!q.a || !q.d) return null;
  const hi = Math.max(...ages.flatMap((a) => q.a![a] ?? []));
  return (
    <div>
      <div className="hx-scroll" style={{ marginTop: 8 }}>
        <table className="d-heat">
          <caption className="hx-sr">Ποσοστά ανά ηλικιακή ομάδα — κάθε στήλη αθροίζει περίπου 100%</caption>
          <thead><tr><th scope="col">Απάντηση</th>{ages.map((a) => <th key={a} scope="col">{a}</th>)}<th scope="col">Σύνολο</th></tr></thead>
          <tbody>{q.d.map(([l, tot], i) => <tr key={l}><th scope="row">{l}</th>{ages.map((a) => { const v = q.a![a]?.[i]; if (v == null) return <td key={a}>—</td>; const c = heat(v, 0, hi); return <td key={a} style={{ background: c.bg, color: c.fg }} title={`${a}: ${pct(v)}`}>{pct(v)}</td>; })}<td className="d-tot">{pct(tot)}</td></tr>)}</tbody>
        </table>
      </div>
      <HeatLegend max={hi} />
      <p className="hx-small" style={{ marginTop: 6 }}>Κάθε στήλη είναι μια ηλικιακή ομάδα (ποσοστό μέσα στην ομάδα). Το χρώμα ξεκινά από το 0%, ώστε μικρές διαφορές να μη φαίνονται μεγάλες.</p>
    </div>
  );
}

function Donut({ rows }: { rows: [string, number][] }) {
  const total = rows.reduce((a, r) => a + r[1], 0) || 1; let acc = 0; const R = 70, C = 2 * Math.PI * R;
  return (
    <div className="d-donut">
      <svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label={rows.map(([l, v]) => `${l} ${pct(v)}`).join(', ')}>
        <circle cx="90" cy="90" r={R} fill="none" stroke={T.track} strokeWidth="26" />
        {rows.map(([l, v], i) => { const len = (v / total) * C; const el = <circle key={l} cx="90" cy="90" r={R} fill="none" stroke={PIE[i % PIE.length]} strokeWidth="26" strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-acc} transform="rotate(-90 90 90)" />; acc += len; return el; })}
      </svg>
      <ul className="d-legend">{rows.map(([l, v], i) => <li key={l}><span aria-hidden style={{ background: PIE[i % PIE.length] }} />{l}<b>{pct(v)}</b></li>)}</ul>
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
          <div key={r.r}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14 }}><span>{r.r}</span><span style={{ whiteSpace: 'nowrap' }}><b className="hx-serif">{pct(r.t2b)}</b> <span className="hx-small">δύο θετικότερες · μ.ό. {r.m.toLocaleString('el-GR')}/5</span></span></div>
            <div className="d-stack" role="img" aria-label={`${r.r}: ${(q.gl ?? []).map((l, i) => `${l} ${pct(r.d[i])}`).join(', ')}`}>{r.d.map((v, i) => <span key={i} title={`${(q.gl ?? [])[i]}: ${pct(v)}`} style={{ width: `${v}%`, background: shades[i] }} />)}</div>
          </div>
        ))}
      </div>
      <p className="hx-small" style={{ marginTop: 10 }}>Κάθε γραμμή είναι 100% των συνθετικών προφίλ. Ταξινόμηση από το υψηλότερο ποσοστό στις δύο θετικότερες απαντήσεις.</p>
    </div>
  );
}

function OpenView({ q }: { q: DemoQ }) {
  return (
    <div className="d-two">
      <div><Bars rows={(q.th ?? []).map((t) => [t[0], t[1]] as [string, number])} /><p className="hx-small" style={{ marginTop: 10 }}>Θέματα που προέκυψαν από τις ανοιχτές απαντήσεις — ποσοστό των συνθετικών προφίλ.</p></div>
      <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
        <p className="hx-label">Ενδεικτικές προσομοιωμένες απαντήσεις</p>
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

// Βασικοί δείκτες (αποθηκευμένοι στην έρευνα του πάνελ): top-2 σε γνώση, πρόθεση και σύσταση — ίδια νούμερα με τις ερωτήσεις
function KeyMetrics({ s, onOpen }: { s: DemoStudy; onOpen: (n: number) => void }) {
  const t2 = (i: number) => { const d = s.q[i]?.d ?? []; return d.slice(-2).reduce((a, r) => a + r[1], 0); };
  const items = s.id === 14 ? [[0, 'Γνωρίζουν αρκετά ή πολύ'], [3, 'Μάλλον ή πολύ πιθανό να αγοράσουν στα 450€'], [9, 'Μάλλον ή πολύ πιθανό να το συστήσουν']] as [number, string][] : [[27, 'Βρίσκουν το νέο σαμπουάν ελκυστικό (4–5)'], [32, 'Πρόθεση δοκιμής (4–5)'], [34, 'Πιθανή αντικατάσταση του σημερινού (4–5)']] as [number, string][];
  return (
    <div className="d-kpis" aria-label="Βασικοί δείκτες">
      {items.map(([i, l]) => <button key={i} type="button" className="d-kpi" onClick={() => onOpen(i)}><span className="hx-serif" style={{ fontSize: 30, fontWeight: 700 }}>{pct(t2(i))}</span><span style={{ fontSize: 13.5 }}>{l}</span><span className="hx-small">Q{i + 1} · δύο θετικότερες απαντήσεις</span></button>)}
    </div>
  );
}

function StepResults({ s, qi, setQi }: { s: DemoStudy; qi: number; setQi: (n: number) => void }) {
  const q = s.q[Math.min(qi, s.q.length - 1)];
  const [view, setView] = useState<'bars' | 'pie' | 'age'>('bars');
  useEffect(() => { setView('bars'); }, [qi, s.id]);
  const canPie = (q.ty === 'single' || q.ty === 'likert') && (q.d?.length ?? 0) <= 6;
  const base = questionBase(s, Math.min(qi, s.q.length - 1));
  return (
    <div style={{ display: 'grid', gap: 22 }}>
      <KeyMetrics s={s} onOpen={setQi} />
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
          <p className="hx-small" style={{ marginBottom: 18 }}>Βάση: {base === s.sample.n ? `όλα τα ${num(s.sample.n)} συνθετικά προφίλ` : `${num(base)} συνθετικά προφίλ — ${q.base?.toLowerCase()}`}{q.ty === 'multi' ? ' · πολλές απαντήσεις ανά προφίλ, τα ποσοστά δεν αθροίζουν 100%' : ''}</p>
          {q.ty === 'grid' ? <GridView q={q} /> : q.ty === 'open' ? <OpenView q={q} /> : q.ty === 'numeric' ? <NumericView q={q} /> : (
            <>
              {(q.a || canPie) && <div className="hx-seg" role="group" aria-label="Προβολή" style={{ marginBottom: 16 }}>
                <button type="button" aria-pressed={view === 'bars'} onClick={() => setView('bars')}>Μπάρες</button>
                {canPie && <button type="button" aria-pressed={view === 'pie'} onClick={() => setView('pie')}>Πίτα</button>}
                {q.a && <button type="button" aria-pressed={view === 'age'} onClick={() => setView('age')}>Ανά ηλικία</button>}
              </div>}
              {view === 'age' && q.a ? <AgeHeat q={q} ages={s.ages} /> : view === 'pie' && canPie ? <Donut rows={q.d!} /> : <Bars rows={q.ty === 'multi' ? [...q.d!].sort((a, b) => b[1] - a[1]) : q.d!} />}
              {view === 'bars' && <p className="hx-small" style={{ marginTop: 10 }}>Κλίμακα 0–100%: το μήκος κάθε μπάρας αντιστοιχεί στο ποσοστό της.</p>}
            </>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 22, flexWrap: 'wrap' }}>
            <button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" disabled={qi === 0} onClick={() => setQi(qi - 1)}>Προηγούμενη ερώτηση</button>
            <button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" disabled={qi >= s.q.length - 1} onClick={() => setQi(qi + 1)}>Επόμενη ερώτηση</button>
          </div>
        </article>
      </div>
      <p className="hx-small">Στη δική σου έρευνα (Pro, Business) διασταυρώνεις και οποιαδήποτε ερώτηση με οποιαδήποτε άλλη, από τα συνθετικά δεδομένα ανά προφίλ, και κατεβάζεις CSV για Excel ή SPSS.</p>
    </div>
  );
}

function Cite({ text, onOpen }: { text: string; onOpen: (n: number) => void }) {
  const parts = text.split(new RegExp('(Q\\d+)', 'g'));
  return <>{parts.map((p, i) => (new RegExp('^Q\\d+$').test(p) ? <button key={i} type="button" className="d-cite" onClick={() => onOpen(Number(p.slice(1)) - 1)} aria-label={`Δες την ερώτηση ${p}`}>{p}</button> : <span key={i}>{p}</span>))}</>;
}
function Refs({ refs, onOpen }: { refs: number[]; onOpen: (n: number) => void }) {
  return <span className="d-refs"><span className="hx-small">Στηρίζεται σε:</span>{refs.map((n) => <button key={n} type="button" className="d-cite" onClick={() => onOpen(n - 1)} aria-label={`Δες την ερώτηση Q${n}`}>Q{n}</button>)}</span>;
}

function Layer({ kind, children }: { kind: 'result' | 'meaning' | 'action' | 'limit' | 'risk'; children: ReactNode }) {
  const m = { result: ['Αποτέλεσμα προσομοίωσης', 'stone'], meaning: ['Ερμηνεία', 'olive'], action: ['Προτεινόμενη ενέργεια', 'neon'], limit: ['Περιορισμός · χρειάζεται επιβεβαίωση', 'clay'], risk: ['Κίνδυνος', 'plum'] } as const;
  return <div className={`d-layer ${kind}`}><Tag tone={m[kind][1] as any}>{m[kind][0]}</Tag><div style={{ marginTop: 8 }}>{children}</div></div>;
}

function StepInsights({ s, onOpen, switchTo }: { s: DemoStudy; onOpen: (n: number) => void; switchTo: () => void }) {
  if (s.id !== DEMO_INSIGHTS.study) return (
    <Notice title="Για αυτή την ενδεικτική έρευνα δεν έχουν αποθηκευτεί Insights" action={<button type="button" className="hx-btn hx-btn-ink hx-btn-sm" onClick={switchTo}>Δες τα Insights της έρευνας για το σαμπουάν</button>}>
      Στο demo δεν δημιουργούμε νέες αναλύσεις — δείχνουμε μόνο ό,τι έχει ήδη παραχθεί και ελεγχθεί. Ο Advisor και το Strategic Intelligence (επόμενο βήμα) καλύπτουν και αυτή την έρευνα.
    </Notice>
  );
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><Tag tone="ink">Hyperadar Insights</Tag><span className="hx-small">Επίπεδο τεκμηρίωσης: <b style={{ color: T.ink }}>{DEMO_INSIGHTS.level}</b> · κάθε συμπέρασμα παραπέμπει στην ερώτηση από την οποία προκύπτει</span></div>
      <div className="d-exec"><p className="hx-label" style={{ marginBottom: 8 }}>Απάντηση στον ερευνητικό στόχο</p><p className="hx-serif" style={{ fontSize: 'clamp(18px,2vw,22px)', lineHeight: 1.5 }}><Cite text={DEMO_INSIGHTS.answer[0]} onOpen={onOpen} /></p></div>
      <div className="d-two">
        <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
          <p className="hx-h3" style={{ fontSize: 18 }}>Τι δείχνει η προσομοίωση</p>
          {DEMO_INSIGHTS.findings.map((f) => <Layer key={f} kind="result"><p style={{ fontSize: 15 }}><Cite text={f} onOpen={onOpen} /></p></Layer>)}
        </div>
        <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
          <p className="hx-h3" style={{ fontSize: 18 }}>Τι σημαίνει και τι να κάνεις</p>
          {DEMO_INSIGHTS.interpretation.map((f) => <Layer key={f} kind="meaning"><p style={{ fontSize: 15 }}>{f}</p></Layer>)}
          {DEMO_INSIGHTS.actions.map((f) => <Layer key={f} kind="action"><p style={{ fontSize: 15 }}><Cite text={f} onOpen={onOpen} /></p></Layer>)}
          {DEMO_INSIGHTS.limitations.map((f) => <Layer key={f} kind="limit"><p style={{ fontSize: 14 }}>{f}</p></Layer>)}
        </div>
      </div>
      <p className="hx-small">Αυτούσια κείμενα, όπως τα παρήγαγε το Hyperadar για αυτή την έρευνα· πέρασαν τον έλεγχο αριθμών και παραπομπών.</p>
    </div>
  );
}

function StepAct({ s, onOpen }: { s: DemoStudy; onOpen: (n: number) => void }) {
  const [part, setPart] = useState<'advisor' | 'strategic'>('advisor');
  const [ai, setAi] = useState(0);
  const adv = DEMO_ADVISOR_BIZ[s.id] ?? [];
  useEffect(() => { setAi(0); }, [s.id]);
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div className="hx-seg" role="group" aria-label="Επίπεδο Intelligence">
        <button type="button" aria-pressed={part === 'advisor'} onClick={() => setPart('advisor')}>Advisor: τι θα μπορούσα να κάνω;</button>
        <button type="button" aria-pressed={part === 'strategic'} onClick={() => setPart('strategic')}>Strategic Intelligence</button>
      </div>
      {part === 'advisor' ? (
        <div className="d-adv">
          <div role="group" aria-label="Ερωτήσεις προς τον Advisor" className="d-advq">
            {adv.map((x, i) => <button key={x.q} type="button" aria-pressed={ai === i} onClick={() => setAi(i)}>{x.q}</button>)}
          </div>
          <div aria-live="polite" style={{ minWidth: 0 }}>
            <div className="d-msg me"><span className="hx-small" style={{ display: 'block', marginBottom: 4 }}>Εσύ</span>{adv[ai]?.q}</div>
            <div className="d-msg ai" style={{ marginTop: 10 }}>
              <span className="hx-small" style={{ display: 'block', marginBottom: 8 }}>Hyperadar Advisor · {s.title}</span>
              <div style={{ display: 'grid', gap: 12 }}>{adv[ai]?.a.map((a) => <div key={a.t}><p style={{ fontSize: 15.5 }}>{a.t}</p><Refs refs={a.refs} onOpen={onOpen} /></div>)}</div>
            </div>
            <p className="hx-small" style={{ marginTop: 12 }}>Αυτούσιες προτάσεις από την αποθηκευμένη έκθεση Advisor της έρευνας. Ο έλεγχος αριθμών πρόσθεσε τις ερωτήσεις στις οποίες στηρίζεται κάθε πρόταση. Ο Advisor απαντά μόνο από τα δεδομένα της έρευνας και λέει καθαρά τι δεν καλύπτουν. Διαθέσιμος στα Launch, Growth, Starter, Pro και Business.</p>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 18 }}>
          <div className="d-strat-head">
            <div><Tag tone="ink">Strategic Intelligence</Tag><p className="hx-small" style={{ marginTop: 8, fontSize: 14 }}>Σύνθεση δύο διαφορετικών ερευνών σε μία εικόνα για τη διοίκηση. Αυτούσιο απόσπασμα αποθηκευμένης ανάλυσης · διαθέσιμο στο Business.</p></div>
            <div className="d-src">{DEMO_STRATEGIC.studies.map((id) => <span key={id} className="d-srcchip"><b>{DEMO_DATA[id].title}</b><span className="hx-small">{DEMO_DATA[id].q.length} ερωτήσεις · {num(DEMO_DATA[id].sample.n)} προφίλ</span></span>)}</div>
          </div>
          <div className="d-exec"><p className="hx-label" style={{ marginBottom: 10 }}>Executive summary</p><div style={{ display: 'grid', gap: 14 }}>{DEMO_STRATEGIC.executive.map((x) => <p key={x} className="hx-serif" style={{ fontSize: 18, lineHeight: 1.55 }}>{x}</p>)}</div></div>
          <div className="d-two">
            <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}><p className="hx-h3" style={{ fontSize: 18 }}>Προτεραιότητες και προτεινόμενες ενέργειες</p>
              <ol className="d-prio">{DEMO_STRATEGIC.recommendations.map((x) => <li key={x}>{x}</li>)}</ol></div>
            <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}><p className="hx-h3" style={{ fontSize: 18 }}>Κίνδυνοι</p>
              {DEMO_STRATEGIC.risks.map((x) => <Layer key={x} kind="risk"><p style={{ fontSize: 15 }}>{x}</p></Layer>)}</div>
          </div>
          <p className="hx-small">Τα ποσοστά του σαμπουάν προέρχονται από τις ερωτήσεις {[12, 13, 28, 30, 33].map((n, i) => <span key={n}>{i ? ', ' : ''}<button type="button" className="d-cite" onClick={() => { if (s.id === 52) onOpen(n - 1); }} disabled={s.id !== 52}>Q{n}</button></span>)} της αντίστοιχης έρευνας{s.id !== 52 ? ' (άλλαξε στην έρευνα του σαμπουάν για να τις ανοίξεις)' : ''}.</p>
          <div className="d-full">
            <p style={{ fontWeight: 700 }}>Τι περιλαμβάνει επίσης μια πλήρης ανάλυση Strategic Intelligence</p>
            <p className="hx-small" style={{ marginTop: 4 }}>Αυτές οι ενότητες δεν υπάρχουν στο αποθηκευμένο απόσπασμα του demo — περιγράφονται, δεν επινοούνται.</p>
            <ul className="d-fullgrid">{STRATEGIC_SECTIONS.map(([t, d]) => <li key={t}><b>{t}</b><span className="hx-small">{d}</span></li>)}</ul>
          </div>
        </div>
      )}
    </div>
  );
}

// Synthetic Personas — συνθετικά πρόσωπα από το κοινό της έρευνας, με αποθηκευμένες συνεντεύξεις
function Personas({ s }: { s: DemoStudy }) {
  const list = DEMO_PERSONAS[s.id] ?? [];
  const [pi, setPi] = useState(0);
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  useEffect(() => { setPi(Math.max(0, list.findIndex((p) => p.chat))); }, [s.id]);
  const p: DemoPersona | undefined = list[pi];
  const groupFact = (x: DemoPersona) => {
    const pick = s.id === 52 ? { i: 11, o: 0, l: 'αγοράζει σχεδόν πάντα την ίδια μάρκα και σειρά' } : { i: 3, o: -2, l: 'θα αγόραζε μάλλον ή πολύ πιθανά στα 450€' };
    const a = s.q[pick.i]?.a?.[x.age_group]; if (!a) return null;
    const v = pick.o >= 0 ? a[pick.o] : a.slice(pick.o).reduce((t, y) => t + y, 0);
    return { text: `Στην ηλικιακή ομάδα ${x.age_group} της έρευνας, ${pct(v)} ${pick.l}`, q: pick.i + 1 };
  };
  const Photo = ({ x, size }: { x: DemoPersona; size: number }) => failed[x.id]
    ? <span className="d-ph" style={{ width: size, height: size, fontSize: size / 2.6 }} aria-hidden>{x.name.charAt(0)}</span>
    // eslint-disable-next-line @next/next/no-img-element
    : <img src={`/api/hyperadar/demo/photo?s=${s.id}&p=${x.id}`} alt={`Συνθετική φωτογραφία: ${x.name}`} width={size} height={size} className="d-photo" style={{ width: size, height: size }} loading="lazy" onError={() => setFailed((f) => ({ ...f, [x.id]: true }))} />;
  return (
    <section id="personas" className="hx-wrap" style={{ paddingTop: 72, scrollMarginTop: 12 }} aria-labelledby="d-pers">
      <div style={{ maxWidth: 760 }}>
        <Tag tone="plum">Synthetic Personas · Συνθετικά πρόσωπα</Tag>
        <h2 id="d-pers" className="hx-h2" style={{ marginTop: 12 }}>Γνώρισε το κοινό σου σε μεγαλύτερο βάθος</h2>
        <p className="hx-lead" style={{ marginTop: 12 }}>Πέρα από τα ποσοστά, εξερεύνησε τις ανάγκες, τα κίνητρα, τις προτιμήσεις και τις πιθανές αντιρρήσεις του κοινού σου μέσα από προσομοιωμένες συνεντεύξεις σε βάθος.</p>
      </div>
      <div className="d-pgrid" role="group" aria-label="Συνθετικά πρόσωπα">
        {list.map((x, i) => (
          <article key={x.id} className={`d-pcard${pi === i ? ' on' : ''}`}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <Photo x={x} size={72} />
              <div style={{ minWidth: 0 }}><p className="hx-serif" style={{ fontSize: 19, fontWeight: 600 }}>{x.name}, {x.age}</p><p className="hx-small">{x.occupation}</p><p className="hx-small">{x.city}</p></div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}><Tag tone={STANCE[x.stance][1]}>{STANCE[x.stance][0]}</Tag>{x.traits.slice(0, 2).map((t) => <Tag key={t}>{t}</Tag>)}</div>
            <p className="hx-serif d-view">«{x.view}»</p>
            <button type="button" className={`hx-btn hx-btn-sm hx-btn-block ${pi === i ? 'hx-btn-ink' : 'hx-btn-quiet'}`} aria-pressed={pi === i} onClick={() => setPi(i)}>Συνομίλησε</button>
          </article>
        ))}
      </div>
      {p && (
        <div className="hx-card d-interview" aria-live="polite">
          <div className="d-iv-side">
            <Photo x={p} size={120} />
            <p className="hx-serif" style={{ fontSize: 22, fontWeight: 600, marginTop: 12 }}>{p.name}, {p.age}</p>
            <p className="hx-small">{p.occupation} · {p.city} ({p.urban})</p>
            <p style={{ fontSize: 14.5, marginTop: 10 }}>{p.bio}</p>
            <ul className="d-facts">{p.facts.map((f) => <li key={f}>{f.charAt(0).toLocaleUpperCase('el-GR') + f.slice(1)}</li>)}</ul>
            {groupFact(p) && <p className="hx-small" style={{ marginTop: 10, fontSize: 13.5 }}>{groupFact(p)!.text} (Q{groupFact(p)!.q}).</p>}
            <p className="hx-small" style={{ marginTop: 10, fontSize: 12.5 }}>Συνθετικό πρόσωπο: δημιουργήθηκε από το κοινό της έρευνας, με δημογραφικά από πραγματικά ιστορικά δεδομένα. Η φωτογραφία είναι συνθετική — δεν είναι πραγματικός άνθρωπος ούτε συμμετέχων σε έρευνα.</p>
          </div>
          <div style={{ minWidth: 0 }}>
            <p className="hx-label">Προσομοιωμένη συνέντευξη σε βάθος</p>
            <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
              {p.chat ? p.chat.map((m) => (
                <div key={m.q} style={{ display: 'grid', gap: 8 }}>
                  <div className="d-msg me">{m.q}</div>
                  <div className="d-msg ai"><span className="hx-small" style={{ display: 'block', marginBottom: 4 }}>{p.name}</span>{m.a}</div>
                </div>
              )) : (
                <>
                  <div className="d-msg ai"><span className="hx-small" style={{ display: 'block', marginBottom: 4 }}>Η άποψη του συνθετικού προσώπου, όπως διατυπώθηκε κατά τη δημιουργία του</span>{p.view}</div>
                  <Notice>Για αυτό το πρόσωπο δεν υπάρχει αποθηκευμένη συνέντευξη. Στο demo δεν δημιουργούνται νέες απαντήσεις. Αποθηκευμένη συνέντευξη υπάρχει για: {list.filter((x) => x.chat).map((x) => x.name).join(', ')}.</Notice>
                </>
              )}
            </div>
            <div style={{ marginTop: 18 }}>
              <p className="hx-label">Ερωτήσεις που μπορείς να κάνεις στη δική σου έρευνα</p>
              <ul className="d-prompts">{PERSONA_PROMPTS.map((x) => <li key={x}>{x}</li>)}</ul>
              <p className="hx-small" style={{ marginTop: 8 }}>Ζωντανές συνεντεύξεις με συνθετικά πρόσωπα: Pro (20 νέα πρόσωπα/μήνα) και Business (60/μήνα), από το κοινό υπόλοιπο μηνυμάτων Advisor & Personas.</p>
            </div>
          </div>
        </div>
      )}
    </section>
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
.d-two{display:grid;gap:20px;grid-template-columns:minmax(0,1fr)}
@media(min-width:900px){.d-two{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr)}}
.d-brief{background:${T.paper};border:1px solid ${T.line};border-radius:16px;padding:22px 24px}
.d-list{margin:0;padding-left:18px;display:grid;gap:8px;font-size:15px;list-style:disc}
.d-qlist{list-style:none;margin:0 18px 8px;padding:0;display:grid}
.d-qlist button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;gap:12px;align-items:baseline;width:100%;padding:10px 6px;border-top:1px solid ${T.line};font-size:14.5px}
.d-qlist button:hover{background:${T.paper}}
.d-qlist button:focus-visible{outline:2px solid ${T.black}}
.d-qn{font-weight:800;font-size:12.5px;color:${T.mut};min-width:30px;font-variant-numeric:tabular-nums}
.d-qt{white-space:nowrap}
@media(max-width:600px){.d-qt{display:none}}
.d-aud{display:grid;gap:18px;grid-template-columns:1fr 1fr;align-content:start}
.d-big{font-size:44px;font-weight:700;line-height:1.05;letter-spacing:-.02em}
.d-val{font-size:17px;font-weight:600;margin-top:4px}
.d-identity{display:grid;gap:14px}
.d-idcards{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
@media(min-width:700px){.d-idcards{grid-template-columns:repeat(3,minmax(0,1fr))}}
.d-idcard{border-radius:20px;padding:22px 24px}
.d-human{border-top:1px solid ${T.line};padding-top:18px;margin-top:4px;max-width:820px}
.d-timeline{list-style:none;padding:0;margin:0;display:grid;gap:16px}
.d-tl4{grid-template-columns:minmax(0,1fr)}
@media(min-width:900px){.d-tl4{grid-template-columns:repeat(4,minmax(0,1fr))}}
.d-timeline li{display:flex;gap:12px;align-items:flex-start}
.d-kpis{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))}
.d-kpi{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:4px;background:${T.panel};border-radius:16px;padding:16px 18px;border:1px solid transparent}
.d-kpi:hover{border-color:#CFC8BA}
.d-kpi:focus-visible{outline:2px solid ${T.black};outline-offset:2px}
.d-res{display:grid;gap:22px;grid-template-columns:minmax(0,1fr)}
@media(min-width:960px){.d-res{grid-template-columns:300px minmax(0,1fr)}}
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
.d-heat{border-collapse:separate;border-spacing:3px;font-size:13.5px;width:100%;min-width:520px}
.d-heat th{font-weight:600;text-align:left;padding:6px 8px;color:${T.mut};font-size:12.5px}
.d-heat tbody th{color:${T.ink};font-weight:500;font-size:13.5px;max-width:280px}
.d-heat td{text-align:center;padding:10px 8px;border-radius:8px;font-variant-numeric:tabular-nums;font-weight:600}
.d-heat td.d-tot{background:#fff;border:1px solid ${T.line};color:${T.ink}}
.d-donut{display:flex;gap:24px;align-items:center;flex-wrap:wrap}
.d-legend{list-style:none;padding:0;margin:0;display:grid;gap:8px;font-size:14px;flex:1 1 220px}
.d-legend li{display:flex;align-items:center;gap:8px}
.d-legend li span{width:12px;height:12px;border-radius:3px;flex-shrink:0}
.d-legend li b{margin-left:auto;font-family:${SERIF};font-variant-numeric:tabular-nums}
.d-stack{display:flex;height:14px;border-radius:99px;overflow:hidden;margin-top:6px;gap:1px;background:#fff}
.d-stack span{display:block;height:100%}
.d-quote{margin:0;background:${T.paper};border-left:3px solid ${T.neon};border-radius:0 12px 12px 0;padding:12px 16px;font-size:15px}
.d-exec{background:${T.panel};border-radius:18px;padding:clamp(18px,3vw,28px)}
.d-layer{border:1px solid ${T.line};border-radius:14px;padding:14px 16px;background:#fff}
.d-layer.action{border-color:${T.black}}
.d-cite{all:unset;cursor:pointer;font-weight:800;font-size:.85em;background:${T.neon};color:${T.black};border-radius:6px;padding:1px 6px;margin:0 1px;font-family:system-ui,-apple-system,sans-serif}
.d-cite:hover{background:${T.black};color:${T.neon}}
.d-cite[disabled]{cursor:default;background:${T.track}}
.d-cite:focus-visible{outline:2px solid ${T.black};outline-offset:2px}
.d-refs{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:6px}
.d-msg{border-radius:16px;padding:12px 16px;font-size:15px;max-width:94%}
.d-msg.me{background:${T.black};color:#fff;justify-self:end}
.d-msg.me .hx-small{color:#CFCBC0}
.d-msg.ai{background:#fff;border:1px solid ${T.line}}
.d-adv{display:grid;gap:18px;grid-template-columns:minmax(0,1fr)}
@media(min-width:900px){.d-adv{grid-template-columns:300px minmax(0,1fr)}}
.d-advq{display:grid;gap:8px;align-content:start}
.d-advq button{all:unset;box-sizing:border-box;cursor:pointer;padding:12px 14px;border-radius:14px;border:1px solid ${T.line};background:#fff;font-size:14.5px;font-weight:600}
.d-advq button:hover{border-color:#CFC8BA}
.d-advq button[aria-pressed="true"]{background:${T.black};color:#fff;border-color:${T.black}}
.d-advq button:focus-visible{outline:2px solid ${T.black};outline-offset:2px}
.d-adv .d-msg{max-width:100%}
.d-prio{margin:0;padding-left:24px;display:grid;gap:10px;font-size:15px;list-style:decimal}
.d-prio li::marker{font-weight:800;font-family:${SERIF}}
.d-strat-head{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:flex-start}
.d-src{display:flex;gap:8px;flex-wrap:wrap}
.d-srcchip{display:flex;flex-direction:column;gap:2px;border:1px solid ${T.line};border-radius:12px;padding:8px 12px;font-size:13.5px;background:#fff}
.d-full{border:1px dashed #D8D2C5;border-radius:16px;padding:16px 18px;background:${T.paper}}
.d-fullgrid{list-style:none;padding:0;margin:12px 0 0;display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
.d-fullgrid li{display:flex;flex-direction:column;gap:2px;font-size:14px}
.d-pgrid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));margin-top:26px}
.d-pcard{background:#fff;border:2px solid ${T.line};border-radius:20px;padding:18px;display:flex;flex-direction:column;gap:4px}
.d-pcard.on{border-color:${T.black}}
.d-photo{border-radius:18px;object-fit:cover;background:${T.track};flex-shrink:0}
.d-ph{display:inline-flex;align-items:center;justify-content:center;border-radius:18px;background:${T.plumBg};color:${T.plum};font-family:${SERIF};font-weight:700;flex-shrink:0}
.d-view{font-size:15.5px;line-height:1.5;margin:12px 0 14px !important;flex:1}
.d-interview{margin-top:16px;padding:clamp(20px,3vw,32px);display:grid;gap:24px;grid-template-columns:minmax(0,1fr)}
@media(min-width:900px){.d-interview{grid-template-columns:320px minmax(0,1fr)}}
.d-iv-side{background:${T.paper};border-radius:16px;padding:18px}
.d-facts{list-style:none;padding:0;margin:12px 0 0;display:grid;gap:4px;font-size:13.5px;color:${T.mut}}
.d-prompts{list-style:none;padding:0;margin:8px 0 0;display:flex;flex-wrap:wrap;gap:6px}
.d-prompts li{border:1px solid ${T.line};border-radius:999px;padding:6px 12px;font-size:13.5px;background:${T.paper}}
`;
