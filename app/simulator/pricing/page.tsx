'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { checkoutWithStripe } from '@/utils/stripe/server';
import { getStripe } from '@/utils/stripe/client';

// Hyperadar — Τιμές: Starter 99 · Pro 290 · Custom, με μήνα / 6μηνο (−30%) / έτος (−40%)
const NEON = '#D9F21C';
const INK = '#1F1E1B';
const MUT = '#6B675F';
const LINE = '#E8E3D9';
const SERIF = 'Literata, Georgia, serif';

type Period = 'month' | 'quarter' | 'semester' | 'year';
// ΜΟΝΟ ό,τι υπάρχει πραγματικά στο προϊόν. Οι νέες δυνατότητες σημαδεύονται με «★».
const FEATURES: Record<string, string[]> = {
  starter: ['30 έρευνες τον μήνα', '1 χρήστης', 'Δείγμα έως 1.000 προφίλ', 'Ερωτηματολόγιο 10 ερωτήσεων, επεξεργάσιμο', 'Γραφήματα ανά ερώτηση & PDF', 'Συνθετική Persona (5 μηνύματα)', '★ Έξτρα έρευνες όποτε χρειαστείς'],
  pro: ['100 έρευνες τον μήνα', 'Δείγμα έως 2.000 προφίλ', 'Όλα του Starter', '★ Σύγκριση εκδοχών (A/B): 2–4 εκδοχές στο ίδιο δείγμα', '★ Λήψη αποτελεσμάτων σε CSV (ανοίγει στο Excel)', 'Βαθιά έρευνα: το δικό σου ερωτηματολόγιο, έως 50 ερωτήσεις (3 πιστώσεις)', 'Συμβουλή Hyperadar σε βάθος', 'Αναλυτικά διαγράμματα: χοάνη, heatmap, χάρτης ανταγωνισμού, radar', 'Απεριόριστες Personas & κουβέντα', '★ Έξτρα έρευνες όποτε χρειαστείς'],
  custom: ['Όλα του Pro', 'Όγκος ερευνών κατά συμφωνία', 'Δείγμα έως 5.000 προφίλ', 'Σύμβαση & τιμολόγηση για εταιρείες', 'Προτεραιότητα υποστήριξης', 'Ειδικές ανάγκες (π.χ. λογότυπο, σύνδεση με τα συστήματά σας) — τις συζητάμε']
};
const BASE: Record<string, number> = { starter: 99, pro: 290 };
// Προσφορά λανσαρίσματος: 3 μήνες. Μετά, κανονικές εκπτώσεις.
const LAUNCH_UNTIL = new Date('2027-03-05T23:59:59+02:00');
const LAUNCH = Date.now() <= LAUNCH_UNTIL.getTime();
const DISC = LAUNCH ? { semester: 0.7, year: 0.6, semLabel: '−30%', yearLabel: '−40%' } : { semester: 0.85, year: 0.8, semLabel: '−15%', yearLabel: '−20%' };

export default function HyperadarPricing() {
  const router = useRouter();
  const [period, setPeriod] = useState<Period>('month');
  const [plans, setPlans] = useState<any>(null);
  const [polar, setPolar] = useState<{ enabled: boolean; packages: any[]; extras?: { surveys: number; amount: number }[] } | null>(null);
  const [me, setMe] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    fetch('/api/hyperadar/polar', { cache: 'no-store' }).then((r) => r.json()).then(setPolar).catch(() => setPolar({ enabled: false, packages: [] }));
    fetch('/api/hyperadar/plans', { cache: 'no-store' }).then((r) => r.json()).then((d) => setPlans(d.plans ?? {})).catch(() => setPlans({}));
    fetch('/api/hyperadar/survey', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'me' }) })
      .then((r) => r.json()).then((d) => setMe(d.me)).catch(() => {});
  }, []);

  const usePolar = Boolean(polar?.enabled);
  const perMonth = (plan: string) => {
    const b = BASE[plan];
    return period === 'month' || period === 'quarter' ? b : period === 'semester' ? Math.round(b * DISC.semester) : Math.round(b * DISC.year);
  };
  const total = (plan: string) => {
    const b = BASE[plan];
    return period === 'month' ? b : period === 'quarter' ? b * 3 : period === 'semester' ? Math.round(b * 6 * DISC.semester) : Math.round(b * 12 * DISC.year);
  };
  const priceKey = (): string => (period === 'month' || period === 'quarter' ? period : LAUNCH ? period : `${period}_std`);
  const untilTxt = me?.plan_until ? new Date(me.plan_until).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';

  const buy = async (plan: string) => {
    if (plan === 'custom') { window.location.href = 'mailto:info@viewscope.gr?subject=Hyperadar%20Custom'; return; }
    setErr('');
    if (!me?.logged_in) { router.push(`/simulator/signin?next=${encodeURIComponent('/simulator/pricing')}`); return; }
    if (usePolar) {
      setBusy(plan);
      try {
        const r = await fetch('/api/hyperadar/polar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'checkout', plan, period: priceKey() }) });
        const d = await r.json();
        if (d.ok && d.url) { window.location.href = d.url; return; }
        setErr(d.message || 'Δεν άνοιξε η πληρωμή — δοκίμασε ξανά.');
      } catch { setErr('Δεν άνοιξε η πληρωμή — δοκίμασε ξανά.'); }
      setBusy('');
      return;
    }
    const price = plans?.[plan]?.[priceKey()];
    if (!price) { setErr('Το πακέτο δεν είναι ακόμη διαθέσιμο για αγορά — δοκίμασε σε λίγο.'); return; }
    setBusy(plan);
    try {
      const { errorRedirect, sessionId } = await checkoutWithStripe(price, '/simulator');
      if (errorRedirect) { router.push(errorRedirect); return; }
      if (!sessionId) { setErr('Δεν άνοιξε η πληρωμή — δοκίμασε ξανά.'); return; }
      const stripe = await getStripe();
      await stripe?.redirectToCheckout({ sessionId });
    } catch {
      setErr('Δεν άνοιξε η πληρωμή — δοκίμασε ξανά.');
    } finally { setBusy(''); }
  };

  const buyExtra = async (surveys: number) => {
    setErr('');
    if (!me?.logged_in) { router.push(`/simulator/signin?next=${encodeURIComponent('/simulator/pricing#extra')}`); return; }
    if (!me?.features?.extras) { setErr('Οι έξτρα έρευνες προστίθενται σε πακέτο Starter ή Pro — διάλεξε πρώτα πακέτο.'); return; }
    setBusy('x' + surveys);
    try {
      const r = await fetch('/api/hyperadar/polar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'extra', surveys }) });
      const d = await r.json();
      if (d.ok && d.url) { window.location.href = d.url; return; }
      setErr(d.message || 'Δεν άνοιξε η πληρωμή — δοκίμασε ξανά.');
    } catch { setErr('Δεν άνοιξε η πληρωμή — δοκίμασε ξανά.'); }
    setBusy('');
  };
  const extras = polar?.extras ?? [];

  const Card = ({ plan, title, tag, dark }: { plan: string; title: string; tag?: string; dark?: boolean }) => (
    <div className="flex flex-col rounded-3xl border p-7" style={dark ? { background: '#141413', color: '#fff', borderColor: '#141413' } : { background: '#fff', borderColor: LINE }}>
      <div className="flex items-center justify-between">
        <h3 className="text-xl font-semibold" style={{ fontFamily: SERIF }}>{title}</h3>
        {tag && <span className="rounded-full px-2.5 py-1 text-[11px] font-bold" style={{ background: NEON, color: '#141413' }}>{tag}</span>}
      </div>
      {plan !== 'custom' ? (
        <>
          <p className="mt-4 text-4xl font-bold" style={{ fontFamily: SERIF }}>{perMonth(plan)}€<span className="text-base font-normal" style={{ color: dark ? '#CFCBC0' : MUT }}> /μήνα</span></p>
          <p className="text-xs" style={{ color: dark ? '#CFCBC0' : MUT }}>
            {usePolar
              ? (period === 'month' ? 'εφάπαξ · 1 μήνας' : period === 'quarter' ? `${total(plan)}€ εφάπαξ · 3 μήνες` : period === 'semester' ? `${total(plan)}€ εφάπαξ · 6 μήνες · ${DISC.semLabel}` : `${total(plan)}€ εφάπαξ · 12 μήνες · ${DISC.yearLabel}`)
              : (period === 'month' ? 'χρέωση κάθε μήνα' : period === 'semester' ? `${total(plan)}€ ανά 6μηνο · ${DISC.semLabel}` : `${total(plan)}€ τον χρόνο · ${DISC.yearLabel}`)}
          </p>
        </>
      ) : (
        <p className="mt-4 text-2xl font-bold" style={{ fontFamily: SERIF }}>Μίλα μαζί μας</p>
      )}
      <ul className="mt-5 flex flex-1 flex-col gap-2 text-sm">
        {FEATURES[plan].map((f) => f.startsWith('★ ')
          ? <li key={f}>✓ {f.slice(2)} <span className="ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold align-middle" style={{ background: NEON, color: '#141413' }}>ΝΕΟ</span></li>
          : <li key={f}>✓ {f}</li>)}
      </ul>
      <button onClick={() => buy(plan)} disabled={busy === plan}
        className="mt-6 rounded-xl py-3 text-sm font-bold disabled:opacity-60"
        style={dark ? { background: NEON, color: '#141413' } : { background: '#141413', color: NEON }}>
        {busy === plan ? 'Άνοιγμα πληρωμής…' : plan === 'custom' ? 'Επικοινωνία →' : `Επιλογή ${title} →`}
      </button>
    </div>
  );

  return (
    <main className="min-h-screen px-6 py-12" style={{ background: '#FAF7F2', color: INK }}>
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center gap-2">
          <a href="/hyperadar" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg text-lg font-black" style={{ background: NEON, color: '#141413' }}>h</span>
            <span className="text-lg font-bold tracking-tight">hyperadar</span>
          </a>
          <a href="/simulator" className="ml-auto text-sm font-semibold underline" style={{ color: MUT }}>Στο Studio →</a>
        </div>
        <h1 className="mt-10 text-center text-4xl font-semibold" style={{ fontFamily: SERIF }}>Διάλεξε πακέτο</h1>
        <p className="mt-2 text-center text-sm" style={{ color: MUT }}>Ξεκίνα δωρεάν. Μετά, ό,τι σου ταιριάζει.</p>

        {/* Δωρεάν: να φαίνεται καθαρά πόσα δίνουμε */}
        <div className="mx-auto mt-6 flex max-w-4xl flex-wrap items-center gap-x-6 gap-y-3 rounded-3xl border bg-white px-6 py-5" style={{ borderColor: LINE }}>
          <div className="min-w-[200px] flex-1">
            <p className="text-[11px] font-bold tracking-wide" style={{ color: MUT }}>ΔΩΡΕΑΝ · ΧΩΡΙΣ ΚΑΡΤΑ</p>
            <p className="mt-1 text-lg font-semibold" style={{ fontFamily: SERIF }}>4 ολόκληρες έρευνες, έως 100 ερωτώμενοι η καθεμία</p>
            <p className="mt-1 text-sm" style={{ color: MUT }}>Ερωτηματολόγιο έως 10 ερωτήσεων, γραφήματα, PDF και συνθετικές Personas. Η <b style={{ color: INK }}>πρώτη</b> τρέχει με όλα τα Pro: σύγκριση εκδοχών, CSV, συμβουλή σε βάθος, αναλυτικά διαγράμματα.</p>
          </div>
          {me?.logged_in
            ? <a href="/simulator" className="rounded-xl border px-5 py-3 text-sm font-bold" style={{ borderColor: '#141413', color: INK }}>Στο Studio →</a>
            : <a href="/simulator/signin?mode=up&next=/simulator" className="rounded-xl px-5 py-3 text-sm font-bold" style={{ background: '#141413', color: NEON }}>Ξεκίνα δωρεάν →</a>}
        </div>

        <div className="mx-auto mt-6 flex w-fit rounded-full border p-1" style={{ borderColor: LINE, background: '#fff' }}>
          {([['month', 'Μήνας'], ...(usePolar ? [['quarter', '3 μήνες']] : []), ['semester', `6μηνο · ${DISC.semLabel}`], ['year', `Έτος · ${DISC.yearLabel}`]] as [Period, string][]).map(([k, l]) => (
            <button key={k} onClick={() => setPeriod(k)} className="rounded-full px-4 py-1.5 text-sm font-semibold"
              style={period === k ? { background: '#141413', color: NEON } : { color: INK }}>{l}</button>
          ))}
        </div>

        {LAUNCH && (
          <p className="mt-4 text-center text-xs" style={{ color: MUT }}>
            <b className="tracking-wide" style={{ color: INK }}>Early Access Pricing</b> — Προνομιακή τιμολόγηση για τους πρώτους συνδρομητές του Hyperadar, έως 5 Μαρτίου 2027.
          </p>
        )}
        {untilTxt && (
          <p className="mt-3 text-center text-sm font-semibold">Το πακέτο σου ({me.plan_label}) ισχύει έως {untilTxt}. Ό,τι αγοράσεις τώρα προστίθεται στο τέλος.</p>
        )}
        {err && <p className="mt-4 text-center text-sm" style={{ color: '#8A3B3B' }}>{err}</p>}

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          <Card plan="starter" title="Starter" />
          <Card plan="pro" title="Pro" tag="ΔΗΜΟΦΙΛΕΣ" dark />
          <Card plan="custom" title="Custom" />
        </div>
        {/* Έξτρα έρευνες χωρίς αλλαγή πακέτου */}
        <div id="extra" className="mx-auto mt-10 max-w-4xl rounded-3xl border bg-white p-6" style={{ borderColor: LINE }}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-semibold" style={{ fontFamily: SERIF }}>Τελείωσαν οι έρευνες του μήνα; Πάρε έξτρα.</h2>
            {me?.extra > 0 && <span className="text-sm font-semibold">Έχεις {me.extra} έξτρα έρευνες</span>}
          </div>
          <p className="mt-1 text-sm" style={{ color: MUT }}>Για Starter και Pro. Χωρίς αλλαγή πακέτου, εφάπαξ πληρωμή. Οι έξτρα έρευνες δεν χάνονται με τη μηνιαία ανανέωση — ξοδεύονται μόνο όταν τελειώσουν οι μηνιαίες.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(extras.length ? extras : [{ surveys: 10, amount: 39 }, { surveys: 25, amount: 89 }]).map((x) => (
              <div key={x.surveys} className="flex items-center justify-between gap-3 rounded-2xl border px-5 py-4" style={{ borderColor: LINE, background: '#FDFCFA' }}>
                <div>
                  <p className="text-lg font-bold" style={{ fontFamily: SERIF }}>+{x.surveys} έρευνες</p>
                  <p className="text-xs" style={{ color: MUT }}>{x.amount}€ εφάπαξ · {(x.amount / x.surveys).toFixed(2).replace('.', ',')}€ ανά έρευνα</p>
                </div>
                <button onClick={() => buyExtra(x.surveys)} disabled={!extras.length || busy === 'x' + x.surveys}
                  className="rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50" style={{ background: '#141413', color: NEON }}>
                  {!extras.length ? 'Σύντομα' : busy === 'x' + x.surveys ? 'Άνοιγμα…' : 'Αγορά →'}
                </button>
              </div>
            ))}
          </div>
        </div>

        <p className="mt-8 text-center text-xs" style={{ color: MUT }}>{usePolar ? 'Εφάπαξ πληρωμή — καμία αυτόματη χρέωση · Ο ΦΠΑ υπολογίζεται στην πληρωμή' : 'Τιμές χωρίς ΦΠΑ · Ακύρωση όποτε θέλεις'} · Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών</p>
        <p className="mt-4 text-center text-xs" style={{ color: MUT }}>
          Ένα προϊόν της <a href="https://viewscope.gr/omada" target="_blank" rel="noreferrer" className="font-semibold underline">Viewscope</a> · Ερωτήσεις ή Custom πακέτο: <a href="mailto:info@viewscope.gr" className="font-semibold underline">info@viewscope.gr</a>
        </p>
      </div>
    </main>
  );
}
