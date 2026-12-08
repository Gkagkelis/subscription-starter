'use client';
// HYPERADAR 2027 — Νέα σελίδα τιμών (SPEC §24). Τιμές/όρια από τον κατάλογο (API) — κείμενα αυτούσια από την προδιαγραφή.
// Χωρίς ψεύτικα countdowns, ψεύτικες εκπτώσεις ή «δημοφιλέστερο». «Προτεινόμενο»: Explore και Pro (επιτρέπεται από το SPEC).
import { useEffect, useMemo, useState } from 'react';
import { HERO, CATEGORIES, CARDS, CREDITS_EXPLAINER, INTELLIGENCE, METHOD, FAQ, USE_CASES } from '@/lib/hyperadar/pricingContent';

const NEON = '#D9F21C', INK = '#1F1E1B', MUT = '#6B675F', LINE = '#E8E3D9', PAPER = '#FBFAF7', SERIF = 'Literata, Georgia, serif';
type Plan = { id: string; name: string; family: string; message: string; prices: { once?: number; month?: number; semester?: number; year?: number }; validity_days: number | null; credits_month: number | null; types: string[]; users: number | 'custom'; extra_credits: { pack: number; price: number; validity_months: number } | null; available: boolean };
type Data = { plans: Plan[]; one: { open: boolean; launch_date: string | null; window_days: number }; purchases_open: boolean; mode: string };
type Period = 'month' | 'semester' | 'year';
const eur = (n: number) => `${n.toLocaleString('el-GR')}€`;
const INTEL: Record<string, string[]> = {
  one: ['Insights: βασικά συμπεράσματα'], explore: ['Insights: αναλυτικά συμπεράσματα και ενέργειες'],
  launch: ['Insights σε όλες τις έρευνες', 'Advisor: έκθεση + 3 μηνύματα στην Plus'], growth: ['Insights', 'Advisor: έκθεση + 5 μηνύματα ανά Plus'],
  starter: ['Insights', 'Advisor: έκθεση + 30 μηνύματα/μήνα'], pro: ['Insights', 'Πλήρης Advisor', 'Συγκριτικές αναλύσεις (3/μήνα)'],
  business: ['Insights', 'Advisor', 'Συγκριτικές αναλύσεις', 'Strategic Intelligence (10/μήνα)', 'Executive reports'], enterprise: ['Όλο το Hyperadar Intelligence, κατά συμφωνία']
};

export default function Pricing2027() {
  const [d, setD] = useState<Data | null>(null);
  const [cat, setCat] = useState<'prepaid' | 'subscription'>('prepaid');
  const [period, setPeriod] = useState<Period>('month');
  const [busy, setBusy] = useState(''); const [msg, setMsg] = useState('');
  useEffect(() => { fetch('/api/hyperadar/billing', { cache: 'no-store' }).then((r) => r.json()).then(setD).catch(() => setD(null)); }, []);
  const plans = useMemo(() => (d?.plans ?? []).filter((p) => (cat === 'prepaid' ? p.family === 'prepaid' : p.family !== 'prepaid') && (p.id !== 'one' || p.available)), [d, cat]);

  const buy = async (p: Plan) => {
    setMsg('');
    if (p.id === 'enterprise') { window.location.href = 'mailto:info@viewscope.gr?subject=Hyperadar%20Enterprise'; return; }
    if (!d?.purchases_open) { setMsg('Οι αγορές των νέων πακέτων ανοίγουν με το επίσημο λανσάρισμα.'); return; }
    setBusy(p.id);
    try {
      const r = await fetch('/api/hyperadar/billing', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'checkout', plan: p.id, period: p.family === 'prepaid' ? 'once' : period }) });
      const j = await r.json();
      if (r.status === 401) { window.location.href = `/simulator/signin?next=${encodeURIComponent('/simulator/pricing-2027')}`; return; }
      if (j.url) window.location.href = j.url; else setMsg(j.message ?? 'Η αγορά δεν ολοκληρώθηκε — δοκίμασε ξανά.');
    } catch { setMsg('Η αγορά δεν ολοκληρώθηκε — δοκίμασε ξανά.'); } finally { setBusy(''); }
  };
  const priceOf = (p: Plan) => {
    if (p.family === 'enterprise') return { big: 'Κατόπιν συμφωνίας', small: 'Ετήσια εταιρική σύμβαση' };
    if (p.family === 'prepaid') return { big: eur(p.prices.once ?? 0), small: 'Εφάπαξ πληρωμή · τελική τιμή με ΦΠΑ' };
    const v = p.prices[period] ?? p.prices.month ?? 0;
    return period === 'month' ? { big: eur(v), small: 'ανά μήνα · τελική τιμή με ΦΠΑ' }
      : { big: eur(v), small: `${period === 'semester' ? 'ανά 6 μήνες (−10%)' : 'ανά έτος (−20%)'} · έναντι ${eur((p.prices.month ?? 0) * (period === 'semester' ? 6 : 12))} μηνιαίως` };
  };
  const duration = (p: Plan) => p.family === 'prepaid'
    ? `Ισχύς ${p.validity_days ?? 30} ημέρες από την αγορά. Χωρίς αυτόματη ανανέωση — δεν δημιουργείται συνδρομή. Οι ολοκληρωμένες έρευνες μένουν στο Studio για 12 μήνες.`
    : p.family === 'enterprise' ? 'Διάρκεια και όροι κατά τη σύμβαση.'
      : `Ανανεώνεται αυτόματα ${period === 'month' ? 'κάθε μήνα' : period === 'semester' ? 'κάθε 6 μήνες' : 'κάθε χρόνο'}. Ακυρώνεις όποτε θέλεις — η πρόσβαση μένει έως το τέλος της περιόδου που πλήρωσες.`;

  return (
    <main style={{ background: PAPER, color: INK, minHeight: '100vh', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <style dangerouslySetInnerHTML={{ __html: `
        .h27-wrap{max-width:1180px;margin:0 auto;padding:0 20px}
        .h27-grid{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}
        .h27-card{background:#fff;border:1px solid ${LINE};border-radius:18px;padding:22px;display:flex;flex-direction:column;gap:12px}
        .h27-card.rec{border:2px solid ${INK};box-shadow:0 10px 30px rgba(31,30,27,.08)}
        .h27-chip{display:inline-block;border:1px solid ${LINE};border-radius:999px;padding:3px 10px;font-size:12px;color:${MUT};margin:0 6px 6px 0}
        .h27-btn{background:${INK};color:#fff;border:0;border-radius:12px;padding:13px 16px;font-weight:600;font-size:15px;cursor:pointer;width:100%}
        .h27-btn:focus-visible,.h27-tab:focus-visible,.h27-cat:focus-visible{outline:3px solid ${NEON};outline-offset:2px}
        .h27-tab{border:1px solid ${LINE};background:#fff;border-radius:999px;padding:8px 14px;cursor:pointer;font-size:14px;color:${INK}}
        .h27-tab[aria-pressed="true"]{background:${INK};color:#fff;border-color:${INK}}
        .h27-cat{text-align:left;border:1px solid ${LINE};background:#fff;border-radius:18px;padding:20px;cursor:pointer;color:${INK}}
        .h27-cat[aria-pressed="true"]{border:2px solid ${INK};background:${NEON}22}
        .h27-table{width:100%;border-collapse:collapse;font-size:14px}
        .h27-table th,.h27-table td{border-bottom:1px solid ${LINE};padding:10px 8px;text-align:left;vertical-align:top}
        .h27-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
        .h27-card ul,.h27-wrap ul{list-style:disc}
        details.h27-faq{border-bottom:1px solid ${LINE};padding:14px 0}
        details.h27-faq summary{cursor:pointer;font-weight:600}
        @media (max-width:640px){.h27-hero{font-size:30px!important}.h27-card{padding:18px}}
      ` }} />
      <div className="h27-wrap" style={{ paddingTop: 56, paddingBottom: 24 }}>
        <p style={{ letterSpacing: '.14em', textTransform: 'uppercase', fontSize: 12, color: MUT, margin: 0 }}>{HERO.tagline}</p>
        <h1 className="h27-hero" style={{ fontFamily: SERIF, fontSize: 44, lineHeight: 1.12, margin: '10px 0 14px', maxWidth: 900 }}>{HERO.title}</h1>
        <p style={{ fontSize: 18, color: MUT, maxWidth: 760, margin: 0 }}>{HERO.sub}</p>
      </div>

      <section className="h27-wrap" aria-label="Επιλογή κατηγορίας" style={{ paddingBottom: 18 }}>
        <div className="h27-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' }}>
          {(['prepaid', 'subscription'] as const).map((k) => (
            <button key={k} className="h27-cat" aria-pressed={cat === k} onClick={() => setCat(k)}>
              <div style={{ fontFamily: SERIF, fontSize: 22, fontWeight: 600 }}>{CATEGORIES[k].title}</div>
              <div style={{ color: MUT, margin: '6px 0 8px' }}>{CATEGORIES[k].text}</div>
              <div style={{ fontWeight: 600 }}>{k === 'prepaid' ? (d?.one.open ? CATEGORIES.prepaid.from_one : CATEGORIES.prepaid.from) : CATEGORIES.subscription.from}</div>
            </button>
          ))}
        </div>
      </section>

      {cat === 'subscription' && (
        <div className="h27-wrap" role="group" aria-label="Περίοδος χρέωσης" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingBottom: 14 }}>
          {([['month', 'Μηνιαία'], ['semester', 'Εξαμηνιαία −10%'], ['year', 'Ετήσια −20%']] as const).map(([k, l]) => (
            <button key={k} className="h27-tab" aria-pressed={period === k} onClick={() => setPeriod(k)}>{l}</button>
          ))}
        </div>
      )}

      <section className="h27-wrap" aria-label="Πακέτα">
        {!d && <p style={{ color: MUT }}>Φόρτωση πακέτων…</p>}
        <div className="h27-grid">
          {plans.map((p) => {
            const c = CARDS[p.id as keyof typeof CARDS]; if (!c) return null; const pr = priceOf(p);
            return (
              <article key={p.id} className={`h27-card${c.highlight ? ' rec' : ''}`} aria-labelledby={`h27-${p.id}`}>
                {c.highlight && <span style={{ alignSelf: 'flex-start', background: NEON, color: INK, fontSize: 12, fontWeight: 700, borderRadius: 999, padding: '3px 10px' }}>Προτεινόμενο</span>}
                {p.id === 'one' && <span style={{ alignSelf: 'flex-start', border: `1px solid ${INK}`, fontSize: 12, borderRadius: 999, padding: '3px 10px' }}>Προσφορά γνωριμίας · μία αγορά ανά πελάτη</span>}
                <h2 id={`h27-${p.id}`} style={{ fontFamily: SERIF, fontSize: 26, margin: 0 }}>{p.name}</h2>
                <div><div style={{ fontSize: p.family === 'enterprise' ? 22 : 34, fontWeight: 700 }}>{pr.big}</div><div style={{ fontSize: 13, color: MUT }}>{pr.small}</div></div>
                <p style={{ fontFamily: SERIF, fontSize: 18, fontWeight: 600, margin: 0 }}>{p.message}</p>
                <p style={{ color: MUT, margin: 0, fontSize: 15 }}>{c.value}</p>
                <div><div style={{ fontSize: 13, fontWeight: 700, margin: '4px 0 6px' }}>Ιδανικό για</div>{c.ideal.map((x) => <span key={x} className="h27-chip">{x}</span>)}</div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.55 }}>{c.features.map((f) => <li key={f.t} style={f.available === false ? { color: MUT } : undefined}>{f.t}</li>)}</ul>
                <div style={{ fontSize: 13 }}><b>Hyperadar Intelligence:</b> {(INTEL[p.id] ?? []).join(' · ')}</div>
                {c.excludes && <p style={{ fontSize: 13, color: MUT, margin: 0 }}>{c.excludes}</p>}
                <p style={{ fontSize: 12.5, color: MUT, margin: 0 }}>{duration(p)}</p>
                <div style={{ flex: 1 }} />
                <button className="h27-btn" onClick={() => buy(p)} disabled={busy === p.id} aria-busy={busy === p.id}>{busy === p.id ? 'Μεταφορά στην πληρωμή…' : c.cta}</button>
              </article>
            );
          })}
        </div>
        {msg && <p role="status" style={{ marginTop: 14, color: INK, background: `${NEON}55`, padding: '10px 14px', borderRadius: 10 }}>{msg}</p>}
        <p style={{ fontSize: 12.5, color: MUT, marginTop: 14 }}>Οι τιμές είναι τελικές, με ενσωματωμένο ΦΠΑ όπου εφαρμόζεται. Τα ενδεικτικά επαγγέλματα δεν αποτελούν περιορισμό — κάθε πακέτο απευθύνεται σε όποιον το χρειάζεται. {d?.mode === 'sandbox' ? 'Περιβάλλον δοκιμών: δεν πραγματοποιούνται πραγματικές χρεώσεις.' : ''}</p>
      </section>

      <section className="h27-wrap" style={{ paddingTop: 40 }} aria-labelledby="h27-cmp">
        <h2 id="h27-cmp" style={{ fontFamily: SERIF, fontSize: 28 }}>Σύγκριση πακέτων</h2>
        {(['prepaid', 'subscription'] as const).map((k) => {
          const ps = (d?.plans ?? []).filter((p) => (k === 'prepaid' ? p.family === 'prepaid' : p.family !== 'prepaid'));
          const rows: [string, (p: Plan) => string][] = k === 'prepaid'
            ? [['Τιμή', (p) => eur(p.prices.once ?? 0)], ['Έρευνες', (p) => ({ one: '1 Quick', explore: '4 Basic', launch: '3 Basic + 1 Plus', growth: '6 Basic + 3 Plus' } as any)[p.id]], ['Όρια', (p) => (p.id === 'one' ? '5 ερωτ. · 300 προφίλ' : p.types.includes('plus') ? 'Basic 10/500 · Plus 20/1.000' : '10 ερωτ. · 500 προφίλ')], ['Advisor', (p) => ({ one: '—', explore: '—', launch: 'Έκθεση + 3 μηνύματα (Plus)', growth: 'Έκθεση + 5 μηνύματα ανά Plus' } as any)[p.id]], ['A/B', (p) => (p.id === 'growth' ? 'Έως 2 εκδοχές' : '—')], ['Εξαγωγές', (p) => (p.id === 'growth' ? 'PDF · συγκεντρωτικό CSV' : 'PDF')], ['Ισχύς', () => '30 ημέρες, χωρίς ανανέωση']]
            : [['Τιμή/μήνα', (p) => (p.prices.month ? eur(p.prices.month) : 'Κατόπιν συμφωνίας')], ['Credits/μήνα', (p) => (p.credits_month ? String(p.credits_month) : 'Εξατομικευμένα')], ['Τύποι έρευνας', (p) => p.types.map((t) => t[0].toUpperCase() + t.slice(1)).join(' · ')], ['Χρήστες', (p) => (p.users === 'custom' ? 'Εξατομικευμένος' : String(p.users))], ['Advisor/Personas μηνύματα', (p) => ({ starter: '30 (Advisor)', pro: '100', business: '250', enterprise: 'Κατά συμφωνία' } as any)[p.id]], ['Personas', (p) => (p.id === 'starter' ? '—' : '✓')], ['Ατομικά δεδομένα CSV/SPSS', (p) => (p.id === 'starter' ? '—' : '✓')], ['Συγκριτικές', (p) => (p.id === 'starter' ? '—' : '3/μήνα')], ['Strategic Intelligence', (p) => (p.id === 'business' ? '10/μήνα' : p.id === 'enterprise' ? 'Κατά συμφωνία' : '—')], ['Εταιρικά δεδομένα & μνήμη', (p) => (p.id === 'business' || p.id === 'enterprise' ? '✓' : '—')]];
          return (
            <div key={k} className="h27-scroll" style={{ marginBottom: 22 }}>
              <h3 style={{ fontSize: 16, margin: '10px 0' }}>{k === 'prepaid' ? 'Χωρίς συνδρομή' : 'Επαγγελματικές συνδρομές'}</h3>
              <table className="h27-table"><thead><tr><th scope="col"></th>{ps.map((p) => <th key={p.id} scope="col">{p.name}</th>)}</tr></thead>
                <tbody>{rows.map(([l, f]) => <tr key={l}><th scope="row" style={{ fontWeight: 600 }}>{l}</th>{ps.map((p) => <td key={p.id}>{f(p) ?? '—'}</td>)}</tr>)}</tbody></table>
            </div>
          );
        })}
      </section>

      <section className="h27-wrap" style={{ paddingTop: 24 }} aria-labelledby="h27-cr">
        <h2 id="h27-cr" style={{ fontFamily: SERIF, fontSize: 28 }}>Πώς λειτουργούν τα credits</h2>
        <ul style={{ lineHeight: 1.7, color: INK, maxWidth: 900 }}>{CREDITS_EXPLAINER.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>

      <section className="h27-wrap" style={{ paddingTop: 24 }} aria-labelledby="h27-int">
        <h2 id="h27-int" style={{ fontFamily: SERIF, fontSize: 28 }}>Hyperadar Intelligence</h2>
        <div className="h27-grid">{INTELLIGENCE.map((x) => <div key={x.name} className="h27-card"><b>{x.name}</b><span style={{ color: MUT, fontSize: 14.5 }}>{x.text}</span></div>)}</div>
      </section>

      <section className="h27-wrap" style={{ paddingTop: 34 }} aria-labelledby="h27-m">
        <h2 id="h27-m" style={{ fontFamily: SERIF, fontSize: 28 }}>Τι είναι — και τι δεν είναι — μια προσομοιωμένη έρευνα</h2>
        <div className="h27-grid">
          <div className="h27-card"><b>Synthetic Profiles</b><span style={{ color: MUT, fontSize: 14.5 }}>{METHOD.synthetic}</span></div>
          <div className="h27-card"><b>Simulated Research</b><span style={{ color: MUT, fontSize: 14.5 }}>{METHOD.simulated}</span></div>
          <div className="h27-card"><b>Περιορισμοί</b><ul style={{ margin: 0, paddingLeft: 18, color: MUT, fontSize: 14 }}>{METHOD.limits.map((x) => <li key={x}>{x}</li>)}</ul></div>
        </div>
      </section>

      <section className="h27-wrap" style={{ paddingTop: 34 }} aria-labelledby="h27-u">
        <h2 id="h27-u" style={{ fontFamily: SERIF, fontSize: 28 }}>Για ό,τι θέλεις να μάθεις πριν αποφασίσεις</h2>
        <div>{USE_CASES.map((x) => <span key={x} className="h27-chip" style={{ fontSize: 14, color: INK }}>{x}</span>)}</div>
        <div style={{ marginTop: 18, background: INK, color: '#fff', borderRadius: 18, padding: 22, display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between' }}>
          <div><div style={{ fontFamily: SERIF, fontSize: 22 }}>Δες πώς δουλεύει — δωρεάν</div><div style={{ opacity: .8 }}>Διαδραστική επίδειξη με αποθηκευμένες ενδεικτικές έρευνες. Δεν είναι νέα έρευνα για εσένα.</div></div>
          <a href="/simulator/demo-2027" style={{ background: NEON, color: INK, borderRadius: 12, padding: '12px 18px', fontWeight: 700, textDecoration: 'none' }}>Άνοιξε το demo</a>
        </div>
      </section>

      <section className="h27-wrap" style={{ paddingTop: 34, paddingBottom: 60 }} aria-labelledby="h27-faq">
        <h2 id="h27-faq" style={{ fontFamily: SERIF, fontSize: 28 }}>Συχνές ερωτήσεις</h2>
        {FAQ.map((f) => <details key={f.q} className="h27-faq"><summary>{f.q}</summary><p style={{ color: MUT, marginBottom: 0 }}>{f.a}</p></details>)}
        <p style={{ marginTop: 28, color: MUT, fontSize: 13 }}>{HERO.identity}</p>
      </section>
    </main>
  );
}
