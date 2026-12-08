import type { Metadata } from 'next';
import HeroVideo from './HeroVideo';
import { publicMode, studioMode } from '@/lib/hyperadar/publicRoutes';

// HYPERADAR 2027 (Final Release Preparation): με κλειστά flags η αρχική είναι ΑΚΡΙΒΩΣ η σημερινή.
// Στάδιο Α (PUB): σύνδεσμοι προς /pricing και /demo, ουδέτερη περιγραφή χωρίς τα όρια των παλιών πακέτων.
// Στάδιο Β (STU): χωρίς την υπόσχεση «4 δωρεάν έρευνες» — οι νέοι λογαριασμοί μετά το λανσάρισμα ξεκινούν από το δωρεάν demo.
const PUB = publicMode();
const STU = PUB && studioMode();
const EXAMPLE = PUB ? '/demo' : '/simulator?example=1';
const SIGNUP_LABEL = STU ? 'Εγγραφή δωρεάν' : 'Εγγραφή — 4 δωρεάν έρευνες';

// Hyperadar — Αρχική (από τη μακέτα «Landing»): hero, πώς δουλεύει, χρήσεις, δεδομένα, FAQ, CTA
const OG_TITLE = 'Hyperadar — Ρώτησε το κοινό σου. Πάρε απαντήσεις σε δευτερόλεπτα.';
const OG_DESC = 'Συνθετικές έρευνες για την ελληνική αγορά, γειωμένες σε 74.503 πραγματικούς Έλληνες ερωτώμενους.';

// Προεπισκόπηση link (Viber, Facebook, LinkedIn): δικά του στοιχεία, όχι του προτύπου
export const metadata: Metadata = {
  metadataBase: new URL('https://hyperadar.eu'),
  title: OG_TITLE,
  description: OG_DESC,
  openGraph: {
    type: 'website',
    siteName: 'Hyperadar',
    locale: 'el_GR',
    url: 'https://hyperadar.eu/',
    title: OG_TITLE,
    description: OG_DESC
  },
  twitter: { card: 'summary_large_image', title: OG_TITLE, description: OG_DESC },
  ...(PUB ? { alternates: { canonical: 'https://hyperadar.eu/' } } : {})
};

const NEON = '#D9F21C';
const INK = '#1F1E1B';
const MUT = '#6B675F';
const LINE = '#E8E3D9';
const SERIF = 'Literata, Georgia, serif';

export default function HyperadarLanding() {
  return (
    <main className="min-h-screen" style={{ background: '#FAF7F2', color: INK }}>
      {/* Μπάρα */}
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
        <a href="/hyperadar" className="flex shrink-0 items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg text-lg font-black" style={{ background: NEON, color: '#141413' }}>h</span>
          <span className="text-lg font-bold tracking-tight">hyperadar</span>
        </a>
        <nav className="hidden gap-6 text-sm font-semibold md:flex" style={{ color: MUT }}>
          <a href="#how">Πώς δουλεύει</a>
          <a href="#data">Τα δεδομένα μας</a>
          {PUB && <a href="/demo">Demo</a>}
          <a href={PUB ? '/pricing' : '/simulator/pricing'}>Τιμές</a>
        </nav>
        <div className="flex items-center gap-3">
          <a href="/simulator/signin" className="whitespace-nowrap text-sm font-semibold">Σύνδεση</a>
          <a href={EXAMPLE} className="hidden text-sm font-semibold md:inline" style={{ color: MUT }}>Δες ένα παράδειγμα</a>
          <a href="/simulator/signin?mode=up&next=/simulator" className="whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-bold sm:px-4" style={{ background: NEON, color: '#141413' }}><span className="sm:hidden">Εγγραφή</span><span className="hidden sm:inline">Εγγραφή δωρεάν</span></a>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-3xl px-5 pb-14 pt-10 text-center sm:px-6 sm:pb-16 sm:pt-14">
        <span className="rounded-full border px-3 py-1 text-xs font-semibold" style={{ borderColor: LINE, color: MUT }}>Συνθετικές έρευνες</span>
        <h1 className="mt-6 text-4xl font-semibold leading-tight sm:text-5xl md:text-6xl" style={{ fontFamily: SERIF }}>
          Ρώτησε το κοινό σου.<br />Πάρε απαντήσεις σε δευτερόλεπτα.
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-base" style={{ color: MUT }}>
          Μια νέα ερώτηση συνήθως σημαίνει νέα έρευνα πεδίου, περισσότερο χρόνο — ή απόφαση χωρίς απάντηση. Εδώ ρωτάς το κοινό σου και παίρνεις συνθετικές απαντήσεις σε δευτερόλεπτα, γειωμένες σε πραγματικές απαντήσεις Ελλήνων. Για προϊόντα, τιμές, καμπάνιες, περιεχόμενο.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a href="/simulator/signin?mode=up&next=/simulator" className="rounded-full px-7 py-3.5 text-base font-bold" style={{ background: '#141413', color: NEON }}>
            {SIGNUP_LABEL}
          </a>
          <a href={EXAMPLE} className="rounded-full border px-7 py-3.5 text-base font-bold" style={{ borderColor: '#141413', color: INK }}>
            Δες ένα παράδειγμα
          </a>
        </div>
        <p className="mt-3 text-xs" style={{ color: MUT }}>{STU ? 'Η εγγραφή είναι δωρεάν και χωρίς κάρτα · Δες πρώτα μια ολοκληρωμένη έρευνα στο demo.' : PUB ? 'Έως 100 ερωτώμενοι η καθεμία · Χωρίς κάρτα.' : 'Έως 100 ερωτώμενοι η καθεμία · η πρώτη με όλα τα Pro · Χωρίς κάρτα.'}</p>
      </section>

      {/* Βίντεο: πώς δουλεύει σε 90″ */}
      <section className="mx-auto -mt-4 max-w-5xl px-4 pb-14 sm:px-6 sm:pb-16">
        <HeroVideo />
      </section>

      {/* Ένας νέος τρόπος */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid items-center gap-8 rounded-3xl p-5 sm:p-10 md:grid-cols-2 md:gap-10" style={{ background: '#F3EEE3' }}>
          <div className="grid grid-cols-2 gap-3">
            {[['74.503', 'Έλληνες ερωτώμενοι', '#F7E4EA', '#7A2E4C'], ['25', 'χρόνια δεδομένων', '#EAF2C8', '#3C4F12'], ['33', 'δείκτες ανά προφίλ', '#F9E3D6', '#8A4A2B'], ['5.398', 'κατηγορίες αγοράς', '#ECEBE7', '#3C3A36']].map(([n, l, bg, fg]) => (
              <div key={l} className="min-w-0 rounded-2xl p-4 sm:p-5" style={{ background: bg }}>
                <p className="text-xs" style={{ color: fg }}>{l}</p>
                <p className="mt-5 text-3xl font-bold sm:mt-6 sm:text-4xl" style={{ fontFamily: SERIF, color: fg }}>{n}</p>
              </div>
            ))}
          </div>
          <div>
            <h2 className="text-2xl font-semibold sm:text-3xl" style={{ fontFamily: SERIF }}>Ένας νέος τρόπος να ακούς το κοινό σου</h2>
            <p className="mt-4 text-sm leading-relaxed" style={{ color: MUT }}>
              Κάθε προσομοίωση ξεκινά από πραγματικούς ανθρώπους: 74.503 Έλληνες ερωτώμενους, από κάθε γωνιά της χώρας, επί 25 χρόνια. Κάθε απάντηση φέρει ετικέτα προέλευσης και δείκτη τεκμηρίωσης — ώστε να ξέρεις τι κρύβεται πίσω από κάθε νούμερο.
            </p>
          </div>
        </div>
      </section>

      {/* Πώς δουλεύει */}
      <section id="how" className="mx-auto max-w-4xl px-6 py-20">
        <h2 className="text-center text-3xl font-semibold" style={{ fontFamily: SERIF }}>Πώς δουλεύει</h2>
        <div className="mt-8 divide-y" style={{ borderColor: LINE }}>
          {[
            ['Γράψε τι θες να μάθεις', 'Με δικά σου λόγια. Το Hyperadar φτιάχνει αυτόματα ερωτηματολόγιο 10 ερωτήσεων — το διαβάζεις, αλλάζεις τη διατύπωση ή βγάζεις όποια ερώτηση δεν θέλεις πριν τρέξει. ' + (PUB ? 'Ανάλογα με το πακέτο σου, μπορείς να ανεβάσεις και το δικό σου ερωτηματολόγιο.' : 'Στο Pro ανεβάζεις και το δικό σου ερωτηματολόγιο, έως 50 ερωτήσεις.')],
            ['Διάλεξε το δείγμα σου', (PUB ? 'Μέγεθος (ανάλογα με το πακέτο σου)' : 'Μέγεθος (έως 100 προφίλ στη δωρεάν δοκιμή, έως 1.000 στο Starter, έως 2.000 στο Pro)') + ', φύλο, ηλικίες, πόλη ή περιοχή. Το δείγμα στήνεται από τα προφίλ 74.503 πραγματικών ερωτώμενων, από έρευνες 25 ετών· οι απαντήσεις είναι συνθετικές εκτιμήσεις πάνω σε αυτά τα δεδομένα.'],
            ['Δες τα αποτελέσματα', 'Για κάθε ερώτηση: γράφημα, βασικό εύρημα και πού στηρίζεται η εκτίμηση. ' + (STU ? 'Με το Hyperadar Intelligence παίρνεις Insights, τον Advisor και στρατηγικές αναλύσεις· μιλάς με Synthetic Personas (συνθετικά πρόσωπα) του δείγματός σου και κατεβάζεις τα αποτελέσματα. Τι περιλαμβάνει κάθε πακέτο θα το βρεις στις Τιμές.' : PUB ? 'Μιλάς με συνθετικά πρόσωπα του δείγματός σου και κατεβάζεις τα αποτελέσματα. Τι περιλαμβάνει κάθε πακέτο θα το βρεις στις Τιμές.' : 'Μιλάς με συνθετικές Personas του δείγματός σου, κατεβάζεις PDF ή στέλνεις την έρευνα στην ομάδα σου. Στο Pro επιπλέον: σύγκριση 2–4 εκδοχών (A/B) στο ίδιο δείγμα, λήψη σε CSV για Excel, η Συμβουλή του Hyperadar σε βάθος, σύγκριση ανά ηλικία, χοάνη αγοράς και χάρτης ανταγωνισμού (όπου υπάρχουν στοιχεία αγοράς).')]
          ].map(([t, d]) => (
            <div key={t} className="grid gap-2 py-6 md:grid-cols-[260px_1fr]" style={{ borderColor: LINE }}>
              <p className="text-lg font-semibold">{t}</p>
              <p className="text-sm" style={{ color: MUT }}>{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Χρήσεις */}
      <section className="mx-auto max-w-6xl px-6 pb-20">
        <h2 className="text-center text-3xl font-semibold" style={{ fontFamily: SERIF }}>Τρόποι να το χρησιμοποιήσεις</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-4">
          {[
            ['Νέο προϊόν', 'Θα το αγόραζαν; Σε ποια τιμή; Ποιος ακριβώς;'],
            ['Καμπάνια & μήνυμα', 'Πρώτη εικόνα για το πώς θα αντιδράσει ένα κοινό, πριν ξοδέψεις.'],
            ['Περιεχόμενο & creators', 'Τι θέμα, σε ποια πλατφόρμα, για ποιο κοινό — και ποιοι χορηγοί ταιριάζουν.'],
            ['Κάλυψε ένα κενό', 'Πάρε απάντηση σε ό,τι δεν καλύπτει η υπάρχουσα έρευνά σου.']
          ].map(([t, d]) => (
            <div key={t} className="rounded-2xl border bg-white p-5" style={{ borderColor: LINE }}>
              <p className="font-semibold">{t}</p>
              <p className="mt-2 text-sm" style={{ color: MUT }}>{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Δεδομένα + FAQ */}
      <section id="data" className="mx-auto max-w-4xl px-6 pb-20">
        <h2 className="text-center text-3xl font-semibold" style={{ fontFamily: SERIF }}>Έχεις ερωτήσεις; Έχουμε απαντήσεις</h2>
        <div className="mt-8 flex flex-col gap-3">
          {[
            ['Τι είναι η συνθετική έρευνα;', 'Κάνεις νέες ερωτήσεις σε ένα κοινό και παίρνεις εκτιμήσεις γειωμένες σε πραγματικές απαντήσεις Ελλήνων — χωρίς νέα δειγματοληψία. Δεν είναι δημοσκόπηση· είναι εργαλείο απόφασης.'],
            ['Πόσο ακριβές είναι;', 'Κάθε απάντηση φέρει ετικέτα: «Μετρημένο στο πάνελ» όταν προέρχεται απευθείας από τα δεδομένα των ερωτώμενών μας, «Μοντέλο Hyperadar» όταν είναι εκτίμηση του μοντέλου — και δίπλα γράφει πού στηρίζεται η εκτίμηση. Είναι συνθετικές εκτιμήσεις: ιδανικές για να δεις γρήγορα την κατεύθυνση και να αποφασίσεις τι αξίζει να μετρήσεις και στο πεδίο.'],
            ['Πώς επικυρώνονται οι εκτιμήσεις;', 'Το μοντέλο ελέγχεται σε γνωστές απαντήσεις: εκπαιδεύεται σε παλιότερα χρόνια και δοκιμάζεται στα πρόσφατα. Ό,τι δεν μπορεί να εκτιμήσει αξιόπιστα, το δηλώνει ως υπόθεση.'],
            ['Είναι το ίδιο με έρευνα πεδίου;', 'Όχι — και δεν το λέμε. Είναι ο γρηγορότερος τρόπος να πάρεις μια τεκμηριωμένη πρώτη απάντηση, να σχεδιάσεις καλύτερα την επόμενη έρευνα πεδίου ή να αποφασίσεις όταν δεν υπάρχει χρόνος για μία.']
          ].map(([q, a], i) => (
            <div key={q} className="rounded-2xl p-5" style={i === 0 ? { background: '#EAF2C8' } : { background: '#fff', border: `1px solid ${LINE}` }}>
              <p className="font-semibold">{q}</p>
              <p className="mt-1 text-sm" style={{ color: MUT }}>{a}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="rounded-3xl px-6 py-10 text-center sm:p-12" style={{ background: '#141413', color: '#fff' }}>
          <h2 className="text-3xl font-semibold sm:text-4xl" style={{ fontFamily: SERIF }}>Έτοιμος να ρωτήσεις;</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm" style={{ color: '#CFCBC0' }}>{STU ? 'Η εγγραφή γίνεται σε 1 λεπτό, χωρίς κάρτα. Δες πρώτα δωρεάν μια ολοκληρωμένη έρευνα και διάλεξε το πακέτο που σου ταιριάζει.' : PUB ? 'Εγγραφή σε 1 λεπτό και παίρνεις 4 δωρεάν έρευνες, έως 100 ερωτώμενοι η καθεμία. Χωρίς κάρτα, χωρίς χρέωση.' : 'Εγγραφή σε 1 λεπτό και παίρνεις 4 δωρεάν έρευνες, έως 100 ερωτώμενοι η καθεμία — την πρώτη με όλα τα Pro. Χωρίς κάρτα, χωρίς χρέωση.'}</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <a href="/simulator/signin?mode=up&next=/simulator" className="rounded-full px-6 py-3 text-sm font-bold" style={{ background: NEON, color: '#141413' }}>{SIGNUP_LABEL}</a>
            <a href={EXAMPLE} className="rounded-full border px-6 py-3 text-sm font-bold" style={{ borderColor: '#4A4845', color: '#fff' }}>Δες ένα παράδειγμα</a>
          </div>
        </div>
      </section>

      {/* by Viewscope — διακριτική υπογραφή */}
      <div className="mx-auto max-w-6xl px-6 pb-10 pt-2">
        <a href="https://viewscope.gr/" target="_blank" rel="noreferrer" className="group mx-auto flex w-fit flex-col items-center text-center">
          <span className="flex items-center gap-3 text-[10px] font-bold uppercase tracking-[0.35em]" style={{ color: MUT }}>
            <span className="h-px w-8" style={{ background: LINE }} />by<span className="h-px w-8" style={{ background: LINE }} />
          </span>
          <span className="mt-1 text-2xl font-semibold tracking-tight transition-opacity group-hover:opacity-70" style={{ fontFamily: SERIF, color: INK }}>Viewscope</span>
          <span className="mt-1 text-xs" style={{ color: MUT }}>
            Για περισσότερα για το studio, <span className="font-semibold underline decoration-1 underline-offset-4" style={{ color: INK }}>δες εδώ →</span>
          </span>
        </a>
      </div>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 border-t px-6 pb-10 pt-6 text-xs" style={{ color: MUT, borderColor: LINE }}>
        <span>Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών</span>
        <span className="flex flex-wrap gap-4"><a href="mailto:info@viewscope.gr">info@viewscope.gr</a><a href={PUB ? '/pricing' : '/simulator/pricing'}>{PUB ? 'Τιμές' : 'Από 99€/μήνα'}</a><a href="/hyperadar/terms">Όροι</a><a href="/hyperadar/privacy">Απόρρητο</a></span>
      </footer>
    </main>
  );
}
