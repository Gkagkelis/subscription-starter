'use client';

import { useEffect, useState } from 'react';
import { StackedBars, Heatmap, Funnel, TrendLine, BubbleMap, Radar, Face } from './charts';

// Hyperadar Studio — ροή συνθετικής έρευνας σε 4 βήματα:
// Brief → Ερωτηματολόγιο (επεξεργάσιμο) → Δείγμα → Αποτελέσματα
// Αισθητική: λευκό/κρεμ, serif τίτλοι, μαύρα κουμπιά με neon — σαν τη landing.

const NEON = '#D9F21C';
const INK = '#1F1E1B';
const MUT = '#6B675F';
const LINE = '#E8E3D9';
const BG = '#FAF7F2';
const SERIF = 'Literata, Georgia, serif';

const SRC_STYLE: Record<string, { bg: string; fg: string; bar: string }> = {
  measured: { bg: '#E4F2E9', fg: '#1D7A5F', bar: '#3E8E6E' },
  web: { bg: '#E6EDFB', fg: '#2E5EAA', bar: '#4C7FD6' },
  estimate: { bg: '#EEEDF8', fg: '#4B4699', bar: '#6E68C2' },
  hypothesis: { bg: '#F3F1EC', fg: '#6B675F', bar: '#B9B4AA' }
};

// Τεκμηρίωση (αντί για «βεβαιότητα»): 3 μπάρες τύπου σήματος — διαφάνεια χωρίς να φαίνεται αδυναμία
function evidenceOf(r: any): { level: 1 | 2 | 3; label: string; tip: string } {
  if (r.kind === 'measured') return { level: 3, label: `Μετρημένο στο πάνελ${r.n ? ` · n=${Number(r.n).toLocaleString('el-GR')}` : ''}`, tip: 'Απευθείας από τις απαντήσεις πραγματικών ερωτώμενων του πάνελ, στο δείγμα που όρισες.' };
  if (r.kind === 'estimate' || r.kind === 'web') {
    const strong = r.confidence === 'μέτρια' || r.kind === 'web';
    return strong
      ? { level: 2, label: 'Μοντέλο Hyperadar · τεκμηριωμένο', tip: 'Εκτίμηση του μοντέλου που στηρίζεται σε σχετικές μετρήσεις του πάνελ ή σε δημοσιευμένα στοιχεία.' }
      : { level: 1, label: 'Μοντέλο Hyperadar · κατευθυντικό', tip: 'Εκτίμηση του μοντέλου για νέο θέμα — δείχνει την κατεύθυνση και τις σχετικές διαφορές· ιδανική για να επιλέξεις τι θα μετρήσεις στο πεδίο.' };
  }
  return { level: 1, label: 'Προτείνεται μέτρηση πεδίου', tip: 'Εδώ δεν δίνουμε νούμερο χωρίς βάση — η ερώτηση σημειώνεται για μέτρηση με πραγματικούς ερωτώμενους.' };
}

function Bars({ level, color }: { level: number; color: string }) {
  return (
    <span className="inline-flex items-end gap-[2px]" aria-hidden>
      {[1, 2, 3].map((k) => (
        <span key={k} className="inline-block w-[3px] rounded-sm"
          style={{ height: 4 + k * 3, background: color, opacity: k <= level ? 1 : 0.22 }} />
      ))}
    </span>
  );
}

const REGIONS = [
  'Πανελλαδικά',
  'Αθήνα', 'Θεσσαλονίκη', 'Πάτρα', 'Ηράκλειο', 'Λάρισα',
  'Βόλος', 'Ιωάννινα', 'Χανιά', 'Καβάλα', 'Καλαμάτα', 'Ρόδος', 'Χαλκίδα',
  'Αλεξανδρούπολη', 'Κέρκυρα', 'Τρίκαλα', 'Σέρρες',
  'Μεγάλη πόλη (πάνω από 100 χιλ. κατοίκους)',
  'Μεσαία/μικρή πόλη (10–100 χιλ. κατοίκους)',
  'Αγροτική περιοχή / χωριό (έως 10 χιλ. κατοίκους)'
];

const BANDS: [string, string][] = [
  ['u18', 'Κάτω των 18'], ['18-24', '18–24'], ['25-34', '25–34'], ['35-44', '35–44'],
  ['45-54', '45–54'], ['55-64', '55–64'], ['65plus', '65+']
];
const SIZES = [500, 700, 1000, 2000];
const moe = (n: number) => (1.96 * Math.sqrt(0.25 / n) * 100).toFixed(1);

function Chip({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className="rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors"
      style={on ? { background: '#141413', color: NEON, borderColor: '#141413' } : { background: '#fff', color: INK, borderColor: LINE }}>
      {label}
    </button>
  );
}

const CAT_COLORS = ['#141413', '#D9A62E', '#3E8E6E', '#4C7FD6', '#C9637A', '#8A7BD6', '#E3A08A'];
const LIKERT5 = ['#C9637A', '#E3A08A', '#CFCBC0', '#8FC2A9', '#3E8E6E'];
const LIKERT4 = ['#C9637A', '#E3A08A', '#8FC2A9', '#3E8E6E'];
const LIKERT3 = ['#C9637A', '#CFCBC0', '#3E8E6E'];

// Αποκλίνουσες μπάρες για κλίμακες (αρνητικό → θετικό)
function LikertBars({ dist }: { dist: { label: string; pct: number }[] }) {
  const pal = dist.length === 5 ? LIKERT5 : dist.length === 4 ? LIKERT4 : dist.length === 3 ? LIKERT3 : CAT_COLORS;
  return (
    <div className="mt-3 flex flex-col gap-2">
      {dist.map((d, i) => (
        <div key={i} className="flex items-center gap-3">
          <span className="w-52 text-xs" style={{ color: INK }}>{d.label}</span>
          <div className="h-4 flex-1 rounded-full" style={{ background: '#F0EDE6' }}>
            <div className="h-4 rounded-full" style={{ width: `${Math.min(100, d.pct)}%`, background: pal[i] ?? '#999' }} />
          </div>
          <span className="w-14 text-right text-sm font-bold" style={{ color: INK }}>{d.pct}%</span>
        </div>
      ))}
    </div>
  );
}

// Δακτύλιος (πίτα) για κατηγορικές απαντήσεις
function Donut({ dist }: { dist: { label: string; pct: number }[] }) {
  const R = 42, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 120 120" className="h-40 w-40 shrink-0">
        <circle cx="60" cy="60" r={R} fill="none" stroke="#F0EDE6" strokeWidth="18" />
        {dist.map((d, i) => {
          const len = (d.pct / 100) * C;
          const el = (
            <circle key={i} cx="60" cy="60" r={R} fill="none" stroke={CAT_COLORS[i % CAT_COLORS.length]} strokeWidth="18"
              strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} transform="rotate(-90 60 60)" />
          );
          acc += len;
          return el;
        })}
        {(() => { const top = dist.reduce((a, b) => (b.pct > a.pct ? b : a), dist[0]); return (<>
        <text x="60" y="57" textAnchor="middle" fontSize="16" fontWeight="700" fill={INK} fontFamily="Georgia, serif">{top?.pct}%</text>
        <text x="60" y="72" textAnchor="middle" fontSize="7" fill={MUT}>{(top?.label ?? '').slice(0, 18)}</text>
        </>); })()}
      </svg>
      <div className="flex flex-1 flex-col gap-1.5">
        {dist.map((d, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: CAT_COLORS[i % CAT_COLORS.length] }} />
            <span className="flex-1" style={{ color: INK }}>{d.label}</span>
            <span className="font-bold">{d.pct}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Μεγάλο νούμερο + μίνι δακτύλιος για Ναι/Όχι
function YesNo({ dist }: { dist: { label: string; pct: number }[] }) {
  const yes = dist[0]?.pct ?? 0, R = 30, C = 2 * Math.PI * R;
  return (
    <div className="mt-3 flex items-center gap-6">
      <svg viewBox="0 0 80 80" className="h-24 w-24 shrink-0">
        <circle cx="40" cy="40" r={R} fill="none" stroke="#F0EDE6" strokeWidth="12" />
        <circle cx="40" cy="40" r={R} fill="none" stroke="#3E8E6E" strokeWidth="12"
          strokeDasharray={`${(yes / 100) * C} ${C}`} transform="rotate(-90 40 40)" />
      </svg>
      <div>
        <p className="text-4xl font-bold" style={{ fontFamily: SERIF }}>{yes}%</p>
        <p className="text-sm" style={{ color: MUT }}>{dist[0]?.label} · {dist[1]?.label} {dist[1]?.pct}%</p>
      </div>
    </div>
  );
}

// Κάθετο ραβδόγραμμα για σπασίματα (ηλικία/φύλο)
function GroupBars({ rows, title }: { rows: { group: string; pct: number }[]; title: string }) {
  if (!rows?.length) return null;
  const max = Math.max(...rows.map((r) => r.pct), 1);
  return (
    <div className="min-w-[180px] flex-1">
      <p className="text-[11px] font-bold tracking-wide" style={{ color: MUT }}>{title}</p>
      <div className="mt-2 flex items-end gap-3" style={{ height: 96 }}>
        {rows.map((r, i) => (
          <div key={i} className="flex flex-1 flex-col items-center justify-end" style={{ height: '100%' }}>
            <span className="text-[11px] font-bold">{r.pct}%</span>
            <div className="w-full rounded-t-md" style={{ height: `${(r.pct / max) * 70}%`, background: '#4C7FD6', minHeight: 4 }} />
            <span className="mt-1 text-[10px]" style={{ color: MUT }}>{r.group}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Simulator() {
  const [step, setStep] = useState(0);
  const [brief, setBrief] = useState('');
  const [design, setDesign] = useState<any>(null);
  const [qs, setQs] = useState<any[]>([]);
  const [n, setN] = useState(1000);
  const [bands, setBands] = useState<string[]>([]);
  const [sex, setSex] = useState<number[]>([]);
  const [region, setRegion] = useState('Πανελλαδικά');
  const [regionFree, setRegionFree] = useState('');
  const [years, setYears] = useState<[number, number]>([2015, 2025]);
  const [run, setRun] = useState<any>(null);
  const [advise, setAdvise] = useState<any>(null);
  const [persona, setPersona] = useState<any>(null);
  const [cands, setCands] = useState<any[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [multi, setMulti] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [custom, setCustom] = useState<{ sex: string; age: string; city: string; stance: string }>({ sex: '', age: '35', city: '', stance: 'neutral' });
  const [chat, setChat] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [me, setMe] = useState<any>(null);
  const [trialUsed, setTrialUsed] = useState(false);
  const [gate, setGate] = useState<{ kind: 'login' | 'paywall'; message: string; href: string } | null>(null);
  const [byAgeOpen, setByAgeOpen] = useState<Record<number, boolean>>({});
  const [err, setErr] = useState('');
  // «Δες ένα παράδειγμα»: πραγματική έρευνα, μόνο για ανάγνωση
  const [example, setExample] = useState(false);
  const [exChats, setExChats] = useState<Record<string, { role: 'user' | 'assistant'; content: string }[]>>({});
  const [saving, setSaving] = useState('');
  const [shared, setShared] = useState(false); // ανοίχτηκε από σύνδεσμο κοινοποίησης
  const [shareId, setShareId] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTo, setShareTo] = useState('');
  const [shareNote, setShareNote] = useState('');
  const [shareMsg, setShareMsg] = useState('');
  const SIGNUP = 'Κάνε εγγραφή σε 1 λεπτό και παίρνεις 4 δωρεάν έρευνες — την πρώτη με όλα τα Pro. Χωρίς κάρτα, χωρίς χρέωση.';
  const exGate = () => {
    setGate({ kind: 'login', message: SIGNUP, href: '/simulator/signin?mode=up&next=/simulator' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const api = async (payload: any) => {
    const r = await fetch('/api/hyperadar/survey', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload)
    });
    const d = await r.json();
    if (r.status === 401 && d?.error === 'login') setGate({ kind: 'login', message: d.message, href: d.login ?? '/signin' });
    else if (r.status === 402 && d?.error === 'paywall') setGate({ kind: 'paywall', message: d.message, href: d.upgrade ?? '/simulator/pricing' });
    if (d?.me) setMe(d.me);
    return d;
  };

  useEffect(() => {
    api({ action: 'me' }).then((d) => { if (d?.ok) { setMe(d.me); setTrialUsed(Boolean(d.trial_used)); } }).catch(() => {});
    const qp = new URLSearchParams(window.location.search);
    const shareQ = (qp.get('share') ?? '').replace(/[^a-z0-9]/g, '');
    if (shareQ || qp.get('example')) {
      setExample(true); setShared(Boolean(shareQ)); setBusy('example');
      (shareQ
        ? fetch(`/api/hyperadar/share?id=${shareQ}`).then((r) => r.json()).then((d) => ({ example: d?.report }))
        : fetch('/api/hyperadar/example').then((r) => r.json())
      ).then((d: any) => {
        const ex = d?.example;
        if (!ex) { setErr(shareQ ? 'Αυτή η έρευνα δεν βρέθηκε — ζήτα νέο σύνδεσμο από όποιον σου την έστειλε.' : 'Το παράδειγμα δεν είναι διαθέσιμο αυτή τη στιγμή.'); return; }
        setBrief(ex.brief ?? ''); setDesign(ex.design ?? null); setQs(ex.qs ?? []);
        setRun(ex.run); setAdvise(ex.advise ?? null); setCands(ex.cands ?? []); setPhotos(ex.photos ?? {});
        setExChats(ex.chats ?? {}); setMulti(true); setStep(3);
      }).catch(() => setErr('Το παράδειγμα δεν φορτώθηκε — δοκίμασε ξανά.')).finally(() => setBusy(''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (!example) { setShareId(''); setShareMsg(''); } }, [run, advise, example]);

  const regionValue = () => (region === '__free' ? regionFree.trim() || 'Πανελλαδικά' : region);
  const sampleBody = () => ({ n, bands, sex, region: regionValue(), years });

  const designGo = async () => {
    if (!brief.trim()) return;
    if (me && !me.logged_in) { exGate(); return; }
    setBusy('design'); setErr(''); setGate(null); setRun(null); setAdvise(null); setPersona(null); setChat([]); setCands([]); setPhotos({});
    try {
      const d = await api({ action: 'design', brief });
      if (d.ok) { setDesign(d); setQs(d.questions); setStep(1); }
      else if (!d.error || (d.error !== 'login' && d.error !== 'paywall')) setErr(d.message ?? 'Κάτι πήγε στραβά — δοκίμασε ξανά.');
    } catch { setErr('Πρόβλημα σύνδεσης — δοκίμασε ξανά.'); }
    setBusy('');
  };

  const runGo = async () => {
    setBusy('run'); setErr(''); setGate(null); setAdvise(null);
    try {
      const d = await api({ action: 'run', brief, goal: design?.goal, questions: qs, category: design?.category, category_label: design?.category_label, competitors: design?.competitors ?? [], attributes: design?.attributes ?? [], sample: sampleBody() });
      if (d.ok) { setRun(d); setStep(3); if (!d.me?.logged_in) setTrialUsed(true); }
      else if (d.error !== 'login' && d.error !== 'paywall') setErr(d.message ?? 'Η έρευνα δεν έτρεξε — δοκίμασε ξανά.');
    } catch { setErr('Πρόβλημα σύνδεσης — δοκίμασε ξανά.'); }
    setBusy('');
  };

  const adviseGo = async () => {
    if (example) { document.getElementById('advise')?.scrollIntoView({ behavior: 'smooth' }); return; }
    setBusy('advise'); setErr(''); setGate(null);
    try {
      const d = await api({ action: 'advise', brief, run });
      if (d.ok) setAdvise(d); else if (d.error !== 'login' && d.error !== 'paywall') setErr(d.message ?? 'Ο σύμβουλος δεν απάντησε.');
    } catch { setErr('Πρόβλημα σύνδεσης.'); }
    setBusy('');
  };

  // Πρόθεση αγοράς της έρευνας → κατανομή στάσεων στις κάρτες
  const intentOf = () => {
    const f = Array.isArray(run?.funnel) ? run.funnel : [];
    const last = f.length ? Number(f[f.length - 1]?.pct) : NaN;
    return Number.isFinite(last) ? last / 100 : 0.4;
  };

  const loadPhoto = async (c: any) => {
    setPhotos((p) => ({ ...p, [c.id]: 'loading' }));
    try {
      const d = await api({ action: 'persona_photo', photo: c.photo });
      setPhotos((p) => ({ ...p, [c.id]: d?.ok && d.image ? d.image : 'error' }));
    } catch { setPhotos((p) => ({ ...p, [c.id]: 'error' })); }
  };

  const personaGo = async () => {
    if (example) { if (cands.length) document.getElementById('personas')?.scrollIntoView({ behavior: 'smooth' }); else exGate(); return; }
    setBusy('persona'); setErr(''); setGate(null);
    try {
      const d = await api({ action: 'persona_candidates', brief, sample: sampleBody(), intent: intentOf() });
      if (d.ok) {
        setCands(d.candidates); setMulti(Boolean(d.multi)); setPersona(null); setChat([]);
        d.candidates.forEach((c: any) => loadPhoto(c));
      } else if (d.error !== 'login' && d.error !== 'paywall') setErr(d.message ?? 'Δεν βρέθηκαν ερωτώμενοι.');
    } catch { setErr('Πρόβλημα σύνδεσης.'); }
    setBusy('');
  };

  const pick = (c: any) => {
    if (persona && persona.id !== c.id && !multi) {
      setGate({ kind: 'paywall', message: 'Στο Starter μιλάς με μία Persona ανά έρευνα. Στο Pro μιλάς με όλες — και διαλέγεις ακριβώς ποιον θέλεις.', href: '/simulator/pricing' });
      return;
    }
    setPersona(c); setChat(example ? exChats[c.id] ?? [] : []);
    setTimeout(() => document.getElementById('persona-chat')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const customGo = async () => {
    if (example) { exGate(); return; }
    setBusy('custom'); setErr(''); setGate(null);
    try {
      const d = await api({ action: 'persona_custom', brief, sample: sampleBody(), filters: { sex: custom.sex ? Number(custom.sex) : undefined, age: Number(custom.age) || undefined, city: custom.city || undefined, stance: custom.stance } });
      if (d.ok && d.candidate) { setCands((cs) => [d.candidate, ...cs]); loadPhoto(d.candidate); pick(d.candidate); setCustomOpen(false); }
      else if (d.error !== 'login' && d.error !== 'paywall') setErr(d.message ?? 'Δεν βρέθηκε τέτοιος ερωτώμενος.');
    } catch { setErr('Πρόβλημα σύνδεσης.'); }
    setBusy('');
  };

  const chatSend = async () => {
    const text = msg.trim();
    if (!text || !persona) return;
    if (example) { exGate(); return; }
    const hist = [...chat, { role: 'user' as const, content: text }];
    setChat(hist); setMsg(''); setBusy('chat');
    try {
      const d = await api({ action: 'persona_chat', brief, identity: persona.identity, facts: persona.profile?.facts ?? [], history: hist });
      if (d.ok) setChat([...hist, { role: 'assistant', content: d.reply }]);
      else setChat([...hist, { role: 'assistant', content: '…συγγνώμη, μου κόπηκε η σκέψη. Ξαναρώτησέ με;' }]);
    } catch { /* σιωπηλά */ }
    setBusy('');
  };

  const shrink = (src: string) => new Promise<string>((res) => {
    if (!src || !src.startsWith('data:')) return res(src);
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = 420;
      c.getContext('2d')?.drawImage(im, 0, 0, 420, 420);
      res(c.toDataURL('image/webp', 0.8));
    };
    im.onerror = () => res('');
    im.src = src;
  });
  const reportPayload = async () => {
    const ph: Record<string, string> = {};
    for (const c of cands) { const v = photos[c.id]; if (v && v.startsWith('data:')) ph[c.id] = await shrink(v); }
    return { brief, design, qs, run, advise, cands, photos: ph, chats: {} };
  };
  const ensureShare = async (): Promise<string> => {
    if (shareId) return shareId;
    const r = await fetch('/api/hyperadar/share', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'create', report: await reportPayload() }) });
    const d = await r.json();
    if (!d.ok) throw new Error(d.message ?? d.error ?? 'share');
    setShareId(d.id);
    return d.id;
  };
  const shareUrl = (id: string) => `${window.location.origin}/simulator?share=${id}`;
  const copyLink = async () => {
    if (example) { exGate(); return; }
    setShareMsg('Φτιάχνω τον σύνδεσμο…');
    try {
      const id = await ensureShare();
      try { await navigator.clipboard.writeText(shareUrl(id)); setShareMsg('✓ Ο σύνδεσμος αντιγράφηκε — κάνε επικόλληση όπου θες (email, Slack, Viber).'); }
      catch { setShareMsg(`Ο σύνδεσμος: ${shareUrl(id)}`); }
    } catch { setShareMsg('Δεν έγινε — δοκίμασε ξανά.'); }
  };
  const sendEmail = async () => {
    setShareMsg('Στέλνω…');
    try {
      const id = await ensureShare();
      const r = await fetch('/api/hyperadar/share', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'email', id, to: shareTo, note: shareNote }) });
      const d = await r.json();
      if (d.ok) { setShareMsg(`✓ Στάλθηκε σε ${d.sent} ${d.sent === 1 ? 'παραλήπτη' : 'παραλήπτες'}.`); setShareTo(''); setShareNote(''); setShareOpen(false); }
      else setShareMsg(d.message ?? 'Η αποστολή δεν έγινε.');
    } catch { setShareMsg('Η αποστολή δεν έγινε — δοκίμασε ξανά.'); }
  };

  const saveExample = async () => {
    setSaving('…');
    try {
      const ph: Record<string, string> = {};
      for (const c of cands) { const v = photos[c.id]; if (v && v.startsWith('data:')) ph[c.id] = await shrink(v); }
      const chats = { ...exChats, ...(persona && chat.length ? { [persona.id]: chat } : {}) };
      const r = await fetch('/api/hyperadar/example', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ example: { brief, design, qs, run, advise, cands, photos: ph, chats } })
      });
      const d = await r.json();
      setSaving(d.ok ? `✓ Αποθηκεύτηκε (${Math.round(d.size / 1024)} KB)` : `Σφάλμα: ${d.error}`);
    } catch { setSaving('Σφάλμα σύνδεσης'); }
  };

  const toggle = (arr: any[], v: any, set: (x: any[]) => void) =>
    set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const StepDot = ({ i, label }: { i: number; label: string }) => (
    <button onClick={() => { if (example) return; if (i < step || (i === 2 && qs.length)) setStep(i); }}
      className="flex items-center gap-2 text-sm font-semibold"
      style={{ color: step === i ? INK : MUT, cursor: i < step ? 'pointer' : 'default' }}>
      <span className="flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold"
        style={step >= i ? { background: '#141413', color: NEON } : { background: '#EDEAE2', color: MUT }}>{i + 1}</span>
      {label}
    </button>
  );

  return (
    <main className="min-h-screen" style={{ background: BG, color: INK }}>
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          body * { visibility: hidden !important; }
          #report, #report * { visibility: visible !important; }
          #report { position: absolute; left: 0; top: 0; width: 100%; }
          .no-print { display: none !important; }
          .print-only { display: block !important; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          @page { margin: 14mm; }
        }
        .print-only { display: none; }` }} />

      {/* Κεφαλίδα */}
      <header className="no-print mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg text-lg font-black" style={{ background: NEON, color: '#141413' }}>h</span>
          <span className="text-lg font-bold tracking-tight">hyperadar</span>
          <span className="ml-2 rounded-full border px-2.5 py-0.5 text-xs font-semibold" style={{ borderColor: LINE, color: MUT }}>Studio</span>
        </div>
        <div className="flex items-center gap-5">
          {me && (
            me.logged_in && me.tester ? (
              <span className="flex items-center gap-1 rounded-full border p-0.5 text-xs font-bold" style={{ borderColor: LINE, background: '#fff' }}
                title="Λογαριασμός δοκιμών: δες το Studio ακριβώς όπως ο πελάτης κάθε πακέτου — χωρίς όριο ερευνών">
                <span className="px-2" style={{ color: MUT }}>Δοκιμή ως</span>
                {(['starter', 'pro'] as const).map((v) => (
                  <button key={v} onClick={async () => { await api({ action: 'view', plan: v }); const d = await api({ action: 'me' }); if (d?.me) setMe(d.me); }}
                    className="rounded-full px-3 py-1" style={me.plan === v ? { background: '#141413', color: NEON } : { color: INK }}>
                    {v === 'starter' ? 'Starter' : 'Pro'}
                  </button>
                ))}
              </span>
            ) : me.logged_in ? (
              <span className="rounded-full border px-3 py-1 text-xs font-bold" style={{ borderColor: LINE, color: INK, background: '#fff' }}>
                {me.plan_label}{me.plan_until ? ` έως ${new Date(me.plan_until).toLocaleDateString('el-GR', { day: 'numeric', month: 'short' })}` : ''}{me.credits != null ? ` · ${me.credits} πιστώσεις` : ''}
              </span>
            ) : (
              <a href="/simulator/signin?mode=up&next=/simulator" className="rounded-full px-3 py-1 text-xs font-bold" style={{ background: '#141413', color: NEON }}>
                Εγγραφή · 4 δωρεάν έρευνες
              </a>
            )
          )}
          <StepDot i={0} label="Ερώτημα" />
          <StepDot i={1} label="Ερωτηματολόγιο" />
          <StepDot i={2} label="Δείγμα" />
          <StepDot i={3} label="Αποτελέσματα" />
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-6 pb-20">
        {err && <div className="no-print mb-4 rounded-xl border px-4 py-3 text-sm" style={{ borderColor: '#E3B9B9', background: '#FBF0F0', color: '#8A3B3B' }}>{err}</div>}
        {gate && (
          <div className="no-print mb-4 flex flex-wrap items-center gap-3 rounded-2xl px-5 py-4" style={{ background: '#141413', color: '#fff' }}>
            <p className="flex-1 text-sm">{gate.message}</p>
            <a href={gate.href} className="rounded-xl px-4 py-2 text-sm font-bold" style={{ background: NEON, color: '#141413' }}>
              {gate.kind === 'login' ? 'Σύνδεση / Εγγραφή →' : 'Δες τα πακέτα →'}
            </a>
          </div>
        )}

        {example && (
          <div className="no-print mb-5 rounded-2xl border bg-white px-5 py-4" style={{ borderColor: LINE }}>
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-full px-3 py-1 text-[11px] font-bold tracking-wide" style={{ background: NEON, color: '#141413' }}>{shared ? 'ΚΟΙΝΟΠΟΙΗΣΗ' : 'ΠΑΡΑΔΕΙΓΜΑ'}</span>
              <p className="flex-1 text-sm" style={{ color: MUT }}>{shared ? 'Έρευνα που μοιράστηκαν μαζί σου μέσω Hyperadar. Το ερώτημα:' : 'Μια πραγματική έρευνα του Hyperadar, έτσι ακριβώς όπως θα τη δεις κι εσύ. Το αρχικό ερώτημα:'} <b style={{ color: INK }}>«{brief}»</b></p>
              <a href={'/simulator/signin?mode=up&next=/simulator'} className="rounded-xl px-4 py-2 text-sm font-bold" style={{ background: '#141413', color: NEON }}>Κάνε τη δική σου →</a>
            </div>
          </div>
        )}
        {busy === 'example' && <p className="mt-10 text-center text-sm" style={{ color: MUT }}>Φορτώνω το παράδειγμα…</p>}

        {/* ΒΗΜΑ 0: Brief */}
        {step === 0 && !example && (
          <div className="mx-auto mt-10 max-w-2xl rounded-3xl border bg-white p-8 shadow-sm" style={{ borderColor: LINE }}>
            <h1 className="text-3xl font-semibold" style={{ fontFamily: SERIF }}>Σχεδίασε την έρευνά σου</h1>
            <p className="mt-2 text-sm" style={{ color: MUT }}>
              Γράψε με δικά σου λόγια τι θέλεις να μάθεις και ποιος είναι ο στόχος σου. Το ερωτηματολόγιο φτιάχνεται αυτόματα — και το πειράζεις πριν τρέξει.
            </p>
            <textarea value={brief} onChange={(e) => setBrief(e.target.value)} rows={4}
              placeholder="π.χ. Θέλω να βγάλω νέα craft μπύρα στα 2,50€ για νέους σε μεγάλες πόλεις — αξίζει; Ή: Σκέφτομαι κανάλι με βίντεο εκπαίδευσης σκύλων, τι περιεχόμενο να κάνω;"
              className="mt-5 w-full rounded-2xl border p-4 text-base outline-none"
              style={{ borderColor: LINE, background: '#FDFCFA' }} />
            <button onClick={designGo} disabled={busy === 'design' || !brief.trim()}
              className="mt-4 w-full rounded-xl py-3.5 text-base font-bold disabled:opacity-50"
              style={{ background: '#141413', color: NEON }}>
              {busy === 'design' ? 'Σχεδιάζω το ερωτηματολόγιο…' : 'Σχεδίασε το ερωτηματολόγιο →'}
            </button>
            <p className="mt-3 text-center text-xs" style={{ color: MUT }}>Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών · 74.503 πραγματικοί ερωτώμενοι</p>
            {me && !me.logged_in && (
              <p className="mt-2 text-center text-sm"><a href="/simulator?example=1" className="font-semibold underline" style={{ color: INK }}>Θες να δεις πρώτα πώς μοιάζει; Δες ένα παράδειγμα →</a></p>
            )}
          </div>
        )}

        {/* ΒΗΜΑ 1: Ερωτηματολόγιο */}
        {step === 1 && (
          <div className="mt-8">
            <h2 className="text-2xl font-semibold" style={{ fontFamily: SERIF }}>Το ερωτηματολόγιό σου</h2>
            {design?.goal && <p className="mt-1 text-sm" style={{ color: MUT }}>Στόχος: {design.goal}</p>}
            <div className="mt-5 flex flex-col gap-3">
              {qs.map((q, i) => (
                <div key={q.id ?? i} className="rounded-2xl border bg-white p-4" style={{ borderColor: LINE }}>
                  <div className="flex items-start gap-3">
                    <span className="mt-1 text-xs font-bold" style={{ color: MUT }}>Q{i + 1}</span>
                    <input value={q.text}
                      onChange={(e) => setQs(qs.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)))}
                      className="flex-1 rounded-lg border-0 bg-transparent text-sm font-semibold outline-none" />
                    {(() => {
                      const s = q.link_var ? SRC_STYLE.measured : q.web ? SRC_STYLE.web : SRC_STYLE.estimate;
                      return (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold"
                          style={{ background: s.bg, color: s.fg }}>
                          <Bars level={q.link_var ? 3 : q.web ? 2 : 1} color={s.fg} />
                          {q.link_var ? 'Μετριέται στο πάνελ' : q.web ? 'Μοντέλο + δημοσιευμένα στοιχεία' : 'Μοντέλο Hyperadar'}
                        </span>
                      );
                    })()}
                    <button onClick={() => setQs(qs.filter((_, k) => k !== i))} className="text-sm font-bold" style={{ color: '#B98585' }}>✕</button>
                  </div>
                  {q.purpose && <p className="mt-1 pl-8 text-[12px]" style={{ color: MUT }}>Γιατί: {q.purpose}</p>}
                  <div className="mt-2 flex flex-wrap gap-1.5 pl-8">
                    <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: '#F3F1EC', color: MUT }}>
                      {q.type === 'likert' ? 'ΚΛΙΜΑΚΑ' : q.type === 'binary' ? 'ΝΑΙ/ΟΧΙ' : 'ΕΠΙΛΟΓΗ'}
                    </span>
                    {(q.options ?? []).map((o: string, k: number) => (
                      <span key={k} className="rounded-full border px-2.5 py-0.5 text-[11px]" style={{ borderColor: LINE, color: MUT }}>{o}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-6 flex items-center justify-between">
              <button onClick={() => setStep(0)} className="text-sm font-semibold underline" style={{ color: MUT }}>← Άλλαξε το ερώτημα</button>
              <button onClick={() => setStep(2)} disabled={qs.length < 3}
                className="rounded-xl px-8 py-3 text-base font-bold disabled:opacity-50" style={{ background: '#141413', color: NEON }}>
                Συνέχεια: Διάλεξε δείγμα →
              </button>
            </div>
          </div>
        )}

        {/* ΒΗΜΑ 2: Δείγμα */}
        {step === 2 && (
          <div className="mx-auto mt-8 max-w-3xl">
            <h2 className="text-2xl font-semibold" style={{ fontFamily: SERIF }}>Διάλεξε το δείγμα σου</h2>
            <p className="mt-1 text-sm" style={{ color: MUT }}>Τραβάμε πραγματικούς ερωτώμενους από τη δεξαμενή των 74.503 — όσο μεγαλύτερο το δείγμα, τόσο μικρότερο το περιθώριο σφάλματος.</p>

            <div className="mt-6 rounded-3xl border bg-white p-6 shadow-sm" style={{ borderColor: LINE }}>
              <p className="text-xs font-bold tracking-wide" style={{ color: MUT }}>ΜΕΓΕΘΟΣ ΔΕΙΓΜΑΤΟΣ</p>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {SIZES.map((s) => (
                  <button key={s} onClick={() => setN(s)}
                    className="rounded-2xl border px-4 py-3 text-center"
                    style={n === s ? { borderColor: '#141413', background: '#141413', color: '#fff' } : { borderColor: LINE, background: '#FDFCFA' }}>
                    <p className="text-lg font-bold" style={{ color: n === s ? NEON : INK }}>{s.toLocaleString('el-GR')}</p>
                    <p className="text-[11px]" style={{ color: n === s ? '#CFCBC0' : MUT }}>±{moe(s)} μονάδες</p>
                  </button>
                ))}
              </div>

              <p className="mt-6 text-xs font-bold tracking-wide" style={{ color: MUT }}>ΦΥΛΟ</p>
              <div className="mt-2 flex gap-2">
                <Chip on={sex.length === 0} label="Όλα" onClick={() => setSex([])} />
                <Chip on={sex.includes(1)} label="Άνδρες" onClick={() => toggle(sex, 1, setSex)} />
                <Chip on={sex.includes(2)} label="Γυναίκες" onClick={() => toggle(sex, 2, setSex)} />
              </div>

              <p className="mt-6 text-xs font-bold tracking-wide" style={{ color: MUT }}>ΗΛΙΚΙΑΚΕΣ ΖΩΝΕΣ</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Chip on={bands.length === 0} label="Όλες" onClick={() => setBands([])} />
                {BANDS.map(([v, l]) => (
                  <Chip key={v} on={bands.includes(v)} label={l} onClick={() => toggle(bands, v, setBands)} />
                ))}
              </div>
              <p className="mt-1.5 text-[11px]" style={{ color: MUT }}>Οι έρευνες μετρούν τις ομάδες &lt;25 / 25–39 / 40–54 / 55+ — οι λεπτές ζώνες πατούν στις κοντινότερες.</p>

              <p className="mt-6 text-xs font-bold tracking-wide" style={{ color: MUT }}>ΠΕΡΙΟΧΗ</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <select value={region} onChange={(e) => setRegion(e.target.value)}
                  className="rounded-xl border px-4 py-2.5 text-sm font-semibold outline-none"
                  style={{ borderColor: LINE, background: '#FDFCFA', color: INK }}>
                  {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                  <option value="__free">Άλλη περιοχή…</option>
                </select>
                {region === '__free' && (
                  <input value={regionFree} onChange={(e) => setRegionFree(e.target.value)} placeholder="π.χ. Ξάνθη, Κυκλάδες…"
                    className="rounded-xl border px-4 py-2.5 text-sm outline-none" style={{ borderColor: LINE, background: '#FDFCFA' }} />
                )}
              </div>

            </div>

            <div className="mt-6 flex items-center justify-between">
              <button onClick={() => setStep(1)} className="text-sm font-semibold underline" style={{ color: MUT }}>← Πίσω στις ερωτήσεις</button>
              <button onClick={runGo} disabled={busy === 'run'}
                className="rounded-xl px-8 py-3.5 text-base font-bold disabled:opacity-60" style={{ background: '#141413', color: NEON }}>
                {busy === 'run' ? 'Τρέχει η έρευνα — λίγα δευτερόλεπτα…' : `▶ Τρέξε την έρευνα (n=${n.toLocaleString('el-GR')})`}
              </button>
            </div>
          </div>
        )}

        {/* ΒΗΜΑ 3: Αποτελέσματα */}
        {step === 3 && run && (
          <div className="mt-8" id="report">
            <div className="print-only mb-6 border-b pb-4" style={{ borderColor: LINE }}>
              <p className="text-sm font-bold"><span className="mr-1.5 rounded px-1.5" style={{ background: NEON }}>h</span>hyperadar · Έρευνα</p>
              <p className="mt-2 text-lg font-semibold" style={{ fontFamily: SERIF }}>«{brief}»</p>
              <p className="text-xs" style={{ color: MUT }}>{new Date().toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' })} · hyperadar.eu</p>
            </div>

            <div className="no-print mb-5 flex flex-wrap items-center gap-2 rounded-2xl border bg-white px-4 py-3" style={{ borderColor: LINE }}>
              <span className="mr-1 text-xs font-bold" style={{ color: MUT }}>ΜΟΙΡΑΣΟΥ ΤΗΝ ΕΡΕΥΝΑ</span>
              <button onClick={() => window.print()} className="rounded-xl px-4 py-2 text-sm font-bold" style={{ background: '#141413', color: NEON }}>⤓ PDF</button>
              <button onClick={() => { if (example) { exGate(); return; } setShareOpen((v) => !v); setShareMsg(''); }} className="rounded-xl border px-4 py-2 text-sm font-bold" style={{ borderColor: '#141413', color: INK }}>✉ Στείλε στην ομάδα</button>
              <button onClick={copyLink} className="rounded-xl border px-4 py-2 text-sm font-bold" style={{ borderColor: LINE, color: INK }}>🔗 Αντιγραφή συνδέσμου</button>
              {shareMsg && <span className="text-xs" style={{ color: MUT }}>{shareMsg}</span>}
              {shareOpen && (
                <div className="mt-2 grid w-full gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <input value={shareTo} onChange={(e) => setShareTo(e.target.value)} placeholder="email συνεργατών (έως 5, με κόμμα)"
                    className="rounded-xl border px-3 py-2 text-sm outline-none" style={{ borderColor: LINE }} />
                  <input value={shareNote} onChange={(e) => setShareNote(e.target.value)} placeholder="σύντομο μήνυμα (προαιρετικό)"
                    className="rounded-xl border px-3 py-2 text-sm outline-none" style={{ borderColor: LINE }} />
                  <button onClick={sendEmail} disabled={!shareTo.includes('@')} className="rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50" style={{ background: NEON, color: '#141413' }}>Αποστολή →</button>
                  <p className="text-[11px] sm:col-span-3" style={{ color: MUT }}>Θα λάβουν τα βασικά νούμερα, το συμπέρασμα και σύνδεσμο για ολόκληρη την έρευνα. Αν απαντήσουν, η απάντηση έρχεται σε σένα.</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-semibold" style={{ fontFamily: SERIF }}>Αποτελέσματα έρευνας</h2>
                <p className="mt-1 text-sm" style={{ color: MUT }}>
                  Δείγμα {run.sample.n.toLocaleString('el-GR')} · ±{run.sample.margin_of_error} μονάδες · {run.sample.region}
                  {run.sample.ages?.length ? ` · ${run.sample.ages.join(', ')}` : ''} · {run.sample.sex} · {run.sample.years[0]}–{run.sample.years[1]}
                </p>
                {run.sample.region_note && <p className="text-xs" style={{ color: MUT }}>({run.sample.region_note})</p>}
              </div>
              {(() => {
                const lvl = run.confidence >= 75 ? 3 : run.confidence >= 55 ? 2 : 1;
                const word = lvl === 3 ? 'Ισχυρή' : lvl === 2 ? 'Καλή' : 'Κατευθυντική';
                const meas = run.results.filter((x: any) => x.kind === 'measured').length;
                const mod = run.results.filter((x: any) => x.kind === 'estimate' || x.kind === 'web').length;
                const fg = lvl === 3 ? SRC_STYLE.measured.fg : SRC_STYLE.estimate.fg;
                return (
                  <div className="rounded-2xl border bg-white px-4 py-2.5" style={{ borderColor: LINE }}
                    title="Η τεκμηρίωση δείχνει πόσο από την έρευνα στηρίζεται απευθείας σε μετρήσεις του πάνελ και πόσο στο μοντέλο. Δεν είναι βαθμός ακρίβειας — είναι πλήρης διαφάνεια για την προέλευση κάθε νούμερου.">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wide" style={{ color: MUT }}>Τεκμηρίωση</span>
                      <Bars level={lvl} color={fg} />
                      <span className="text-sm font-bold" style={{ color: fg }}>{word}</span>
                    </div>
                    <p className="mt-0.5 text-[11px]" style={{ color: MUT }}>
                      {meas} {meas === 1 ? 'μετρημένη' : 'μετρημένες'} στο πάνελ · {mod} από το μοντέλο
                    </p>
                  </div>
                );
              })()}
            </div>

            <div className="mt-5 flex flex-col gap-4">
              {run.results.map((r: any, i: number) => {
                const st = SRC_STYLE[r.kind] ?? SRC_STYLE.hypothesis;
                const dist = r.distribution as { label: string; pct: number }[] | null;
                const chartType = !dist ? null : dist.length === 2 ? 'binary' : r.type === 'single' ? 'single' : 'likert';
                return (
                  <div key={i} className="rounded-2xl border bg-white p-5" style={{ borderColor: LINE }}>
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="flex-1">
                        <p className="text-sm font-semibold">Q{i + 1}. {r.text}</p>
                        {r.purpose && <p className="mt-0.5 text-[11px]" style={{ color: MUT }}>{r.purpose}</p>}
                      </div>
                      {(() => {
                        const ev = evidenceOf(r);
                        return (
                          <span title={ev.tip} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-bold"
                            style={{ background: st.bg, color: st.fg }}>
                            <Bars level={ev.level} color={st.fg} />
                            {ev.label}
                          </span>
                        );
                      })()}
                    </div>
                    {r.kpi && (
                      <div className="mt-3 inline-flex items-baseline gap-2 rounded-xl px-3 py-1.5" style={{ background: '#FAF7F2' }}>
                        <span className="text-[11px] font-bold" style={{ color: MUT }}>{r.kpi.label}</span>
                        <span className="text-xl font-bold" style={{ fontFamily: SERIF }}>{r.kpi.value}%</span>
                        {r.kpi.note && <span className="text-[11px]" style={{ color: MUT }}>{r.kpi.note}</span>}
                      </div>
                    )}
                    {chartType === 'binary' && dist && <YesNo dist={dist} />}
                    {chartType === 'single' && dist && <Donut dist={dist} />}
                    {chartType === 'likert' && dist && <LikertBars dist={dist} />}
                    {r.kind === 'hypothesis' && <p className="mt-2 text-sm" style={{ color: MUT }}>{r.note}</p>}
                    {r.kind === 'estimate' && r.rationale && (
                      <p className="mt-3 text-[11px]" style={{ color: MUT }}><b>Πού στηρίζεται:</b> {r.rationale}</p>
                    )}
                    {r.by_age && (
                      <div className="mt-3">
                        <button onClick={() => setByAgeOpen({ ...byAgeOpen, [i]: !byAgeOpen[i] })}
                          className="rounded-full border px-3 py-1 text-[11px] font-bold" style={{ borderColor: LINE, color: INK }}>
                          {byAgeOpen[i] ? '− Κρύψε ανά ηλικία' : '+ Ανά ηλικιακή ομάδα'}
                        </button>
                        {byAgeOpen[i] && <StackedBars byAge={r.by_age} type={r.type} />}
                      </div>
                    )}
                    {r.trend && (
                      <div className="mt-3">
                        <p className="text-[11px] font-bold tracking-wide" style={{ color: MUT }}>ΤΑΣΗ ΣΤΟΝ ΧΡΟΝΟ · μετρημένη</p>
                        <TrendLine points={r.trend} />
                      </div>
                    )}
                    {r.kind === 'measured' && r.crosstab && (
                      <div className="mt-4 flex flex-wrap gap-6 border-t pt-4" style={{ borderColor: LINE }}>
                        <GroupBars rows={r.crosstab.byAge} title="ΑΝΑ ΗΛΙΚΙΑ" />
                        <GroupBars rows={r.crosstab.bySex} title="ΑΝΑ ΦΥΛΟ" />
                        {r.national != null && (
                          <div className="min-w-[120px]">
                            <p className="text-[11px] font-bold tracking-wide" style={{ color: MUT }}>ΕΘΝΙΚΟΣ ΜΕΣΟΣ</p>
                            <p className="mt-2 text-2xl font-bold" style={{ fontFamily: SERIF }}>{r.national}%</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

                        {/* Αναλυτικά διαγράμματα — κλειδωμένα στο Starter */}
            {run.analytics_locked && (
              <div className="no-print mt-8 rounded-3xl border p-6" style={{ borderColor: LINE, background: '#FFFEF8' }}>
                <h3 className="text-xl font-semibold" style={{ fontFamily: SERIF }}>Αναλυτικά διαγράμματα</h3>
                <p className="mt-1 text-sm" style={{ color: MUT }}>Χοάνη αγοραστικής συμπεριφοράς, heatmap ανά ηλικία, χάρτης ανταγωνισμού, radar και σπασίματα ανά ομάδα — περιλαμβάνονται στο <b>Pro</b>.</p>
                <a href="/simulator/pricing" className="mt-3 inline-block rounded-xl px-5 py-2.5 text-sm font-bold" style={{ background: '#141413', color: NEON }}>Αναβάθμιση σε Pro →</a>
              </div>
            )}
            {(run.funnel || run.heatmap || run.bubbles || run.radar) && (
              <div className="mt-8">
                <h3 className="text-xl font-semibold" style={{ fontFamily: SERIF }}>Αναλυτικά διαγράμματα</h3>
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  {run.funnel && (
                    <div className="rounded-2xl border bg-white p-5" style={{ borderColor: LINE }}>
                      <p className="text-xs font-bold tracking-wide" style={{ color: MUT }}>ΧΟΑΝΗ ΑΓΟΡΑΣΤΙΚΗΣ ΣΥΜΠΕΡΙΦΟΡΑΣ</p>
                      <Funnel steps={run.funnel} />
                    </div>
                  )}
                  {run.bubbles && (
                    <div className="rounded-2xl border bg-white p-5" style={{ borderColor: LINE }}>
                      <p className="text-xs font-bold tracking-wide" style={{ color: MUT }}>ΧΑΡΤΗΣ ΑΝΤΑΓΩΝΙΣΜΟΥ · {run.bubbles.category_label}</p>
                      <BubbleMap points={run.bubbles.points} />
                    </div>
                  )}
                  {run.heatmap && (
                    <div className="rounded-2xl border bg-white p-5 lg:col-span-2" style={{ borderColor: LINE }}>
                      <p className="text-xs font-bold tracking-wide" style={{ color: MUT }}>HEATMAP · ΠΟΙΑ ΟΜΑΔΑ ΕΙΝΑΙ ΘΕΡΜΗ ΣΕ ΤΙ</p>
                      <Heatmap groups={run.heatmap.groups} rows={run.heatmap.rows} />
                    </div>
                  )}
                  {run.radar && (
                    <div className="rounded-2xl border bg-white p-5" style={{ borderColor: LINE }}>
                      <p className="text-xs font-bold tracking-wide" style={{ color: MUT }}>RADAR ΑΝΤΑΓΩΝΙΣΤΩΝ</p>
                      <Radar attributes={run.radar.attributes} scores={run.radar.scores} />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Ενέργειες */}
            <div className="no-print mt-7 flex flex-wrap gap-3">
              <button onClick={adviseGo} disabled={busy === 'advise'}
                className="rounded-xl px-6 py-3 text-sm font-bold disabled:opacity-60" style={{ background: '#141413', color: NEON }}>
                {busy === 'advise' ? 'Αναλύω σε βάθος…' : `✦ Η συμβουλή του Hyperadar${me && me.logged_in && !me.features?.advise ? ' · Pro' : ''}`}
              </button>
              <button onClick={personaGo} disabled={busy === 'persona'}
                className="rounded-xl border px-6 py-3 text-sm font-bold disabled:opacity-60" style={{ borderColor: '#141413', color: INK, background: '#fff' }}>
                {busy === 'persona' ? 'Βρίσκω ανθρώπους από το δείγμα…' : '🗣 Μίλα με συνθετική Persona'}
              </button>
              <button onClick={() => window.print()}
                className="rounded-xl border px-6 py-3 text-sm font-bold" style={{ borderColor: LINE, color: INK, background: '#fff' }}>
                ⤓ Λήψη PDF
              </button>
              {me?.plan === 'admin' && !example && (
                <button onClick={saveExample} className="rounded-xl border px-4 py-3 text-xs font-bold" style={{ borderColor: LINE, color: MUT, background: '#fff' }}>
                  {saving || '★ Ορισμός ως δημόσιο παράδειγμα'}
                </button>
              )}
              {example
                ? <a href={'/simulator/signin?mode=up&next=/simulator'} className="no-print ml-auto rounded-xl px-5 py-3 text-sm font-bold" style={{ background: NEON, color: '#141413' }}>Εγγραφή — 4 δωρεάν έρευνες →</a>
                : <button onClick={() => setStep(2)} className="no-print ml-auto text-sm font-semibold underline" style={{ color: MUT }}>← Άλλαξε δείγμα</button>}
            </div>

            {/* Συμβουλή σε βάθος */}
            {advise && (
              <div id="advise" className="mt-6 rounded-3xl border p-6" style={{ borderColor: '#141413', background: '#FFFEF8' }}>
                <p className="text-xs font-bold tracking-wide" style={{ color: MUT }}>Η ΣΥΜΒΟΥΛΗ ΤΟΥ HYPERADAR</p>
                <h3 className="mt-2 text-xl font-semibold" style={{ fontFamily: SERIF }}>{advise.headline}</h3>
                <div className="mt-4 grid gap-5 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-bold" style={{ color: '#1D7A5F' }}>ΤΙ ΔΕΙΧΝΕΙ Η ΕΡΕΥΝΑ</p>
                    <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                      {advise.findings?.map((f: string, i: number) => <li key={i}>• {f}</li>)}
                    </ul>
                  </div>
                  <div>
                    <p className="text-xs font-bold" style={{ color: '#9A4343' }}>ΚΟΚΚΙΝΕΣ ΣΗΜΑΙΕΣ</p>
                    <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                      {advise.risks?.map((f: string, i: number) => <li key={i}>• {f}</li>)}
                    </ul>
                    {advise.segments?.length > 0 && (
                      <>
                        <p className="mt-4 text-xs font-bold" style={{ color: '#8A6400' }}>ΠΟΙΟΙ ΕΙΝΑΙ ΘΕΡΜΟΙ / ΨΥΧΡΟΙ</p>
                        <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                          {advise.segments.map((f: string, i: number) => <li key={i}>• {f}</li>)}
                        </ul>
                      </>
                    )}
                    <p className="mt-4 text-xs font-bold" style={{ color: '#2E5EAA' }}>ΕΠΟΜΕΝΑ ΒΗΜΑΤΑ</p>
                    <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                      {advise.next_steps?.map((f: string, i: number) => <li key={i}>• {f}</li>)}
                    </ul>
                  </div>
                </div>
                <p className="mt-5 text-xs font-bold" style={{ color: MUT }}>ΤΙ ΝΑ ΚΑΝΕΙΣ</p>
                <ol className="mt-2 flex flex-col gap-1.5 text-sm font-medium">
                  {advise.recommendations?.map((f: string, i: number) => <li key={i}>{i + 1}. {String(f).replace(/^\s*\d+[.)]\s*/, '')}</li>)}
                </ol>
              </div>
            )}

            {/* Συνθετικές Personas: επιλογή */}
            {cands.length > 0 && (() => {
              const ST = { positive: { t: 'Θετική', bg: '#E4F2E9', fg: '#1D7A5F' }, neutral: { t: 'Διστακτική', bg: '#FBF0D4', fg: '#8A6400' }, negative: { t: 'Αρνητική', bg: '#F6E3E3', fg: '#9A4343' } } as Record<string, { t: string; bg: string; fg: string }>;
              const Photo = ({ c, big }: { c: any; big?: boolean }) => {
                const ph = photos[c.id];
                const cls = big ? 'h-28 w-28 rounded-2xl' : 'aspect-square w-full rounded-2xl';
                if (ph && ph !== 'loading' && ph !== 'error') return <img src={ph} alt={c.identity?.name} className={`${cls} object-cover`} />;
                if (ph === 'error') return <div className={`${cls} flex items-center justify-center overflow-hidden`} style={{ background: '#F3F1EC' }}><Face seed={c.seed ?? 1} sex={Number(c.profile?.sex) || 1} age={Number(c.identity?.age) || 35} /></div>;
                return <div className={`${cls} animate-pulse`} style={{ background: '#EDEAE2' }} />;
              };
              return (
                <div id="personas" className="no-print mt-6 rounded-3xl border bg-white p-6" style={{ borderColor: LINE }}>
                  <div className="flex flex-wrap items-baseline gap-3">
                    <h3 className="text-xl font-semibold" style={{ fontFamily: SERIF }}>Με ποιον θέλεις να μιλήσεις;</h3>
                    <span className="text-xs" style={{ color: MUT }}>Συνθετικές Personas από το δείγμα σου{multi ? '' : ' · στο Starter διαλέγεις μία'}</span>
                    <span className="ml-auto flex gap-2">
                      <button onClick={() => (example ? exGate() : multi ? setCustomOpen((v) => !v) : setGate({ kind: 'paywall', message: 'Στο Pro διαλέγεις ακριβώς με ποιον θα μιλήσεις: φύλο, ηλικία, πόλη, στάση.', href: '/simulator/pricing' }))}
                        className="rounded-full border px-3 py-1.5 text-xs font-bold" style={{ borderColor: '#141413', color: INK }}>＋ Θέλω κάποιον συγκεκριμένο{multi ? '' : ' · Pro'}</button>
                      {multi && !example && <button onClick={personaGo} disabled={busy === 'persona'} className="rounded-full border px-3 py-1.5 text-xs font-bold" style={{ borderColor: LINE, color: MUT }}>↻ Άλλοι</button>}
                    </span>
                  </div>

                  {gate && (
                    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl px-5 py-3" style={{ background: '#141413', color: '#fff' }}>
                      <p className="flex-1 text-sm">{gate.message}</p>
                      <a href={gate.href} className="rounded-xl px-4 py-2 text-sm font-bold" style={{ background: NEON, color: '#141413' }}>{gate.kind === 'login' ? 'Εγγραφή →' : 'Δες το Pro →'}</a>
                    </div>
                  )}

                  {customOpen && (
                    <div className="mt-4 grid gap-2 rounded-2xl p-4 sm:grid-cols-5" style={{ background: '#FAF7F2' }}>
                      <select value={custom.sex} onChange={(e) => setCustom({ ...custom, sex: e.target.value })} className="rounded-xl border px-3 py-2 text-sm" style={{ borderColor: LINE }}>
                        <option value="">Φύλο: όποιο</option><option value="2">Γυναίκα</option><option value="1">Άνδρας</option>
                      </select>
                      <input type="number" min={18} max={85} value={custom.age} onChange={(e) => setCustom({ ...custom, age: e.target.value })} placeholder="Ηλικία" className="rounded-xl border px-3 py-2 text-sm" style={{ borderColor: LINE }} />
                      <select value={custom.city} onChange={(e) => setCustom({ ...custom, city: e.target.value })} className="rounded-xl border px-3 py-2 text-sm" style={{ borderColor: LINE }}>
                        <option value="">Πόλη: από το δείγμα</option>
                        {REGIONS.filter((r) => r !== 'Πανελλαδικά').map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                      <select value={custom.stance} onChange={(e) => setCustom({ ...custom, stance: e.target.value })} className="rounded-xl border px-3 py-2 text-sm" style={{ borderColor: LINE }}>
                        <option value="positive">Θετικός/ή στο θέμα</option><option value="neutral">Διστακτικός/ή</option><option value="negative">Αρνητικός/ή</option>
                      </select>
                      <button onClick={customGo} disabled={busy === 'custom'} className="rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-60" style={{ background: '#141413', color: NEON }}>{busy === 'custom' ? 'Ψάχνω…' : 'Βρες τον/την →'}</button>
                    </div>
                  )}

                  <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {cands.map((c) => {
                      const st = ST[c.stance] ?? ST.neutral;
                      const active = persona?.id === c.id;
                      const locked = !multi && persona && !active;
                      return (
                        <button key={c.id} onClick={() => pick(c)} className="flex flex-col rounded-2xl border p-3 text-left transition hover:shadow-md"
                          style={{ borderColor: active ? '#141413' : LINE, background: active ? '#FFFEF8' : '#fff', opacity: locked ? 0.55 : 1 }}>
                          <Photo c={c} />
                          <p className="mt-3 font-semibold" style={{ fontFamily: SERIF }}>{c.identity?.name}, {c.identity?.age}</p>
                          <p className="text-xs" style={{ color: MUT }}>{c.identity?.occupation} · {c.profile?.city}</p>
                          <span className="mt-2 w-fit rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: st.bg, color: st.fg }}>{st.t} στάση</span>
                          {c.identity?.view && <p className="mt-2 text-xs italic" style={{ color: INK }}>«{c.identity.view}»</p>}
                          <span className="mt-auto pt-3 text-xs font-bold" style={{ color: INK }}>{active ? '● Μιλάτε τώρα' : locked ? 'Στο Pro μιλάς με όλους' : 'Μίλα μαζί μου →'}</span>
                        </button>
                      );
                    })}
                  </div>

                  {persona && (() => {
                    const st = ST[persona.stance] ?? ST.neutral;
                    return (
                      <div id="persona-chat" className="mt-6 rounded-2xl border p-5" style={{ borderColor: LINE }}>
                        <div className="flex items-start gap-4">
                          <Photo c={persona} big />
                          <div className="flex-1">
                            <p className="text-lg font-semibold" style={{ fontFamily: SERIF }}>{persona.identity?.name}, {persona.identity?.age}</p>
                            <p className="text-sm" style={{ color: MUT }}>{persona.identity?.occupation} · {persona.profile?.city}</p>
                            <span className="mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: st.bg, color: st.fg }}>{st.t} στάση</span>
                            {persona.identity?.bio && <p className="mt-2 text-sm italic" style={{ color: INK }}>«{persona.identity.bio}»</p>}
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {persona.identity?.traits?.map((t: string, i: number) => (
                                <span key={i} className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: '#F3F1EC', color: MUT }}>{t}</span>
                              ))}
                            </div>
                          </div>
                        </div>
                        <p className="mt-3 text-[11px]" style={{ color: MUT }}>{persona.disclaimer}</p>
                        <div className="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto rounded-2xl p-3" style={{ background: '#FAF7F2' }}>
                          {chat.length === 0 && <p className="text-sm" style={{ color: MUT }}>Ρώτησέ τον/την ό,τι θα ρωτούσες σε ποιοτική συνέντευξη — π.χ. «Θα το αγόραζες; Τι θα σε κρατούσε πίσω;»</p>}
                          {chat.map((m, i) => (
                            <div key={i} className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${m.role === 'user' ? 'self-end' : 'self-start'}`}
                              style={m.role === 'user' ? { background: '#141413', color: '#fff' } : { background: '#fff', border: `1px solid ${LINE}` }}>
                              {m.content}
                            </div>
                          ))}
                          {busy === 'chat' && <p className="text-xs" style={{ color: MUT }}>γράφει…</p>}
                        </div>
                        <div className="mt-3 flex gap-2">
                          <input value={msg} onChange={(e) => setMsg(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && chatSend()}
                            placeholder="Γράψε την ερώτησή σου…" className="flex-1 rounded-xl border px-4 py-2.5 text-sm outline-none"
                            style={{ borderColor: LINE, background: '#FDFCFA' }} />
                          <button onClick={chatSend} disabled={busy === 'chat'} className="rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-60"
                            style={{ background: '#141413', color: NEON }}>Στείλε</button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })()}

            <p className="mt-8 text-center text-xs" style={{ color: MUT }}>{run.disclaimer}</p>
          </div>
        )}
      </div>
    </main>
  );
}
