'use client';
// HYPERADAR 2027 — Σελίδα τιμών (SPEC §24). Τιμές/όρια από τον κατάλογο (API + plans2027) — κείμενα αυτούσια από την προδιαγραφή.
// Χωρίς ψεύτικα countdowns, εκπτώσεις, αξιολογήσεις ή «δημοφιλέστερο». «Προτεινόμενο»: Explore και Pro (συμφωνημένη στρατηγική).
import { useEffect, useMemo, useState } from 'react';
import { HERO, CATEGORIES, CARDS, CREDITS_EXPLAINER, INTELLIGENCE, METHOD, FAQ, USE_CASES } from '@/lib/hyperadar/pricingContent';
import { COMPARE, PREPAID_IDS, SUB_IDS, HIGHLIGHTS, TYPE_LABEL, creditMixes, periodPrice, type Period } from '@/lib/hyperadar/pricingView';
import { CATALOG, RESEARCH_TYPES, type PlanId } from '@/lib/hyperadar/plans2027';
import { Shell, Tag, Notice, T, SERIF, eur } from '@/components/hyperadar/ds2027';
import { hxHref } from '@/lib/hyperadar/publicRoutes';

type Data = { one: { open: boolean; launch_date: string | null; window_days: number }; purchases_open: boolean; mode: string };
type Route = 'prepaid' | 'subscription';
const TYPE_TONE: Record<string, string> = { basic: '#8E897E', plus: T.olive, deep: T.clay, strategic: T.plum };
// Ελληνικές λέξεις με πεζό μέσα στην πρόταση· αγγλικοί όροι (Startups, CEOs) μένουν όπως είναι
const GR = new RegExp('^[Α-ΩΆ-Ώ][α-ωά-ώ]');
const lc = (s: string) => (GR.test(s) ? s.charAt(0).toLocaleLowerCase('el-GR') + s.slice(1) : s);
const forWhom = (ideal: string[]) => `${ideal.slice(0, 3).map(lc).join(', ')} και όποιον το χρειάζεται`;

function oneState(d: Data | null): 'upcoming' | 'open' | 'ended' {
  if (!d?.one?.launch_date) return d?.one?.open ? 'open' : 'upcoming';
  const s = new Date(d.one.launch_date).getTime(), now = Date.now();
  if (now < s) return 'upcoming';
  return now <= s + (d.one.window_days ?? 90) * 864e5 ? 'open' : 'ended';
}

export default function Pricing2027() {
  const [d, setD] = useState<Data | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [route, setRoute] = useState<Route>('prepaid');
  const [period, setPeriod] = useState<Period>('month');
  const [busy, setBusy] = useState(''); const [msg, setMsg] = useState<{ tone: 'info' | 'bad'; text: string } | null>(null);
  const [cmp, setCmp] = useState<[PlanId, PlanId]>(['explore', 'growth']);
  useEffect(() => { fetch('/api/hyperadar/billing', { cache: 'no-store' }).then((r) => r.json()).then(setD).catch(() => setLoadErr(true)); }, []);
  useEffect(() => { setCmp(route === 'prepaid' ? ['explore', 'growth'] : ['starter', 'pro']); }, [route]);
  const one = oneState(d);
  const ids = route === 'prepaid' ? PREPAID_IDS.filter((id) => id !== 'one' || one !== 'ended') : SUB_IDS.filter((id) => id !== 'enterprise');

  const buy = async (id: PlanId) => {
    setMsg(null);
    if (id === 'enterprise') { window.location.href = 'mailto:info@viewscope.gr?subject=Hyperadar%20Enterprise'; return; }
    if (!d?.purchases_open) { setMsg({ tone: 'info', text: 'Οι αγορές των νέων πακέτων ανοίγουν με την έναρξη της εμπορικής κυκλοφορίας. Μέχρι τότε μπορείς να δοκιμάσεις το δωρεάν demo.' }); return; }
    setBusy(id);
    try {
      const r = await fetch('/api/hyperadar/billing', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'checkout', plan: id, period: CATALOG[id].family === 'prepaid' ? 'once' : period }) });
      const j = await r.json();
      if (r.status === 401) { window.location.href = `/simulator/signin?next=${encodeURIComponent(hxHref('pricing'))}`; return; }
      if (j.url) window.location.href = j.url; else setMsg({ tone: 'bad', text: j.message ?? 'Η μετάβαση στην πληρωμή δεν ολοκληρώθηκε. Δοκίμασε ξανά σε λίγο.' });
    } catch { setMsg({ tone: 'bad', text: 'Η μετάβαση στην πληρωμή δεν ολοκληρώθηκε. Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά.' }); } finally { setBusy(''); }
  };

  return (
    <Shell active="pricing">
      <style dangerouslySetInnerHTML={{ __html: PCSS }} />
      {/* Hero — ίδια διάταξη με την αρχική: κεντραρισμένο, serif τίτλος */}
      <section className="hx-wrap" style={{ textAlign: 'center', paddingTop: 36, paddingBottom: 48 }}>
        <span className="hx-pill">Πακέτα και τιμές</span>
        <h1 className="hx-h1" style={{ margin: '22px auto 0', maxWidth: 920 }}>{HERO.title}</h1>
        <p className="hx-lead" style={{ margin: '20px auto 0' }}>{HERO.sub}</p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 26 }}>
          <a href="#p-plans" className="hx-btn hx-btn-ink">Δες τα πακέτα</a>
          <a href={hxHref('demo')} className="hx-btn hx-btn-line">Δες πρώτα το demo</a>
        </div>
        <p className="hx-small" style={{ marginTop: 14 }}>{HERO.tagline}</p>
      </section>

      {/* Οι δύο διαδρομές */}
      <section className="hx-wrap" aria-labelledby="p-route">
        <h2 id="p-route" className="hx-sr">Διάλεξε διαδρομή</h2>
        <div role="group" aria-label="Διαδρομή" className="p-routes">
          {(['prepaid', 'subscription'] as const).map((k) => {
            const sel = route === k; const dark = k === 'subscription';
            return (
              <button key={k} type="button" id={`tab-${k}`} aria-pressed={sel} aria-controls="p-plans" onClick={() => setRoute(k)} className={`p-route${dark ? ' dark' : ''}${sel ? ' sel' : ''}`}>
                <span className="p-route-top">
                  <span className="hx-tag" style={{ background: dark ? T.neon : T.black, color: dark ? T.black : '#fff' }}>{dark ? 'Συνδρομή' : 'Χωρίς συνδρομή'}</span>
                  <span aria-hidden className="p-check">{sel ? '✓' : ''}</span>
                </span>
                <span className="hx-serif p-route-title">{CATEGORIES[k].title}</span>
                <span className="p-route-text">{CATEGORIES[k].text}</span>
                <span className="p-route-how">{dark ? 'Μηνιαία credits για κάθε τύπο έρευνας του πακέτου σου. Μηνιαία, εξαμηνιαία ή ετήσια χρέωση· ακυρώνεις όποτε θέλεις.' : 'Πληρώνεις μία φορά και παίρνεις συγκεκριμένες έρευνες για 30 ημέρες. Δεν ανανεώνεται αυτόματα.'}</span>
                <span className="p-route-from">{k === 'prepaid' ? (one === 'ended' ? CATEGORIES.prepaid.from : CATEGORIES.prepaid.from_one) : CATEGORIES.subscription.from}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Πακέτα */}
      <section id="p-plans" aria-live="polite" className="hx-wrap" style={{ paddingTop: 36, scrollMarginTop: 12 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
          <div>
            <h2 className="hx-h2">{route === 'prepaid' ? 'Προπληρωμένα πακέτα' : 'Επαγγελματικές συνδρομές'}</h2>
            <p className="hx-small" style={{ marginTop: 6, fontSize: 14 }}>{route === 'prepaid' ? 'Τελικές τιμές με ΦΠΑ. Μία πληρωμή, ισχύς 30 ημερών από την αγορά.' : 'Τελικές τιμές με ΦΠΑ. Δες ακριβώς τι πληρώνεις σε κάθε περίοδο χρέωσης.'}</p>
          </div>
          {route === 'subscription' && (
            <div className="hx-seg" role="group" aria-label="Περίοδος χρέωσης">
              {([['month', 'Μηνιαία'], ['semester', 'Εξαμηνιαία'], ['year', 'Ετήσια']] as const).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={period === k} onClick={() => setPeriod(k)}>{l}{k !== 'month' && <span style={{ marginLeft: 6, opacity: 0.75, fontWeight: 500 }}>{k === 'semester' ? '−10%' : '−20%'}</span>}</button>
              ))}
            </div>
          )}
        </div>
        {loadErr && <Notice tone="warn" title="Οι πληροφορίες διαθεσιμότητας δεν φόρτωσαν">Οι τιμές και οι παροχές παρακάτω ισχύουν. Αν θέλεις να αγοράσεις, ανανέωσε τη σελίδα σε λίγο.</Notice>}
        <div className={`p-cards n${ids.length}`}>
          {ids.map((id) => <PlanCard key={id} id={id} period={period} one={one} busy={busy === id} onBuy={() => buy(id)} />)}
        </div>
        {route === 'subscription' && <EnterpriseCard onBuy={() => buy('enterprise')} />}
        {msg && <div style={{ marginTop: 16 }}><Notice tone={msg.tone} action={msg.tone === 'info' ? <a href={hxHref('demo')} className="hx-btn hx-btn-ink hx-btn-sm">Άνοιξε το demo</a> : undefined}>{msg.text}</Notice></div>}
        <p className="hx-small" style={{ marginTop: 18 }}>Τα επαγγέλματα σε κάθε πακέτο είναι ενδεικτικά — κάθε πακέτο απευθύνεται σε όποιον το χρειάζεται. Η πληρωμή γίνεται μέσω της Polar (Merchant of Record), που εκδίδει και το παραστατικό.{d?.mode === 'sandbox' ? ' Περιβάλλον δοκιμών: δεν γίνονται πραγματικές χρεώσεις.' : ''}</p>
      </section>

      <Credits />
      <Compare cmp={cmp} setCmp={setCmp} route={route} setRoute={setRoute} />
      <Intelligence />

      {/* Μεθοδολογία */}
      <section className="hx-wrap" style={{ paddingTop: 88 }} aria-labelledby="p-m">
        <div className="hx-panel p-method">
          <div>
            <h2 id="p-m" className="hx-h2">Τι είναι — και τι δεν είναι — μια προσομοιωμένη έρευνα</h2>
            <p style={{ color: T.mut, marginTop: 14, fontSize: 15 }}>{METHOD.synthetic}</p>
            <p style={{ color: T.mut, fontSize: 15, marginTop: 12 }}>{METHOD.simulated}</p>
          </div>
          <div className="hx-card" style={{ padding: 22 }}>
            <p style={{ fontWeight: 700, margin: 0 }}>Περιορισμοί που πρέπει να γνωρίζεις</p>
            <ul className="p-list" style={{ marginTop: 10 }}>{METHOD.limits.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        </div>
      </section>

      {/* Χρήσεις + demo */}
      <section className="hx-wrap" style={{ paddingTop: 88 }} aria-labelledby="p-u">
        <h2 id="p-u" className="hx-h2" style={{ textAlign: 'center' }}>Για ό,τι θέλεις να μάθεις πριν αποφασίσεις</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 22 }}>{USE_CASES.map((x) => <span key={x} className="p-use">{x}</span>)}</div>
        <div className="hx-dark" style={{ marginTop: 40, padding: 'clamp(28px,5vw,48px)', textAlign: 'center' }}>
          <h3 className="hx-h2" style={{ color: '#fff' }}>Δες πώς δουλεύει, πριν αγοράσεις</h3>
          <p style={{ color: '#CFCBC0', maxWidth: 560, margin: '12px auto 0', fontSize: 15 }}>Μια ολοκληρωμένη έρευνα, από το αίτημα μέχρι τις προτεινόμενες ενέργειες. Αποθηκευμένη επίδειξη, χωρίς χρέωση και χωρίς εγγραφή.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 24 }}>
            <a href={hxHref('demo')} className="hx-btn hx-btn-neon">Άνοιξε το demo</a>
            <a href="/simulator/signin?mode=up&next=/simulator" className="hx-btn" style={{ border: '1px solid #4A4845', color: '#fff' }}>Εγγραφή δωρεάν</a>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="hx-wrap" style={{ paddingTop: 88, maxWidth: 820 }} aria-labelledby="p-faq">
        <h2 id="p-faq" className="hx-h2" style={{ textAlign: 'center' }}>Συχνές ερωτήσεις</h2>
        <div style={{ display: 'grid', gap: 10, marginTop: 24 }}>
          {FAQ.map((f) => <details key={f.q} className="hx-card"><summary className="hx-sum" style={{ fontWeight: 600, padding: '16px 20px' }}>{f.q}</summary><p style={{ color: T.mut, margin: '0 20px 16px', fontSize: 15 }}>{f.a}</p></details>)}
        </div>
        <p className="hx-small" style={{ textAlign: 'center', marginTop: 28 }}>{HERO.identity}</p>
      </section>
    </Shell>
  );
}

function PlanCard({ id, period, one, busy, onBuy }: { id: PlanId; period: Period; one: 'upcoming' | 'open' | 'ended'; busy: boolean; onBuy: () => void }) {
  const p = CATALOG[id]; const c = CARDS[id]!; const sub = p.family === 'subscription';
  const pp = sub ? periodPrice(id, period) : null;
  const isOne = id === 'one'; const oneLocked = isOne && one !== 'open';
  return (
    <article className={`hx-card p-card${c.highlight ? ' rec' : ''}${isOne ? ' one' : ''}`} aria-labelledby={`pc-${id}`}>
      <div className="p-card-head">
        <h3 id={`pc-${id}`} className="hx-serif" style={{ fontSize: 26, fontWeight: 600, margin: 0 }}>{p.name}</h3>
        {c.highlight && <Tag tone="neon">Προτεινόμενο</Tag>}
        {isOne && <Tag tone="olive">Εισαγωγική προσφορά</Tag>}
      </div>
      <p className="hx-serif" style={{ fontSize: 19, fontWeight: 600, margin: '10px 0 0', lineHeight: 1.35 }}>{p.message}</p>
      <p style={{ color: T.ink, fontSize: 15, margin: 0, lineHeight: 1.55 }}>{c.value}</p>
      <p className="hx-small" style={{ margin: 0 }}>Για {forWhom(c.ideal)}.</p>

      <div className="p-price">
        {sub && pp ? (
          <>
            <div><span className="hx-serif p-big">{eur(pp.charge)}</span><span className="p-per">{period === 'month' ? ' / μήνα' : period === 'semester' ? ' / 6 μήνες' : ' / έτος'}</span></div>
            <div className="p-price-sub">{period === 'month' ? 'Χρέωση κάθε μήνα' : <>Αντιστοιχεί σε <b>{eur(pp.perMonth, pp.perMonth % 1 ? 2 : 0)}/μήνα</b> · εξοικονομείς <b>{eur(pp.saving)}</b> έναντι μηνιαίας</>}</div>
          </>
        ) : (
          <>
            <div><span className="hx-serif p-big">{eur(p.prices.once ?? 0)}</span><span className="p-per"> εφάπαξ</span></div>
            <div className="p-price-sub">{isOne ? 'Τις πρώτες 90 ημέρες της εμπορικής κυκλοφορίας · μία φορά ανά πελάτη' : 'Ισχύς 30 ημερών · χωρίς ανανέωση'}</div>
          </>
        )}
      </div>

      <p className="hx-label" style={{ margin: 0 }}>Περιλαμβάνει</p>
      <ul className="p-feat">{(HIGHLIGHTS[id] ?? []).map((i) => c.features[i]).filter(Boolean).map((f) => <li key={f.t}>{f.t}</li>)}</ul>
      <div style={{ flex: 1 }} />
      {oneLocked
        ? <button className="hx-btn hx-btn-quiet hx-btn-block" disabled aria-describedby={`pc-${id}-n`}>Διαθέσιμο με την έναρξη κυκλοφορίας</button>
        : <button className={`hx-btn hx-btn-block ${c.highlight ? 'hx-btn-ink' : 'hx-btn-line'}`} onClick={onBuy} disabled={busy} aria-busy={busy}>{busy ? 'Μεταφορά στην πληρωμή…' : c.cta}</button>}
      {oneLocked && <p id={`pc-${id}-n`} className="hx-small" style={{ margin: '8px 0 0', textAlign: 'center' }}>Ενεργοποιείται αυτόματα την πρώτη ημέρα της εμπορικής κυκλοφορίας.</p>}
      <p className="hx-small" style={{ margin: '10px 0 0', textAlign: 'center' }}>{sub ? `Ανανεώνεται ${period === 'month' ? 'κάθε μήνα' : period === 'semester' ? 'κάθε 6 μήνες' : 'κάθε χρόνο'} · ακύρωση όποτε θέλεις` : 'Μία πληρωμή · δεν δημιουργείται συνδρομή'}</p>
      <details className="p-more">
        <summary className="hx-sum">Όλες οι παροχές και οι όροι</summary>
        <div style={{ paddingTop: 10 }}>
          <ul className="p-list">{c.features.map((f) => <li key={f.t} style={f.available === false ? { color: T.mut } : undefined}>{f.t}</li>)}</ul>
          {c.excludes && <p className="hx-small" style={{ marginTop: 10 }}>{c.excludes}</p>}
          <p className="hx-small" style={{ marginTop: 10 }}><b style={{ color: T.ink }}>Ιδανικό για:</b> {c.ideal.join(', ')}.</p>
          <p className="hx-small" style={{ marginTop: 10 }}>{sub
            ? `Ανανεώνεται αυτόματα ${period === 'month' ? 'κάθε μήνα' : period === 'semester' ? 'κάθε 6 μήνες' : 'κάθε χρόνο'}. Τα ${p.credits_month} credits δίνονται κάθε μήνα και δεν μεταφέρονται στον επόμενο. Ακυρώνεις όποτε θέλεις — η πρόσβαση μένει έως το τέλος της περιόδου που πλήρωσες.`
            : 'Ισχύς 30 ημέρες από την αγορά. Χωρίς αυτόματη ανανέωση. Οι ολοκληρωμένες έρευνες μένουν στο Studio για 12 μήνες.'}</p>
        </div>
      </details>
    </article>
  );
}

function EnterpriseCard({ onBuy }: { onBuy: () => void }) {
  const c = CARDS.enterprise!; const p = CATALOG.enterprise;
  return (
    <article className="hx-dark p-ent" aria-labelledby="pc-enterprise">
      <div>
        <h3 id="pc-enterprise" className="hx-serif" style={{ fontSize: 26, fontWeight: 600, margin: 0, color: '#fff' }}>{p.name}</h3>
        <p className="hx-serif" style={{ fontSize: 18, margin: '8px 0 0', color: '#fff' }}>{p.message}</p>
        <p style={{ color: '#CFCBC0', margin: '10px 0 0', fontSize: 15, maxWidth: 560 }}>{c.value}</p>
        <p style={{ color: '#9D988D', margin: '10px 0 0', fontSize: 13 }}>Για {c.ideal.slice(0, 4).map(lc).join(', ')} και κάθε οργανισμό με ανάλογες ανάγκες.</p>
      </div>
      <div>
        <ul className="p-feat dark">{c.features.slice(0, 6).map((f) => <li key={f.t}>{f.t}</li>)}</ul>
        <p style={{ color: '#9D988D', fontSize: 12.5, margin: '8px 0 16px' }}>{c.features[6]?.t}</p>
        <button className="hx-btn hx-btn-neon" onClick={onBuy}>{c.cta}</button>
        <span style={{ color: '#CFCBC0', fontSize: 13, marginLeft: 12 }}>Τιμή κατόπιν συμφωνίας</span>
      </div>
    </article>
  );
}

function Credits() {
  const [plan, setPlan] = useState<PlanId>('pro');
  const mixes = useMemo(() => creditMixes(plan), [plan]);
  const types = ['basic', 'plus', 'deep', 'strategic'] as const;
  return (
    <section className="hx-wrap" style={{ paddingTop: 88 }} aria-labelledby="p-cr">
      <div style={{ maxWidth: 720 }}>
        <h2 id="p-cr" className="hx-h2">Πώς λειτουργούν τα credits</h2>
        <p className="hx-lead" style={{ marginTop: 12 }}>Στις συνδρομές, κάθε έρευνα κοστίζει credits ανάλογα με το μέγεθός της. Τα μοιράζεις όπως θέλεις, στους τύπους έρευνας που περιλαμβάνει το πακέτο σου.</p>
      </div>
      <div className="p-types">
        {types.map((t) => (
          <div key={t} className="hx-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: TYPE_TONE[t] }} /><span style={{ fontWeight: 700 }}>{RESEARCH_TYPES[t].label}</span></div>
            <p className="hx-serif" style={{ fontSize: 34, fontWeight: 700, margin: '10px 0 0', lineHeight: 1 }}>{RESEARCH_TYPES[t].credits}<span style={{ fontSize: 15, fontWeight: 500, color: T.mut, fontFamily: 'system-ui, -apple-system, sans-serif' }}> {RESEARCH_TYPES[t].credits === 1 ? 'credit' : 'credits'}</span></p>
            <p className="hx-small" style={{ margin: '8px 0 0' }}>Έως {RESEARCH_TYPES[t].max_q} ερωτήσεις · {RESEARCH_TYPES[t].max_n.toLocaleString('el-GR')} προφίλ</p>
          </div>
        ))}
      </div>
      <div className="hx-panel" style={{ marginTop: 20, padding: 'clamp(20px,4vw,36px)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div><p className="hx-h3">Τι μπορείς να κάνεις σε έναν μήνα</p><p className="hx-small" style={{ marginTop: 4 }}>Με τα {CATALOG[plan].credits_month} credits του {CATALOG[plan].name} — ενδεικτικοί συνδυασμοί, υπολογισμένοι από τους κανόνες του πακέτου.</p></div>
          <div className="hx-seg" role="group" aria-label="Πακέτο για τα παραδείγματα">
            {(['starter', 'pro', 'business'] as PlanId[]).map((k) => <button key={k} type="button" aria-pressed={plan === k} onClick={() => setPlan(k)}>{CATALOG[k].name}</button>)}
          </div>
        </div>
        <div style={{ display: 'grid', gap: 18, marginTop: 22 }}>
          {mixes.map((m, i) => (
            <div key={i}>
              <p style={{ margin: '0 0 8px', fontWeight: 600, fontSize: 15 }}>{m.parts.map((x) => `${x.count} ${TYPE_LABEL[x.type]}`).join(' + ')}</p>
              <div className="p-stack" role="img" aria-label={`${m.parts.map((x) => `${x.count} ${TYPE_LABEL[x.type]} (${x.credits} credits)`).join(', ')} — σύνολο ${m.total} credits`}>
                {m.parts.map((x) => <span key={x.type} style={{ width: `${(x.credits / m.total) * 100}%`, background: TYPE_TONE[x.type] }} title={`${x.count} ${TYPE_LABEL[x.type]} = ${x.credits} credits`} />)}
              </div>
              <p className="hx-small" style={{ margin: '6px 0 0' }}>{m.parts.map((x) => `${x.credits} credits σε ${TYPE_LABEL[x.type]}`).join(' · ')} = {m.total}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="p-rules">
        {[CREDITS_EXPLAINER[2], CREDITS_EXPLAINER[3], CREDITS_EXPLAINER[4], CREDITS_EXPLAINER[5]].map((x) => <p key={x} className="hx-small" style={{ fontSize: 14, margin: 0 }}>{x}</p>)}
      </div>
    </section>
  );
}

function Mark({ v }: { v: string | boolean }) {
  if (v === true) return <span aria-label="Περιλαμβάνεται" style={{ fontWeight: 800, color: T.olive }}>✓</span>;
  if (v === false) return <span aria-label="Δεν περιλαμβάνεται" style={{ color: '#B9B3A6' }}>—</span>;
  return <span>{v}</span>;
}
function Compare({ cmp, setCmp, route, setRoute }: { cmp: [PlanId, PlanId]; setCmp: (c: [PlanId, PlanId]) => void; route: Route; setRoute: (r: Route) => void }) {
  const ids = route === 'prepaid' ? PREPAID_IDS : SUB_IDS;
  const head = (id: PlanId) => (CATALOG[id].family === 'prepaid' ? eur(CATALOG[id].prices.once ?? 0) : CATALOG[id].prices.month ? `${eur(CATALOG[id].prices.month!)}/μήνα` : 'Κατόπιν συμφωνίας');
  return (
    <section className="hx-wrap" style={{ paddingTop: 88 }} aria-labelledby="p-cmp">
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div><h2 id="p-cmp" className="hx-h2">Σύγκριση πακέτων</h2><p className="hx-small" style={{ marginTop: 6, fontSize: 14 }}>Όλες οι παροχές, οργανωμένες ανά κατηγορία.</p></div>
        <div className="hx-seg" role="group" aria-label="Ομάδα πακέτων">
          <button type="button" aria-pressed={route === 'prepaid'} onClick={() => setRoute('prepaid')}>Χωρίς συνδρομή</button>
          <button type="button" aria-pressed={route === 'subscription'} onClick={() => setRoute('subscription')}>Συνδρομές</button>
        </div>
      </div>
      {/* Υπολογιστής / tablet: πλήρης πίνακας */}
      <div className="p-cmp-wide hx-card" style={{ marginTop: 20, overflow: 'hidden' }}>
        <div className="hx-scroll">
          <table className="hx-table p-table">
            <thead><tr><th scope="col" style={{ width: '30%' }}><span className="hx-sr">Παροχή</span></th>{ids.map((id) => <th key={id} scope="col"><span className="hx-serif" style={{ fontSize: 18, color: T.ink, fontWeight: 600 }}>{CATALOG[id].name}</span><br /><span style={{ fontWeight: 500 }}>{head(id)}</span></th>)}</tr></thead>
            {COMPARE.map((g) => (
              <tbody key={g.title}>
                <tr className="p-grp"><th colSpan={ids.length + 1} scope="colgroup">{g.title}</th></tr>
                {g.rows.map((r) => <tr key={r.label}><th scope="row">{r.label}{r.note && <span className="hx-small" style={{ display: 'block' }}>{r.note}</span>}</th>{ids.map((id) => <td key={id}><Mark v={r.get(id)} /></td>)}</tr>)}
              </tbody>
            ))}
          </table>
        </div>
      </div>
      {/* Κινητό: σύγκριση δύο πακέτων δίπλα-δίπλα */}
      <div className="p-cmp-narrow" style={{ marginTop: 18 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {[0, 1].map((i) => (
            <label key={i} style={{ display: 'grid', gap: 4 }}><span className="hx-label">{i === 0 ? 'Πακέτο Α' : 'Πακέτο Β'}</span>
              <select className="hx-input" value={cmp[i]} onChange={(e) => { const n = [...cmp] as [PlanId, PlanId]; n[i] = e.target.value as PlanId; setCmp(n); }}>{ids.map((id) => <option key={id} value={id}>{CATALOG[id].name}</option>)}</select>
            </label>
          ))}
        </div>
        {COMPARE.map((g) => (
          <details key={g.title} className="hx-card" style={{ marginTop: 10 }} open={g.title === COMPARE[0].title}>
            <summary className="hx-sum" style={{ fontWeight: 700, padding: '14px 16px' }}>{g.title}</summary>
            <dl style={{ margin: '0 16px 6px' }}>
              {g.rows.map((r) => (
                <div key={r.label} style={{ borderTop: `1px solid ${T.line}`, padding: '10px 0' }}>
                  <dt style={{ fontSize: 13, color: T.mut, fontWeight: 600 }}>{r.label}</dt>
                  <dd style={{ margin: '6px 0 0', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 14 }}>{cmp.map((id, i) => <span key={i}><Mark v={r.get(id)} /></span>)}</dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </div>
    </section>
  );
}

function Intelligence() {
  const Q = ['Τι δείχνει η έρευνα;', 'Τι σημαίνουν τα ευρήματα;', 'Τι θα μπορούσα να κάνω;', 'Πώς συνδυάζω πληροφορίες για την επόμενη απόφαση;'];
  const names = ['Αποτελέσματα', ...INTELLIGENCE.map((x) => x.name)];
  const texts = ['Γραφήματα, ανάλυση ανά ηλικία και φύλο, και για κάθε απάντηση το αν στηρίζεται σε μέτρηση ή σε εκτίμηση.', ...INTELLIGENCE.map((x) => x.text)];
  // Οι συγκριτικές αναλύσεις μοιράζονται το «τι θα μπορούσα να κάνω» με τον Advisor· η κλίμακα των 4 ερωτημάτων ακολουθεί την προδιαγραφή
  const rows = [0, 1, 2, 4].map((i, k) => ({ q: Q[k], name: names[i], text: texts[i] }));
  return (
    <section className="hx-wrap" style={{ paddingTop: 88 }} aria-labelledby="p-int">
      <div style={{ maxWidth: 720 }}>
        <h2 id="p-int" className="hx-h2">Hyperadar Intelligence</h2>
        <p className="hx-lead" style={{ marginTop: 12 }}>Από τα νούμερα στην απόφαση. Κάθε επίπεδο απαντά σε διαφορετική ερώτηση — και κάθε συμπέρασμα παραπέμπει στα ποσοστά από τα οποία προκύπτει.</p>
      </div>
      <ol className="p-ladder">
        {rows.map((r, i) => (
          <li key={r.name} className="hx-card">
            <span className="p-step" aria-hidden>{i + 1}</span>
            <div><p className="hx-serif" style={{ fontSize: 19, fontWeight: 600, margin: 0 }}>{r.q}</p><p style={{ fontWeight: 700, fontSize: 14, margin: '6px 0 0' }}>{r.name}</p><p className="hx-small" style={{ fontSize: 14, margin: '4px 0 0' }}>{r.text}</p></div>
          </li>
        ))}
      </ol>
      <p className="hx-small" style={{ marginTop: 12 }}>{INTELLIGENCE[2].name}: {INTELLIGENCE[2].text} <a href={`${hxHref('demo')}#intelligence`} style={{ fontWeight: 700, color: T.ink, textDecoration: 'underline', textUnderlineOffset: 4 }}>Δες πραγματικά παραδείγματα στο demo</a></p>
    </section>
  );
}

const PCSS = `
.p-routes{display:grid;gap:16px;grid-template-columns:1fr}
@media(min-width:820px){.p-routes{grid-template-columns:1fr 1fr}}
.p-route{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:10px;padding:26px 26px 24px;border-radius:24px;background:${T.panel};border:2px solid transparent;transition:border-color .15s,transform .15s;min-width:0}
.p-route.dark{background:${T.black};color:#fff}
.p-route:hover{border-color:#CFC8BA}
.p-route.dark:hover{border-color:#4A4845}
.p-route.sel{border-color:${T.black}}
.p-route.dark.sel{border-color:${T.neon}}
.p-route:focus-visible{outline:2px solid ${T.black};outline-offset:4px}
.p-route-top{display:flex;justify-content:space-between;align-items:center}
.p-check{width:28px;height:28px;border-radius:99px;display:flex;align-items:center;justify-content:center;font-weight:800;border:1px solid ${T.line};background:#fff;color:${T.black}}
.p-route.sel .p-check{background:${T.black};color:${T.neon};border-color:${T.black}}
.p-route.dark .p-check{background:transparent;border-color:#4A4845}
.p-route.dark.sel .p-check{background:${T.neon};color:${T.black};border-color:${T.neon}}
.p-route-title{font-size:clamp(24px,2.6vw,30px);font-weight:600;line-height:1.2}
.p-route-text{font-size:15.5px;color:${T.mut}}
.p-route.dark .p-route-text{color:#CFCBC0}
.p-route-how{font-size:14px;border-top:1px solid rgba(0,0,0,.08);padding-top:10px;color:${T.ink}}
.p-route.dark .p-route-how{border-top-color:#3A3935;color:#E6E2D8}
.p-route-from{font-weight:700;font-size:15px}
.p-cards{display:grid;gap:16px;grid-template-columns:1fr}
@media(min-width:700px){.p-cards{grid-template-columns:1fr 1fr}}
@media(min-width:1100px){.p-cards.n4{grid-template-columns:repeat(4,1fr)}.p-cards.n3{grid-template-columns:repeat(3,1fr)}}
.p-card{display:flex;flex-direction:column;gap:14px;padding:24px 22px 18px;position:relative;min-width:0}
.p-card.rec{border:2px solid ${T.black};box-shadow:0 18px 40px -28px rgba(20,20,19,.45)}
.p-card.one{background:linear-gradient(180deg,${T.oliveBg} 0,#fff 140px)}
.p-card-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.p-price{border-top:1px solid ${T.line};border-bottom:1px solid ${T.line};padding:14px 0}
.p-big{font-size:40px;font-weight:700;letter-spacing:-.02em;line-height:1}
.p-per{color:${T.mut};font-size:15px;font-weight:600}
.p-price-sub{font-size:13px;color:${T.mut};margin-top:8px;line-height:1.45}
.p-price-sub b{color:${T.ink}}
.p-feat{list-style:none;padding:0;margin:0;display:grid;gap:8px;font-size:14.5px}
.p-feat li{position:relative;padding-left:22px;line-height:1.45}
.p-feat li:before{content:"";position:absolute;left:2px;top:.5em;width:10px;height:6px;border-left:2px solid ${T.olive};border-bottom:2px solid ${T.olive};transform:rotate(-45deg)}
.p-feat.dark li{color:#E6E2D8}
.p-feat.dark li:before{border-color:${T.neon}}
.p-intel{font-size:13.5px;font-weight:600;margin:0;color:${T.ink}}
.p-intel span{color:${T.olive};font-size:10px;vertical-align:2px}
.p-more{border-top:1px solid ${T.line};padding-top:10px;font-size:14px}
.p-more summary{font-weight:600;font-size:14px;color:${T.ink};padding:8px 0}
.p-list{margin:0;padding-left:18px;display:grid;gap:6px;font-size:14px;list-style:disc}
.p-ent{margin-top:16px;padding:clamp(24px,4vw,36px);display:grid;gap:24px;grid-template-columns:1fr}
@media(min-width:900px){.p-ent{grid-template-columns:1.1fr 1fr;align-items:center}}
.p-types{display:grid;gap:12px;grid-template-columns:repeat(2,1fr);margin-top:26px}
@media(min-width:900px){.p-types{grid-template-columns:repeat(4,1fr)}}
.p-stack{display:flex;height:16px;border-radius:99px;overflow:hidden;background:${T.track};gap:2px}
.p-stack span{display:block;height:100%}
.p-rules{display:grid;gap:14px;grid-template-columns:1fr;margin-top:20px}
@media(min-width:800px){.p-rules{grid-template-columns:1fr 1fr}}
.p-rules p{padding-left:14px;border-left:2px solid ${T.line}}
.p-cmp-wide{display:none}
@media(min-width:760px){.p-cmp-wide{display:block}.p-cmp-narrow{display:none}}
.p-table thead th{background:#fff;vertical-align:bottom;padding-top:18px}
.p-table tbody th{font-size:14px}
.p-table td{font-size:14px}
.p-table .p-grp th{background:${T.panel};font-family:${SERIF};font-weight:600;font-size:16px;color:${T.ink};padding:12px 14px}
.p-table tbody tr:not(.p-grp):hover td,.p-table tbody tr:not(.p-grp):hover th{background:#FDFBF7}
.p-ladder{list-style:none;padding:0;margin:26px 0 0;display:grid;gap:12px;grid-template-columns:1fr}
@media(min-width:900px){.p-ladder{grid-template-columns:repeat(4,1fr)}}
.p-ladder li{padding:20px;display:flex;flex-direction:column;gap:14px}
.p-step{width:30px;height:30px;border-radius:99px;background:${T.black};color:${T.neon};font-weight:800;display:flex;align-items:center;justify-content:center;font-size:14px}
.p-method{padding:clamp(24px,4vw,44px);display:grid;gap:24px;grid-template-columns:1fr}
@media(min-width:900px){.p-method{grid-template-columns:1.2fr 1fr;align-items:start}}
.p-use{background:#fff;border:1px solid ${T.line};border-radius:999px;padding:8px 16px;font-size:14px}
`;
