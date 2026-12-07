'use client';

import { useEffect, useState } from 'react';
import { StackedBars, Heatmap, Funnel, TrendLine, BubbleMap, Radar, Face } from './charts';
import HeroVideo from '../hyperadar/HeroVideo';
import Analysis, { type MicroData, personaRow, keyDimension } from './analysis';
import { detectInput, checkBlock, type Issue } from '@/lib/hyperadar/importer';

// Hyperadar Studio — ροή συνθετικής έρευνας σε 4 βήματα:
// Brief → Ερωτηματολόγιο (επεξεργάσιμο) → Δείγμα → Αποτελέσματα
// Αισθητική: λευκό/κρεμ, serif τίτλοι, μαύρα κουμπιά με neon — σαν τη landing.

const NEON = '#D9F21C';
const INK = '#1F1E1B';
const MUT = '#6B675F';
const LINE = '#E8E3D9';
const BG = '#FAF7F2';
const SERIF = 'Literata, Georgia, serif';
// Σύντομος τίτλος έρευνας από το brief: η πρώτη πρόταση, χωρίς «Έρευνα για/σχετικά με», έως ~80 χαρακτήρες
function reportTitle(brief: string): string {
  let t = String(brief || '').replace(/[«»"]/g, '').replace(/\s+/g, ' ').trim();
  t = t.split(/[.;!?]\s|\s[—–-]\s|:\s/)[0] || t;
  t = t.replace(/^(η\s+)?(πανελλαδική\s+)?(έρευνα|μελέτη)\s+(για|σχετικά με|που αφορά|αφορά)\s+/i, '').replace(/^η έρευνα αφορά\s+/i, '').replace(/^(την|τον|το|τις|τους|τα|τη)\s+/i, '');
  t = t.charAt(0).toUpperCase() + t.slice(1);
  if (t.length > 80) t = t.slice(0, 78).replace(/\s+\S*$/, '') + '…';
  return t.replace(/[.;,]$/, '') || 'Συνθετική έρευνα';
}

const SRC_STYLE: Record<string, { bg: string; fg: string; bar: string }> = {
  measured: { bg: '#E4F2E9', fg: '#1D7A5F', bar: '#3E8E6E' },
  web: { bg: '#E6EDFB', fg: '#2E5EAA', bar: '#4C7FD6' },
  estimate: { bg: '#EEEDF8', fg: '#4B4699', bar: '#6E68C2' },
  hypothesis: { bg: '#F3F1EC', fg: '#6B675F', bar: '#B9B4AA' }
};

// Τεκμηρίωση: 4 μπάρες τύπου σήματος — από το ΠΡΑΓΜΑΤΙΚΟ στήριγμα κάθε ερώτησης (όχι από την αυτοαξιολόγηση του μοντέλου)
function evidenceOf(r: any): { level: 0 | 1 | 2 | 3 | 4; label: string; tip: string } {
  if (r.kind === 'measured') return { level: 4, label: `Μετρημένο στο πάνελ${r.n ? ` · n=${Number(r.n).toLocaleString('el-GR')}` : ''}`, tip: 'Απευθείας από τις απαντήσεις πραγματικών ερωτώμενων του πάνελ, στο δείγμα που όρισες.' };
  if (r.kind === 'estimate' || r.kind === 'web') {
    const ev = r.evidence ?? (r.lib_snap ? 'direct' : r.kind === 'web' || r.confidence === 'μέτρια' ? 'indirect' : 'none'); // παλιές αποθηκευμένες έρευνες: χωρίς πεδίο evidence
    if (ev === 'direct') return { level: 3, label: 'Simulated · Hyperadar', tip: 'Πατάει σε πραγματική, δημοσιευμένη μέτρηση για την ίδια ερώτηση στην Ελλάδα.' };
    if (ev === 'indirect') return { level: 2, label: 'Synthetic · Hyperadar', tip: 'Εκτίμηση του μοντέλου με συναφή στοιχεία (παρόμοια ερώτηση, άλλο κοινό ή χώρες με παρόμοιο προφίλ) — όχι μέτρηση της ίδιας ερώτησης.' };
    return { level: 1, label: 'Synthetic · Hyperadar', tip: 'Εκτίμηση του μοντέλου για νέο ερώτημα χωρίς προηγούμενη μέτρηση — δείχνει την κατεύθυνση και τις σχετικές διαφορές.' };
  }
  return { level: 0, label: 'Προτείνεται μέτρηση πεδίου', tip: 'Εδώ δεν δίνουμε νούμερο χωρίς βάση — η ερώτηση σημειώνεται για μέτρηση με πραγματικούς ερωτώμενους.' };
}

function Bars({ level, color }: { level: number; color: string }) {
  return (
    <span className="inline-flex items-end gap-[2px]" aria-hidden>
      {[1, 2, 3, 4].map((k) => (
        <span key={k} className="inline-block w-[3px] rounded-sm"
          style={{ height: 3 + k * 2.5, background: color, opacity: k <= level ? 1 : 0.22 }} />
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
const SIZES = [100, 300, 500, 700, 1000, 2000];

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

// Πολλαπλές απαντήσεις: % ερωτώμενων ανά επιλογή (δεν αθροίζουν 100)
function MultiBars({ dist, color = '#4C7FD6' }: { dist: { label: string; pct: number }[]; color?: string }) {
  const sorted = [...dist].sort((a, b) => b.pct - a.pct);
  const max = Math.max(...sorted.map((d) => d.pct), 1);
  return (
    <div className="mt-3 flex flex-col gap-1.5">
      {sorted.map((d, i) => (
        <div key={i} className="flex items-center gap-3">
          <span className="w-56 text-xs" style={{ color: INK }}>{d.label}</span>
          <div className="h-3.5 flex-1 rounded-full" style={{ background: '#F0EDE6' }}>
            <div className="h-3.5 rounded-full" style={{ width: `${(d.pct / max) * 100}%`, background: color, opacity: 0.55 + 0.45 * (d.pct / max) }} />
          </div>
          <span className="w-14 text-right text-sm font-bold" style={{ color: INK }}>{d.pct}%</span>
        </div>
      ))}
    </div>
  );
}

// Πίνακας: πολλά χαρακτηριστικά στην ίδια κλίμακα → στοιβαγμένη μπάρα ανά γραμμή + Top-2-box + μέσος όρος
function GridView({ rows, scale }: { rows: { row: string; dist: { label: string; pct: number }[]; t2b: number; mean: number }[]; scale: string[] }) {
  const pal = scale.length === 5 ? LIKERT5 : scale.length === 4 ? LIKERT4 : scale.length === 3 ? LIKERT3 : CAT_COLORS;
  const sorted = [...rows].sort((a, b) => b.t2b - a.t2b);
  return (
    <div className="mt-3">
      <div className="mb-2 flex flex-wrap gap-3">
        {scale.map((l, i) => (
          <span key={i} className="flex items-center gap-1 text-[10px]" style={{ color: MUT }}>
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: pal[i] }} />{l}
          </span>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        {sorted.map((r, i) => (
          <div key={i} className="flex items-center gap-3">
            <span className="w-56 text-xs" style={{ color: INK }}>{r.row}</span>
            <div className="flex h-4 flex-1 overflow-hidden rounded-full">
              {r.dist.map((d, k) => <div key={k} style={{ width: `${d.pct}%`, background: pal[k] }} title={`${d.label}: ${d.pct}%`} />)}
            </div>
            <span className="w-16 text-right text-sm font-bold" style={{ color: INK }}>{r.t2b}%</span>
            <span className="w-12 text-right text-[11px]" style={{ color: MUT }}>μ.ό. {r.mean}</span>
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-right text-[10px]" style={{ color: MUT }}>% = δύο υψηλότερες βαθμίδες (Top-2-box) · μ.ό. σε κλίμακα 1–{scale.length}</p>
    </div>
  );
}

// Ανοιχτή ερώτηση: θέματα με % και συνθετικές απαντήσεις
function OpenView({ themes, none }: { themes: { theme: string; pct: number; quotes: string[] }[]; none?: number }) {
  return (
    <div className="mt-3">
      <MultiBars dist={themes.map((t) => ({ label: t.theme, pct: t.pct }))} color="#8A6FC9" />
      {none != null && none > 0 && <p className="mt-1 text-[11px]" style={{ color: MUT }}>Δεν ανέφεραν κάτι / «δεν ξέρω»: {none}%</p>}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {themes.slice(0, 4).flatMap((t) => t.quotes.slice(0, 1).map((q, k) => (
          <p key={t.theme + k} className="rounded-xl px-3 py-2 text-[12px] italic" style={{ background: '#F7F4FC', color: INK }}>«{q}» <span className="not-italic" style={{ color: MUT }}>— {t.theme}</span></p>
        )))}
      </div>
      <p className="mt-1.5 text-[10px]" style={{ color: MUT }}>Συνθετικές απαντήσεις — ενδεικτικές διατυπώσεις του μοντέλου, όχι πραγματικά αποσπάσματα.</p>
    </div>
  );
}

// Αριθμητική ερώτηση: διάμεσος + εύρος + κατανομή
// «Μοίρασε 100%»: μέσο μερίδιο κάθε στοιχείου (+ πόσοι δίνουν 0%)
function SumView({ shares }: { shares: { row: string; pct: number; zero?: number }[] }) {
  const max = Math.max(...shares.map((x) => x.pct), 1);
  return (
    <div className="mt-3 flex flex-col gap-2">
      {shares.map((x, k) => (
        <div key={k}>
          <div className="flex justify-between text-[13px]"><span>{x.row}</span><b>{x.pct}%</b></div>
          <div className="mt-1 h-2.5 rounded-full" style={{ background: '#F0EDE6' }}><div className="h-2.5 rounded-full" style={{ width: `${(x.pct / max) * 100}%`, background: '#141413' }} /></div>
          {x.zero != null && x.zero > 0 && <p className="mt-0.5 text-[10px]" style={{ color: MUT }}>{x.zero}% δίνουν 0% εδώ</p>}
        </div>
      ))}
      <p className="text-[10px]" style={{ color: MUT }}>Μέσο μερίδιο ανά ερωτώμενο — κάθε ερωτώμενος μοιράζει 100%.</p>
    </div>
  );
}

function NumericView({ num, dist }: { num: { median: number; p25: number; p75: number; unit: string }; dist: { label: string; pct: number }[] | null }) {
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-end gap-6">
        <div><p className="text-[11px] font-bold" style={{ color: MUT }}>ΔΙΑΜΕΣΟΣ</p><p className="text-3xl font-bold" style={{ fontFamily: SERIF }}>{num.median} <span className="text-base">{num.unit}</span></p></div>
        <div><p className="text-[11px] font-bold" style={{ color: MUT }}>ΜΕΣΑΙΟ 50%</p><p className="text-lg font-bold">{num.p25} – {num.p75} {num.unit}</p></div>
      </div>
      {dist && <LikertBars dist={dist} />}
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

// ---------- Λήψη CSV (Pro): συγκεντρωτικά αποτελέσματα, έτοιμα για ελληνικό Excel ----------
// Διαχωριστικό «;», δεκαδικό «,», UTF-8 με BOM ώστε να ανοίγει σωστά με ελληνικά.
function buildCsv(run: any, brief: string): string {
  const q = (v: any) => { const t = v == null ? '' : String(v); return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const num = (v: any) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '' : String(Math.round(Number(v) * 10) / 10).replace('.', ','));
  const lines: string[] = [];
  const row = (...cells: any[]) => lines.push(cells.map(q).join(';'));
  const s = run.sample ?? {};
  const groups: string[] = Array.isArray(run.age_groups) ? run.age_groups : [];
  const sexes: string[] = (run.results ?? []).some((r: any) => r.by_sex) ? ['Άνδρες', 'Γυναίκες'] : [];
  row('Hyperadar · Έρευνα');
  row('Ερώτημα', brief);
  row('Ημερομηνία', new Date().toLocaleDateString('el-GR'));
  row('Δείγμα', `${s.n ?? ''} προφίλ`, s.region ?? '', (s.ages ?? []).join(', ') || 'όλες οι ηλικίες', s.sex ?? '', s.years ? `${s.years[0]}–${s.years[1]}` : '');
  row('Ποιοι απαντούν', s.audience ? `Μόνο ${s.audience}` : 'Όλοι οι ενήλικες', s.audience_share ? `≈${s.audience_share}% των ενηλίκων (εκτίμηση)` : '');
  row('Σημείωση', 'Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών. Ποσοστά (%) σε επίπεδο δείγματος — όχι απαντήσεις ανά ερωτώμενο.');
  lines.push('');
  row('ΑΠΟΤΕΛΕΣΜΑΤΑ');
  row('Α/Α', 'Ερώτηση', 'Γραμμή', 'Απάντηση', 'Σύνολο %', ...groups.map((g) => `${g} %`), ...sexes.map((g) => `${g} %`), 'Προέλευση');
  const blank = () => [...groups.map(() => ''), ...sexes.map(() => '')];
  (run.results ?? []).forEach((r: any, i: number) => {
    const src = evidenceOf(r).label; // ίδια ετικέτα με την οθόνη/PDF (Simulated · Hyperadar / Synthetic · Hyperadar)
    const id = `Q${i + 1}`;
    if (r.kind === 'hypothesis') { row(id, r.text, '', '—', '', ...blank(), src); return; }
    if (r.type === 'grid' && Array.isArray(r.grid)) {
      for (const g of r.grid) for (const d of g.dist ?? []) row(id, r.text, g.row, d.label, num(d.pct), ...blank(), src);
      return;
    }
    if (r.type === 'sum' && Array.isArray(r.shares)) {
      for (const x of r.shares) row(id, r.text, x.row, 'Μέσο μερίδιο (σύνολο 100%)', num(x.pct), ...blank(), src);
      return;
    }
    if (r.type === 'open' && Array.isArray(r.themes)) {
      for (const t of r.themes) row(id, r.text, '', t.theme, num(t.pct), ...blank(), src);
      if (r.none_pct) row(id, r.text, '', 'Δεν ανέφεραν κάτι / δεν ξέρω', num(r.none_pct), ...blank(), src);
      return;
    }
    if (r.type === 'numeric' && r.numeric) {
      row(id, r.text, '', `Διάμεσος (${r.numeric.unit ?? ''})`, num(r.numeric.median), ...blank(), src);
      row(id, r.text, '', `Μεσαίο 50%: από`, num(r.numeric.p25), ...blank(), src);
      row(id, r.text, '', `Μεσαίο 50%: έως`, num(r.numeric.p75), ...blank(), src);
    }
    (r.distribution ?? []).forEach((d: any, k: number) => {
      row(id, r.text, '', d.label, num(d.pct), ...groups.map((g) => num(r.by_age?.[g]?.[k]?.pct)), ...sexes.map((g) => num(r.by_sex?.[g]?.[k]?.pct)), src);
    });
    if (r.kpi && r.type !== 'numeric') row(id, r.text, '', `Δείκτης: ${r.kpi.label}`, num(r.kpi.value), ...blank(), src);
  });
  if (run.ab?.variants?.length) {
    const ab = run.ab;
    lines.push('');
    row('ΣΥΓΚΡΙΣΗ ΕΚΔΟΧΩΝ (A/B)', ab.verdict_label, `Διαφορά πρώτης-δεύτερης: ${num(ab.margin)} μονάδες`);
    row('Δείκτης %', ...ab.variants.map((v: any) => `${v.key}. ${v.name}`));
    row('Θα διάλεγαν αυτήν', ...ab.variants.map((v: any) => num(v.preference)));
    row('Τους αρέσει (Αρκετά + Πολύ)', ...ab.variants.map((v: any) => num(v.appeal_t2b)));
    row('Θα το αγόραζαν (Μάλλον + Σίγουρα ναι)', ...ab.variants.map((v: any) => num(v.intent_t2b)));
    row('Διαφορετικό από ό,τι υπάρχει', ...ab.variants.map((v: any) => num(v.unique)));
    row('Πιστευτό', ...ab.variants.map((v: any) => num(v.believable)));
    row('Αξίζει τα λεφτά του', ...ab.variants.map((v: any) => num(v.value)));
    for (const g of Object.keys(ab.by_age ?? {})) row(`Θα διάλεγαν · ${g}`, ...ab.by_age[g].map((x: number) => num(x)));
    row('Δυνατό σημείο', ...ab.variants.map((v: any) => v.strength));
    row('Αδύναμο σημείο', ...ab.variants.map((v: any) => v.weakness));
    if (ab.why) row('Γιατί', ab.why);
  }
  if (run.market_ctx) {
    const c = run.market_ctx;
    lines.push('');
    row('ΠΛΑΙΣΙΟ ΑΓΟΡΑΣ (επίσημα στατιστικά)');
    if (c.category) row('Δαπάνη νοικοκυριών', c.category.label, `${c.category.meur} εκατ. € (${c.category.year})`, c.category.per_hh ? `${c.category.per_hh} € ανά νοικοκυριό τον χρόνο (όλη η δαπάνη του νοικοκυριού στην κατηγορία)` : '', `${num(c.category.share)}% της κατανάλωσης`);
    for (const p of c.prices?.items ?? []) row('Τιμές σε 12 μήνες', p.label, `${num(p.el)}%`, p.eu != null ? `ΕΕ ${num(p.eu)}%` : '', c.prices.month);
    if (c.category?.ratio_rich_poor) row('Πλουσιότερο 20% / φτωχότερο 20%', c.category.label, num(c.category.ratio_rich_poor), c.category.hbs_year);
    if (c.region?.income_index) row('Εισόδημα ανά κάτοικο (Ελλάδα=100)', c.region.name, c.region.income_index, c.region.year);
    if (c.retail) row('Λιανική σε 12 μήνες', c.retail.label, `${num(c.retail.el)}%`, c.retail.month);
  }
  if (Array.isArray(run.funnel) && run.funnel.length) {
    lines.push('');
    row('ΧΟΑΝΗ', 'Στάδιο', '%', 'Ερώτηση');
    for (const f of run.funnel) row('', f.stage, num(f.pct), f.question);
  }
  return '﻿' + lines.join('\r\n');
}
function downloadCsvFile(content: string, name: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------- Πλαίσιο αγοράς: επίσημα νούμερα (τιμές, δαπάνη, εισόδημα, περιοχή, λιανική, τουρισμός) ----------
const MONTHS_EL = ['Ιαν.', 'Φεβ.', 'Μαρ.', 'Απρ.', 'Μάιος', 'Ιούν.', 'Ιούλ.', 'Αύγ.', 'Σεπτ.', 'Οκτ.', 'Νοέ.', 'Δεκ.'];
const monthEl = (m?: string) => { if (!m) return ''; const [y, mm] = m.split('-'); return mm ? `${MONTHS_EL[+mm - 1]} ${y}` : m; };
const gr = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
const sg = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + gr(Math.abs(v));
function MarketCtx({ c }: { c: any }) {
  const tiles: { k: string; big: string; sub: string; tone?: 'up' | 'down' }[] = [];
  if (c.category) tiles.push({ k: 'ΜΕΓΕΘΟΣ ΚΑΤΗΓΟΡΙΑΣ', big: `${Number(c.category.meur).toLocaleString('el-GR')} εκατ. €`,
    sub: `«${c.category.label}» τον χρόνο (${c.category.year})${c.category.with_tourists ? ' · μαζί με τους τουρίστες' : ''}${c.category.per_hh ? ` · ≈ ${Number(c.category.per_hh).toLocaleString('el-GR')} € ανά νοικοκυριό (όλη η δαπάνη του νοικοκυριού στην κατηγορία, όχι ένα πακέτο)` : ''} · ${gr(c.category.share)}% της κατανάλωσης${c.category.eu_share != null ? ` (ΕΕ ${gr(c.category.eu_share)}%)` : ''}` });
  if (c.prices?.items?.length) {
    const p = c.prices.items[0];
    tiles.push({ k: 'ΤΙΜΕΣ ΣΕ 12 ΜΗΝΕΣ', big: `${sg(p.el)}%`, tone: p.el > 0 ? 'up' : 'down',
      sub: `«${p.label}» · ${monthEl(c.prices.month)}${p.eu != null ? ` · ΕΕ ${sg(p.eu)}%` : ''}${c.prices.total ? ` · γενικός πληθωρισμός ${sg(c.prices.total.el)}% (εναρμονισμένος δείκτης, Eurostat)` : ''}` });
  }
  if (c.category?.ratio_rich_poor) tiles.push({ k: 'ΕΙΣΟΔΗΜΑ & ΔΑΠΑΝΗ', big: `${gr(c.category.ratio_rich_poor)}×`,
    sub: `το πλουσιότερο 20% ξοδεύει ${gr(c.category.ratio_rich_poor)} φορές όσο το φτωχότερο 20% σε αυτή την κατηγορία${c.category.kids ? ` · ζευγάρι με παιδιά ${gr(c.category.kids)}× ζευγάρι χωρίς` : ''} (${c.category.hbs_year})` });
  if (c.region?.income_index) tiles.push({ k: 'ΑΓΟΡΑΣΤΙΚΗ ΔΥΝΑΜΗ ΠΕΡΙΟΧΗΣ', big: `${c.region.income_index}`, tone: c.region.income_index >= 100 ? 'up' : 'down',
    sub: `εισόδημα ανά κάτοικο: ${c.region.name} (Ελλάδα = 100, ${c.region.year})${c.region.gdp_index ? ` · ΑΕΠ ανά κάτοικο ${c.region.gdp_index}` : ''}` });
  if (c.retail) tiles.push({ k: 'ΛΙΑΝΙΚΗ ΣΕ 12 ΜΗΝΕΣ', big: `${sg(c.retail.el)}%`, tone: c.retail.el >= 0 ? 'up' : 'down',
    sub: `όγκος πωλήσεων «${c.retail.label}» · ${monthEl(c.retail.month)}${c.retail.eu != null ? ` · ΕΕ ${sg(c.retail.eu)}%` : ''}${c.retail.online != null ? ` · ηλεκτρονικό εμπόριο ${sg(c.retail.online)}%` : ''}` });
  const t = c.region?.tourism ?? c.tourism;
  if (t) tiles.push({ k: 'ΤΟΥΡΙΣΜΟΣ', big: `${gr(t.nights / 1e6)} εκατ.`, tone: (t.change ?? 0) >= 0 ? 'up' : 'down',
    sub: `διανυκτερεύσεις ${c.region?.tourism ? 'στην ' + c.region.name : 'στην Ελλάδα'} (${t.year})${t.change != null ? ` · ${sg(t.change)}% σε έναν χρόνο` : ''}` });
  if (!tiles.length) return null;
  return (
    <div className="mt-5 rounded-2xl border bg-white p-5" style={{ borderColor: LINE }}>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h3 className="text-lg font-semibold" style={{ fontFamily: SERIF }}>Πλαίσιο αγοράς</h3>
        <span className="text-[11px]" style={{ color: MUT }}>επίσημα στατιστικά για την Ελλάδα</span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((x) => (
          <div key={x.k} className="rounded-xl px-4 py-3" style={{ background: '#FAF7F2' }}>
            <p className="text-[10px] font-bold tracking-wide" style={{ color: MUT }}>{x.k}</p>
            <p className="mt-0.5 text-2xl font-bold" style={{ fontFamily: SERIF, color: x.tone === 'up' ? '#2F7A5B' : x.tone === 'down' ? '#B0564F' : INK }}>{x.big}</p>
            <p className="mt-0.5 text-[12px] leading-snug" style={{ color: INK }}>{x.sub}</p>
          </div>
        ))}
      </div>
      {c.category && <p className="mt-2 text-[11px]" style={{ color: MUT }}>Η δαπάνη αφορά την ευρύτερη κατηγορία στην οποία ανήκει το θέμα σου, όχι μόνο το συγκεκριμένο προϊόν. Οι τιμές και η λιανική δείχνουν μεταβολή σε σχέση με τον ίδιο μήνα πέρσι.</p>}
    </div>
  );
}

// ---------- Σύγκριση εκδοχών (A/B) ----------
function AbView({ ab }: { ab: any }) {
  const vs: any[] = ab.variants ?? [];
  const maxPref = Math.max(...vs.map((v) => v.preference));
  const metrics: [string, string][] = [['appeal_t2b', 'Τους αρέσει'], ['intent_t2b', 'Θα το αγόραζαν'], ['unique', 'Διαφορετικό'], ['believable', 'Πιστευτό'], ['value', 'Αξίζει τα λεφτά του']];
  const fmt = (v: any) => (v == null ? '—' : `${String(v).replace('.', ',')}%`);
  const groups = Object.keys(ab.by_age ?? {});
  return (
    <div className="mt-8 rounded-3xl border bg-white p-6" style={{ borderColor: '#141413' }}>
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-xl font-semibold" style={{ fontFamily: SERIF }}>Σύγκριση εκδοχών</h3>
        <span className="rounded-full px-3 py-1 text-[11px] font-bold" style={ab.verdict === 'tie' ? { background: '#F3F1EC', color: MUT } : { background: NEON, color: '#141413' }}>{ab.verdict_label}</span>
      </div>
      <p className="mt-1 text-[12px]" style={{ color: MUT }}>Το ίδιο δείγμα είδε όλες τις εκδοχές. «Αν έπρεπε να διαλέξεις μόνο μία, ποια θα ήταν;»</p>
      <div className="mt-4 flex flex-col gap-2.5">
        {vs.map((v) => (
          <div key={v.key} className="flex items-center gap-3">
            <span className="w-40 shrink-0 text-sm font-semibold sm:w-56">{v.key}. {v.name}{ab.winner === v.key ? ' ★' : ''}</span>
            <div className="h-5 flex-1 rounded-full" style={{ background: '#F0EDE6' }}>
              <div className="h-5 rounded-full" style={{ width: `${Math.min(100, v.preference)}%`, background: v.preference === maxPref && ab.verdict !== 'tie' ? '#141413' : '#B9B4A8' }} />
            </div>
            <span className="w-14 text-right text-sm font-bold">{fmt(v.preference)}</span>
          </div>
        ))}
      </div>
      {ab.why && <p className="mt-4 rounded-xl px-4 py-3 text-sm" style={{ background: '#FAF7F2' }}>{ab.why}</p>}
      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[420px] text-sm">
          <thead>
            <tr>
              <th className="py-2 pr-3 text-left text-[11px] font-bold tracking-wide" style={{ color: MUT }}>ΔΕΙΚΤΗΣ</th>
              {vs.map((v) => <th key={v.key} className="px-2 py-2 text-right text-[12px] font-bold">{v.key}. {v.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {metrics.map(([k, l]) => {
              const best = Math.max(...vs.map((v) => Number(v[k]) || 0));
              return (
                <tr key={k} className="border-t" style={{ borderColor: LINE }}>
                  <td className="py-2 pr-3" style={{ color: INK }}>{l}</td>
                  {vs.map((v) => <td key={v.key} className="px-2 py-2 text-right" style={{ fontWeight: Number(v[k]) === best ? 700 : 400 }}>{fmt(v[k])}</td>)}
                </tr>
              );
            })}
            {groups.map((g) => (
              <tr key={g} className="border-t" style={{ borderColor: LINE }}>
                <td className="py-2 pr-3" style={{ color: MUT }}>Θα διάλεγαν · {g}</td>
                {ab.by_age[g].map((x: number, i: number) => <td key={i} className="px-2 py-2 text-right" style={{ color: MUT }}>{fmt(x)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {vs.map((v) => (
          <div key={v.key} className="rounded-2xl border px-4 py-3 text-[13px]" style={{ borderColor: LINE }}>
            <p className="font-bold">{v.key}. {v.name}</p>
            {v.text && v.text !== v.name && <p className="mt-0.5 text-[12px]" style={{ color: MUT }}>{v.text.slice(0, 160)}{v.text.length > 160 ? '…' : ''}</p>}
            {v.strength && <p className="mt-1.5"><b style={{ color: '#3E8E6E' }}>+</b> {v.strength}</p>}
            {v.weakness && <p className="mt-0.5"><b style={{ color: '#C9637A' }}>−</b> {v.weakness}</p>}
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px]" style={{ color: MUT }}>«Τους αρέσει» = Αρκετά + Πολύ · «Θα το αγόραζαν» = Μάλλον + Σίγουρα ναι · Διαφορά κάτω από 4 μονάδες = ουσιαστικά ισοπαλία · Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών</p>
    </div>
  );
}

export default function Simulator() {
  const [step, setStep] = useState(0);
  const [brief, setBrief] = useState('');
  const [design, setDesign] = useState<any>(null);
  const [qs, setQs] = useState<any[]>([]);
  const [n, setN] = useState(1000);
  const [nText, setNText] = useState<string | null>(null); // ελεύθερο πεδίο μεγέθους δείγματος
  const [bands, setBands] = useState<string[]>([]);
  const [sex, setSex] = useState<number[]>([]);
  const [region, setRegion] = useState('Πανελλαδικά');
  const [regionFree, setRegionFree] = useState('');
  // «Ποιοι απαντούν» (βάση): όλοι οι ενήλικες ή μόνο μια ομάδα — πρόταση του AI από την περιγραφή
  const [audMode, setAudMode] = useState<'all' | 'sub'>('all');
  const [audText, setAudText] = useState('');
  const [audShare, setAudShare] = useState<number | null>(null);
  const [audSug, setAudSug] = useState<{ scope: string; label: string | null; share_pct: number | null; why: string } | null>(null);
  const [audTouched, setAudTouched] = useState(false);
  const [audBusy, setAudBusy] = useState(false);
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
  const [bySexOpen, setBySexOpen] = useState<Record<number, boolean>>({});
  const [err, setErr] = useState('');
  // «Δες ένα παράδειγμα»: πραγματική έρευνα, μόνο για ανάγνωση
  const [example, setExample] = useState(false);
  const [exChats, setExChats] = useState<Record<string, { role: 'user' | 'assistant'; content: string }[]>>({});
  const [saving, setSaving] = useState('');
  // Βαθιά έρευνα (δικό σου ερωτηματολόγιο)
  const [mode, setMode] = useState<'ai' | 'own'>('ai');
  const [deep, setDeep] = useState(false);
  const [importText, setImportText] = useState('');
  // πιστή εισαγωγή: πρόταση όταν στο «Σχεδίασε με AI» επικολληθεί έτοιμο ερωτηματολόγιο + αποτέλεσμα ελέγχου
  const [importOffer, setImportOffer] = useState<{ kind: string; count: number; adds: string[] } | null>(null);
  const [importCheck, setImportCheck] = useState<{ expected: number; got: number; missing: number[]; issues: Issue[]; added: number } | null>(null);
  // «Βελτίωσε με AI» (μόνο πληρωμένο Pro): προτάσεις — εφαρμόζονται ΜΟΝΟ με «Εφάρμοσε»
  const [review, setReview] = useState<{ busy: boolean; list: any[] } | null>(null);
  const paidPro = (m: any) => ['pro', 'custom', 'admin'].includes(m?.plan);
  const reviewGo = async () => {
    if (!paidPro(me)) { proGate('Η «Βελτίωση με AI» — προτάσεις ειδικού για το ερωτηματολόγιό σου, που τις εφαρμόζεις μόνο αν θέλεις — περιλαμβάνεται στο Pro.'); return; }
    const list = qs.filter((q) => !q.screener);
    setReview({ busy: true, list: [] });
    try {
      const d = await api({ action: 'import_review', brief: design?.goal || brief, questions: list });
      if (!d.ok) { setReview(null); if (d.error !== 'login' && d.error !== 'paywall') setErr(d.message ?? 'Η βελτίωση δεν ολοκληρώθηκε — δοκίμασε ξανά.'); return; }
      setReview({ busy: false, list: (d.suggestions ?? []).map((x: any, k: number) => ({ ...x, key: k, status: 'open', target: x.q ? list[x.q - 1]?.id : null })) });
    } catch { setReview(null); setErr('Πρόβλημα σύνδεσης — δοκίμασε ξανά.'); }
  };
  const applySug = (sg: any) => {
    const YN = ['Ναι', 'Όχι'];
    const optsFor = (type: string, given?: string[], prev?: string[]) => (type === 'binary' ? YN : type === 'open' || type === 'numeric' ? [] : given?.length ? given : prev ?? []);
    const uid = () => 'a' + Date.now().toString(36) + Math.floor(Math.random() * 1e4);
    setQs((prev) => {
      const at = sg.target ? prev.findIndex((q) => q.id === sg.target) : -1;
      const cur = at >= 0 ? prev[at] : null;
      const next = prev.slice();
      if (sg.kind === 'add') {
        const nq = { id: uid(), text: sg.text, type: sg.type, options: optsFor(sg.type, sg.options), purpose: '', added_by_ai: true, block: 1e6, screener: false };
        if (at >= 0) next.splice(at + 1, 0, nq); else next.push(nq);
        return next;
      }
      if (!cur) return prev;
      if (sg.kind === 'reword') next[at] = { ...cur, text: sg.text, edited_by_ai: true };
      if (sg.kind === 'options') next[at] = { ...cur, type: sg.type ?? cur.type, options: optsFor(sg.type ?? cur.type, sg.options, cur.options), edited_by_ai: true };
      if (sg.kind === 'type') next[at] = { ...cur, type: sg.type, options: optsFor(sg.type, sg.options, cur.options), edited_by_ai: true };
      if (sg.kind === 'split') {
        const t1 = sg.type ?? cur.type;
        next.splice(at, 1,
          { ...cur, text: sg.text, type: t1, options: optsFor(t1, sg.options, cur.options), edited_by_ai: true },
          { id: uid(), text: sg.second.text, type: sg.second.type ?? t1, options: optsFor(sg.second.type ?? t1, sg.second.options, cur.options), purpose: '', edited_by_ai: true, block: cur.block, section: cur.section, screener: false });
      }
      return next;
    });
    setReview((r) => (r ? { ...r, list: r.list.map((x) => (x.key === sg.key ? { ...x, status: 'applied' } : x)) } : r));
  };
  const proLike = (m: any) => m?.plan === 'pro' || m?.plan === 'custom' || m?.plan === 'admin' || Boolean(m?.trial_next);
  const [importInfo, setImportInfo] = useState<any>(null);
  const [readInfo, setReadInfo] = useState<{ n: number | null; nCap: number | null; sex: number[]; bands: string[]; region: string; qualifier: string | null } | null>(null);
  const [qualifier, setQualifier] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [shared, setShared] = useState(false); // ανοίχτηκε από σύνδεσμο κοινοποίησης
  const [shareId, setShareId] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTo, setShareTo] = useState('');
  const [shareNote, setShareNote] = useState('');
  const [shareMsg, setShareMsg] = useState('');
  const [videoOpen, setVideoOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  // Ανάλυση ανά ερωτώμενο (Pro)
  const [view, setView] = useState<'results' | 'analysis'>('results');
  const [micro, setMicro] = useState<MicroData | null>(null);
  const [grounded, setGrounded] = useState<Record<string, string>>({});
  const [microResults, setMicroResults] = useState<any[] | null>(null); // «Νέα έρευνα»: επιβεβαίωση όταν υπάρχουν αποτελέσματα
  // Σύγκριση εκδοχών (A/B) — Pro
  const [variants, setVariants] = useState<{ name: string; text: string }[]>([]);
  // Η Persona απαντά το ερωτηματολόγιο (ανά Persona)
  const [pSurveys, setPSurveys] = useState<Record<string, { answers: { id: string; q: string; a: string; why: string }[]; summary: string; shown: number }>>({});
  const SIGNUP = 'Κάνε εγγραφή σε 1 λεπτό και παίρνεις 4 δωρεάν έρευνες, έως 100 ερωτώμενοι η καθεμία — την πρώτη με όλα τα Pro. Χωρίς κάρτα, χωρίς χρέωση.';
  const maxN: number = me?.features?.max_n ?? 1000;
  const abAllowed = Boolean(me?.features?.ab || me?.trial_next);
  const csvAllowed = Boolean(me?.features?.csv || run?.trial_pro);
  const abList = variants.filter((v) => v.name.trim() || v.text.trim());
  const proGate = (message: string) => { setGate({ kind: 'paywall', message, href: '/simulator/pricing' }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  // PDF: ο τίτλος του αρχείου/εγγράφου = θέμα της έρευνας + ημερομηνία (όχι «Hyperadar Studio — …»)
  const printGo = () => {
    const old = document.title;
    const d = new Date().toLocaleDateString('el-GR', { day: 'numeric', month: 'numeric', year: 'numeric' }).replace(/\//g, '-');
    document.title = `Hyperadar · ${reportTitle(brief)} · ${d}`.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 120);
    try { window.print(); } finally { setTimeout(() => { document.title = old; }, 1500); }
  };
  const csvGo = () => {
    if (example && !shared) { exGate(); return; }
    if (!csvAllowed) { proGate('Η λήψη των αποτελεσμάτων σε CSV (ανοίγει στο Excel) περιλαμβάνεται στο Pro — τη δοκιμάζεις δωρεάν στην πρώτη σου έρευνα.'); return; }
    const slug = (brief || 'erevna').toLowerCase().replace(/[^0-9a-zα-ωάέήίόύώϊϋΐΰ]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '') || 'erevna';
    downloadCsvFile(buildCsv(run, brief), `hyperadar-${slug}.csv`);
  };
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
  useEffect(() => { setMicro(null); setView('results'); setGrounded({}); setMicroResults(null); }, [run]);
  const analysisGo = async () => {
    setView('analysis');
    if (micro || !run) return;
    if (example) { exGate(); setView('results'); return; }
    setBusy('micro'); setErr('');
    try {
      const results = (run.results ?? []).map((r: any) => ({ id: r.id, text: r.text, type: r.type, kind: r.kind, distribution: r.distribution ?? null, by_age: r.by_age ?? null, by_sex: r.by_sex ?? null, grid: r.grid ?? null, themes: r.themes ? r.themes.map((t: any) => ({ theme: t.theme, pct: t.pct })) : null, max_choices: r.max_choices ?? null, numeric: r.numeric ?? null, shares: r.shares ?? null }));
      const d = await api({ action: 'microdata', brief, results, sample: { ...sampleBody(), n: run.sample?.n ?? n } });
      if (d.ok) { setMicro(d as MicroData); setMicroResults(results); }
      else { setView('results'); if (d.error !== 'login' && d.error !== 'paywall') setErr(d.message ?? 'Η ανάλυση δεν ετοιμάστηκε — δοκίμασε ξανά.'); }
    } catch { setErr('Πρόβλημα σύνδεσης.'); setView('results'); }
    setBusy('');
  };

  const regionValue = () => (region === '__free' ? regionFree.trim() || 'Πανελλαδικά' : region);
  const audienceVal = () => (audMode === 'sub' && audText.trim() ? audText.trim() : null);
  const sampleBody = () => ({ n, bands, sex, region: regionValue(), years, audience: audienceVal(), audience_share: audienceVal() ? audShare : null });
  // πρόταση «Ποιοι απαντούν» μόλις φτάσουμε στο Δείγμα (μία φορά ανά ερωτηματολόγιο)
  useEffect(() => {
    if (step !== 2 || audSug || audBusy || !(brief || design?.goal)) return;
    setAudBusy(true);
    api({ action: 'audience', brief: [design?.title, design?.goal, brief, importInfo?.sample?.qualifier ? `Κριτήριο: ${importInfo.sample.qualifier}` : ''].filter(Boolean).join(' · '), questions: qs.slice(0, 15) })
      .then((d: any) => {
        const a = d?.audience; if (!a) return;
        setAudSug(a);
        if (!audTouched) { if (a.scope === 'sub' && a.label) { setAudMode('sub'); setAudText(a.label); setAudShare(a.share_pct ?? null); } else { setAudMode('all'); } }
      })
      .catch(() => {}).finally(() => setAudBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  const audShareFor = async (label: string) => {
    if (!label.trim()) return;
    try { const d = await api({ action: 'audience', brief: `Η έρευνα αφορά ΜΟΝΟ: ${label}` }); setAudShare(d?.audience?.share_pct ?? null); } catch { /* */ }
  };
  // Όριο δείγματος του πακέτου (δωρεάν: 100) — το μέγεθος δεν ξεπερνά ποτέ ό,τι επιτρέπεται
  useEffect(() => {
    if (me && n > maxN) setN(SIZES.filter((x) => x <= maxN).pop() ?? SIZES[0]);
  }, [me, n, maxN]);

  const designGo = async (force = false) => {
    if (!brief.trim()) return;
    if (me && !me.logged_in) { exGate(); return; }
    // έτοιμο ερωτηματολόγιο στο κουτί της περιγραφής → ΔΕΝ το ξαναγράφουμε· προτείνουμε αυτούσια εισαγωγή
    if (!force) { const det = detectInput(brief); if (det.kind !== 'brief') { setImportOffer({ kind: det.kind, count: det.count, adds: det.adds }); return; } }
    setImportOffer(null); setAudSug(null); setAudTouched(false); setAudMode('all'); setAudText(''); setAudShare(null); setReadInfo(null);
    setDeep(false); setImportInfo(null); setQualifier(null);
    setBusy('design'); setErr(''); setGate(null); setRun(null); setAdvise(null); setPersona(null); setChat([]); setCands([]); setPhotos({}); setPSurveys({});
    try {
      const d = await api({ action: 'design', brief });
      if (d.ok) { setDesign(d); setQs(d.questions); setVariants([]); setStep(1); }
      else if (!d.error || (d.error !== 'login' && d.error !== 'paywall')) setErr(d.message ?? 'Κάτι πήγε στραβά — δοκίμασε ξανά.');
    } catch { setErr('Πρόβλημα σύνδεσης — δοκίμασε ξανά.'); }
    setBusy('');
  };

  // ---- Βαθιά έρευνα ----
  const loadScript = (src: string) => new Promise<void>((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const el = document.createElement('script'); el.src = src; el.onload = () => res(); el.onerror = () => rej(new Error('load')); document.head.appendChild(el);
  });
  const fileToText = async (f: File): Promise<string> => {
    const name = f.name.toLowerCase();
    if (name.endsWith('.txt') || name.endsWith('.md') || name.endsWith('.csv')) return await f.text();
    const buf = await f.arrayBuffer();
    if (name.endsWith('.docx')) {
      await loadScript('https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js');
      const r = await (window as any).mammoth.extractRawText({ arrayBuffer: buf });
      return String(r?.value ?? '');
    }
    if (name.endsWith('.pdf')) {
      const pdfjs: any = await (new Function('u', 'return import(u)'))('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';
      const doc = await pdfjs.getDocument({ data: buf }).promise;
      let out = '';
      for (let p = 1; p <= Math.min(doc.numPages, 40); p++) {
        const page = await doc.getPage(p);
        const tc = await page.getTextContent();
        let line = '', lastY: number | null = null;
        for (const it of tc.items as any[]) {
          const y = it.transform?.[5];
          if (lastY !== null && Math.abs(y - lastY) > 2) { out += line + '\n'; line = ''; }
          line += it.str + (it.hasEOL ? '\n' : ' '); lastY = y;
        }
        out += line + '\n';
      }
      return out;
    }
    throw new Error('type');
  };
  const onFile = async (f?: File | null) => {
    if (!f) return;
    setErr('');
    try { setImportText((await fileToText(f)).slice(0, 60000)); }
    catch { setErr('Δεν μπόρεσα να διαβάσω το αρχείο — δοκίμασε Word (.docx), PDF ή κάνε επικόλληση το κείμενο.'); }
  };
  const importGo = async (textArg?: string) => {
    if (me && !me.logged_in) { exGate(); return; }
    const text = typeof textArg === 'string' ? textArg : importText;
    setBusy('import'); setErr(''); setGate(null); setRun(null); setAdvise(null); setPersona(null); setChat([]); setCands([]); setPhotos({}); setPSurveys({}); setImportCheck(null); setImportOffer(null); setReview(null); setAudSug(null); setAudTouched(false); setAudMode('all'); setAudText(''); setAudShare(null); setReadInfo(null);
    try {
      let d = await api({ action: 'import', text }).catch(() => ({ ok: false }));
      if (!d.ok && d.error !== 'login' && d.error !== 'paywall' && d.error !== 'too_short') d = await api({ action: 'import', text }).catch(() => ({ ok: false, message: 'Πρόβλημα σύνδεσης — δοκίμασε ξανά.' }));
      if (d.ok) {
        // ανάλυση των ερωτήσεων σε μικρά κομμάτια, παράλληλα
        const blocks: any[] = d.blocks ?? [];
        const groups: any[][] = []; for (let i = 0; i < blocks.length; i += 2) groups.push(blocks.slice(i, i + 2));
        let doneB = 0; setProgress({ done: 0, total: blocks.length });
        const parsed: any[] = []; const issues: Issue[] = []; let gi = 0;
        const rules = d.rules ?? [];
        await Promise.all(Array.from({ length: Math.min(6, groups.length) }, async () => {
          while (gi < groups.length) {
            const g = groups[gi++];
            let done = false;
            for (let attempt = 0; attempt < 2 && !done; attempt++) {
              try { const r = await api({ action: 'import_parse', blocks: g, rules }); if (r.ok && r.questions?.length) { parsed.push(...r.questions); issues.push(...(r.issues ?? [])); done = true; } } catch { /* ξανά */ }
            }
            // αν ο server δεν απάντησε: η ερώτηση μεταφέρεται ΑΥΤΟΥΣΙΑ από το κείμενο (κανένα σιωπηλό χάσιμο)
            if (!done) for (const b of g) { const r = checkBlock(b, [], rules); r.questions.forEach((q) => parsed.push({ ...q, block: b.i, section: b.section })); issues.push(...r.issues); }
            doneB += g.length; setProgress({ done: doneB, total: blocks.length });
          }
        }));
        const sortedQ = parsed.sort((a, b) => a.block - b.block);
        sortedQ.forEach((q, k) => {
          if (q.options_from_previous && !(q.options?.length >= 2)) {
            const prev = sortedQ.slice(0, k).reverse().find((x) => (x.type === 'multi' || x.type === 'single') && x.options?.length >= 3);
            if (prev) q.options = prev.options.filter((o: string) => !/κανένα|κανενα|τίποτα/i.test(o));
          }
        });
        let qsAll = sortedQ.map((q) => (q.type === 'open' || q.type === 'numeric' || q.type === 'grid' || q.type === 'sum' || q.options?.length >= 2 ? q : { ...q, type: 'open', options: [] }));
        // «μισό» ερωτηματολόγιο: οι δικές σου μένουν ίδιες· προστίθενται ΜΟΝΟ όσες ζήτησες (σημαδεμένες «Νέα · AI»)
        let added = 0;
        if (d.kind === 'partial' && d.adds?.length) {
          try {
            const c = await api({ action: 'import_complete', brief: d.brief || d.title || '', existing: qsAll, adds: d.adds });
            for (const nq of (c.questions ?? []) as any[]) {
              const at = nq.after ? qsAll.findIndex((q) => (blocks.find((b: any) => b.i === q.block)?.num ?? -1) === nq.after) : -1;
              const item = { ...nq, block: at >= 0 ? qsAll[at].block : 1e6, section: null, screener: false, purpose: '' };
              if (at >= 0) qsAll = [...qsAll.slice(0, at + 1), item, ...qsAll.slice(at + 1)]; else qsAll = [...qsAll, item];
              added++;
            }
          } catch { /* χωρίς προσθήκες */ }
        }
        qsAll = qsAll.map((q, k) => ({ ...q, id: 'd' + (k + 1) }));
        // τελικός έλεγχος: κάθε ερώτηση του κειμένου υπάρχει, με τη σειρά της
        const seen = new Set(qsAll.filter((q: any) => !q.added_by_ai).map((q: any) => q.block));
        const missing = blocks.filter((b: any) => !seen.has(b.i)).map((b: any) => b.num ?? b.i + 1);
        setImportCheck({ expected: blocks.length, got: blocks.length - missing.length, missing, issues, added });
        setProgress(null);
        if (!qsAll.length) { setErr('Δεν μπόρεσα να διαβάσω τις ερωτήσεις — δοκίμασε ξανά.'); setBusy(''); return; }
        setDeep(true); setImportInfo(d); setBrief(d.brief || d.title || ''); setDesign({ goal: d.goal, title: d.title });
        setQs(qsAll); setQualifier(d.sample?.qualifier ?? null);
        setSex(d.sample?.sex ?? []); setBands(d.sample?.bands ?? []);
        const reg = d.sample?.region || 'Πανελλαδικά';
        if (REGIONS.includes(reg)) setRegion(reg); else { setRegion('__free'); setRegionFree(reg); }
        // στοιχεία δείγματος γραμμένα μέσα στο ερωτηματολόγιο → μπαίνουν αυτόματα (με όριο πακέτου) + φαίνονται στην κάρτα «Διάβασα από το κείμενό σου»
        const nAsk = d.sample?.n ? Math.max(100, Math.round(Number(d.sample.n)) || 100) : null;
        if (nAsk) setN(Math.min(nAsk, maxN));
        const qual = d.sample?.qualifier ? String(d.sample.qualifier) : null;
        if (qual) { setAudMode('sub'); setAudText(qual.slice(0, 120)); setAudTouched(true); audShareFor(qual.slice(0, 120)); }
        setReadInfo({ n: nAsk, nCap: nAsk && nAsk > maxN ? maxN : null, sex: d.sample?.sex ?? [], bands: d.sample?.bands ?? [], region: reg, qualifier: qual });
        setStep(1);
      } else if (d.error !== 'login' && d.error !== 'paywall') setErr(d.message ?? 'Δεν μπόρεσα να διαβάσω το ερωτηματολόγιο.');
    } catch { setErr('Πρόβλημα σύνδεσης — δοκίμασε ξανά.'); }
    setBusy('');
  };
  const runDeep = async () => {
    const runnable = qs.filter((q) => !q.screener);
    setBusy('run'); setErr(''); setGate(null); setAdvise(null); setProgress({ done: 0, total: runnable.length });
    try {
      const st = await api({ action: 'deep_start', brief, goal: design?.goal, questions: runnable, sample: sampleBody(), qualifier });
      if (!st.ok) { if (st.error !== 'login' && st.error !== 'paywall') setErr(st.message ?? 'Η έρευνα δεν ξεκίνησε — δοκίμασε ξανά.'); setBusy(''); setProgress(null); return; }
      // κομμάτια ~6 «μονάδων» (πίνακας/ανοιχτή μετράνε περισσότερο)
      const w = (q: any) => (q.type === 'grid' ? Math.max(2, Math.ceil((q.rows?.length ?? 4) / 2)) : q.type === 'open' ? 2 : 1);
      const chunks: any[][] = []; let cur: any[] = [], cw = 0;
      for (const q of runnable) { if (cur.length && (cw + w(q) > 6 || cur.length >= 8)) { chunks.push(cur); cur = []; cw = 0; } cur.push(q); cw += w(q); }
      if (cur.length) chunks.push(cur);
      const byId: Record<string, any> = {}; let done = 0;
      const runChunk = async (c: any[]) => {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const d = await api({ action: 'deep_chunk', job: st.job, questions: c });
            if (d.ok) { d.results.forEach((r: any) => { byId[r.id] = r; }); break; }
          } catch { /* ξαναδοκιμή */ }
        }
        done += c.length; setProgress({ done, total: runnable.length });
      };
      let k = 0;
      await Promise.all(Array.from({ length: Math.min(4, chunks.length) }, async () => { while (k < chunks.length) { const c = chunks[k++]; await runChunk(c); } }));
      // ξαναδοκιμή μία-μία για όσες δεν απαντήθηκαν
      const missing = runnable.filter((q) => !byId[q.id] || byId[q.id].kind === 'hypothesis');
      if (missing.length && missing.length <= 8) {
        await Promise.all(missing.map(async (q) => {
          try { const d = await api({ action: 'deep_chunk', job: st.job, questions: [q] }); if (d.ok && d.results?.[0] && d.results[0].kind !== 'hypothesis') byId[q.id] = d.results[0]; } catch { /* */ }
        }));
      }
      const results = runnable.map((q) => byId[q.id] ?? { ...q, kind: 'hypothesis', source_label: 'Προτείνεται μέτρηση πεδίου', note: 'Αυτό το κομμάτι δεν ολοκληρώθηκε — τρέξε ξανά την έρευνα.' });
      // ολοκλήρωση: έλεγχος ποιότητας σε όλη την έρευνα (μαθηματικά + συνέπεια) → τα διορθωμένα αποτελέσματα
      let fin: any = {};
      for (let attempt = 0; attempt < 2 && !fin.ok; attempt++) { try { fin = await api({ action: 'deep_finalize', job: st.job, results, import_check: importCheck }); } catch { fin = {}; } }
      const finalResults = fin.ok && Array.isArray(fin.results) && fin.results.length === results.length ? fin.results : results;
      setRun({ ok: true, deep: true, title: design?.title, sample: st.sample, market_ctx: st.market_ctx ?? null, age_groups: st.age_groups, ...(fin.ok ? fin : {}), results: finalResults });
      setStep(3);
    } catch { setErr('Πρόβλημα σύνδεσης — δοκίμασε ξανά.'); }
    setBusy(''); setProgress(null);
  };

  const runGo = async () => {
    if (deep) return runDeep();
    setBusy('run'); setErr(''); setGate(null); setAdvise(null);
    try {
      const d = await api({ action: 'run', brief, goal: design?.goal, questions: qs, category: design?.category, category_label: design?.category_label, competitors: design?.competitors ?? [], attributes: design?.attributes ?? [], sample: sampleBody(), variants: abList.length >= 2 ? abList : undefined });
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

  // Νέα έρευνα: καθαρή αρχή (το παράδειγμα/η κοινοποίηση ανοίγουν το Studio από την αρχή)
  const resetAll = () => {
    if (example || shared) { window.location.href = '/simulator'; return; }
    setStep(0); setBrief(''); setDesign(null); setQs([]); setRun(null); setAdvise(null); setPersona(null); setChat([]); setCands([]);
    setPhotos({}); setPSurveys({}); setVariants([]); setDeep(false); setImportInfo(null); setReadInfo(null); setImportText(''); setQualifier(null); setAudSug(null); setAudTouched(false); setAudMode('all'); setAudText(''); setAudShare(null); setImportCheck(null); setReview(null);
    setShareId(''); setShareMsg(''); setShareOpen(false); setErr(''); setGate(null); setMode('ai'); setByAgeOpen({}); setNewOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const newGo = () => { if (run && !example && !shared) setNewOpen((v) => !v); else resetAll(); };

  // Γείωση ομάδων: δημοσιευμένο προφίλ ανά επιλογή (Ελλάδα ή όμοια χώρα) → νέα δεδομένα ανά ερωτώμενο
  const groundGo = async (qid: string): Promise<string> => {
    const r = (run?.results ?? []).find((x: any) => x.id === qid);
    if (!r?.distribution || !microResults) return 'Δεν βρέθηκε η ερώτηση.';
    try {
      const g = await api({ action: 'segment_ground', brief, question: r.text, options: r.distribution.map((d: any) => d.label), dist: r.distribution.map((d: any) => d.pct) });
      if (!g.ok) return g.message ?? 'Δεν έγινε — δοκίμασε ξανά.';
      if (!g.found) return 'Η αναζήτηση στοιχείων δεν ολοκληρώθηκε αυτή τη φορά — πάτα ξανά σε λίγο.';
      // μισό-μισό: εκτίμηση της έρευνας + «σχήμα» από τα δημοσιευμένα στοιχεία (για να μην απομακρυνθεί από το report)
      const blend = (a: any[] | undefined, b: number[] | undefined) => (a && b ? a.map((x: any, k: number) => ({ label: x.label, pct: Math.round((0.5 * x.pct + 0.5 * (b[k] ?? x.pct)) * 10) / 10 }))
        : b ? r.distribution.map((x: any, k: number) => ({ label: x.label, pct: b[k] })) : a);
      const next = microResults.map((x: any) => {
        if (x.id !== qid) return x;
        const by_age: any = {}; for (const lab of Object.keys(g.by_age ?? {})) { if (!r.by_age || r.by_age[lab]) by_age[lab] = blend(r.by_age?.[lab], g.by_age[lab]); }
        const by_sex: any = g.by_sex ? Object.fromEntries(Object.keys(g.by_sex).map((lab) => [lab, blend(r.by_sex?.[lab], g.by_sex[lab])])) : x.by_sex;
        return { ...x, by_age: Object.keys(by_age).length ? by_age : x.by_age, by_sex };
      });
      const d = await api({ action: 'microdata', brief, results: next, sample: { ...sampleBody(), n: run.sample?.n ?? n } });
      if (!d.ok) return d.message ?? 'Δεν έγινε — δοκίμασε ξανά.';
      setMicro(d as MicroData); setMicroResults(next); setGrounded({ ...grounded, [qid]: g.basis === 'category' ? 'category' : 'data' });
      return '';
    } catch { return 'Πρόβλημα σύνδεσης.'; }
  };

  const personaSurveyGo = async () => {
    if (!persona || !run) return;
    if (example) { exGate(); return; }
    const pid = persona.id;
    setBusy('psurvey'); setErr('');
    try {
      const questions = (run.results ?? []).filter((r: any) => r.kind !== 'hypothesis').map((r: any) => ({
        id: r.id, text: r.text, type: r.type, options: r.options, distribution: r.distribution ?? null, by_age: r.by_age ?? null,
        grid: r.grid ?? null, numeric: r.numeric ?? null, themes: r.themes ? r.themes.map((t: any) => ({ theme: t.theme, pct: t.pct })) : null, max_choices: r.max_choices ?? null
      }));
      // Αν υπάρχουν δεδομένα ανά ερωτώμενο, η Persona είναι γραμμή του ίδιου αρχείου (ίδιες απαντήσεις με το CSV)
      const fixed = micro ? personaRow(micro, persona.profile?.age_group, Number(persona.profile?.sex) || 0, persona.stance, Number(persona.seed) || 1) : null;
      const d = await api({ action: 'persona_survey', brief, identity: persona.identity, facts: persona.profile?.facts ?? [], stance: persona.stance, age_group: persona.profile?.age_group, seed: persona.seed, questions, fixed });
      if (d.ok && d.answers?.length) {
        setPSurveys((m) => ({ ...m, [pid]: { answers: d.answers, summary: d.summary, shown: 0 } }));
        // «Ζωντανή» συμπλήρωση: οι απαντήσεις εμφανίζονται μία-μία
        let k = 0;
        const t = setInterval(() => {
          k += 1;
          setPSurveys((m) => (m[pid] ? { ...m, [pid]: { ...m[pid], shown: Math.min(k, m[pid].answers.length) } } : m));
          if (k >= d.answers.length) clearInterval(t);
        }, 260);
      } else if (d.error !== 'login' && d.error !== 'paywall') setErr(d.message ?? 'Η Persona δεν απάντησε — δοκίμασε ξανά.');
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
      const ps = pSurveys[persona.id];
      const d = await api({ action: 'persona_chat', brief, identity: persona.identity, facts: persona.profile?.facts ?? [], history: hist, answers: ps?.answers, summary: ps?.summary });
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
      setShareMsg(`Ο σύνδεσμος: ${shareUrl(id)}`);
      const copied = await Promise.race([
        navigator.clipboard?.writeText(shareUrl(id)).then(() => true).catch(() => false) ?? Promise.resolve(false),
        new Promise<boolean>((r) => setTimeout(() => r(false), 1500))
      ]);
      if (copied) setShareMsg(`✓ Αντιγράφηκε: ${shareUrl(id)}`);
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

  // Βήματα: πηγαίνεις σε όποιο βήμα έχει ήδη περιεχόμενο — μπρος ή πίσω, χωρίς να χάνεται τίποτα
  const canGo = (i: number) => !example && i !== step && (i === 0 || (i <= 2 && qs.length > 0) || (i === 3 && Boolean(run)));
  const StepDot = ({ i, label }: { i: number; label: string }) => (
    <button onClick={() => { if (canGo(i)) setStep(i); }} title={canGo(i) ? `Μετάβαση: ${label}` : undefined}
      className="flex items-center gap-2 text-sm font-semibold"
      style={{ color: step === i ? INK : MUT, cursor: canGo(i) ? 'pointer' : 'default', textDecoration: canGo(i) && step !== i ? 'underline' : 'none', textUnderlineOffset: 3 }}>
      <span className="flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold"
        style={step >= i ? { background: '#141413', color: NEON } : { background: '#EDEAE2', color: MUT }}>{i + 1}</span>
      <span className={step === i ? '' : 'hidden md:inline'}>{label}</span>
    </button>
  );

  return (
    <main className="min-h-screen" style={{ background: BG, color: INK }}>
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          html, body, main { background: #fff !important; color: #1F1E1B !important; }
          body * { visibility: hidden !important; }
          #report, #report * { visibility: visible !important; }
          #report { position: absolute; left: 0; top: 0; width: 100%; background: #fff !important; color: #1F1E1B; }
          .no-print { display: none !important; }
          .print-only { display: block !important; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          @page { size: A4; margin: 12mm 12mm 18mm; }
          #report .rounded-2xl, #report .rounded-3xl, #report table, #report svg { break-inside: avoid; page-break-inside: avoid; }
          #report h2, #report h3 { break-after: avoid; page-break-after: avoid; }
          .print-cover { break-after: page; page-break-after: always; }
        }
        .print-only { display: none; }
        .grid > * { min-width: 0; }` }} />

      {/* Κεφαλίδα */}
      <header className="no-print mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg text-lg font-black" style={{ background: NEON, color: '#141413' }}>h</span>
          <span className="text-lg font-bold tracking-tight">hyperadar</span>
          <span className="ml-2 hidden rounded-full border px-2.5 py-0.5 text-xs font-semibold sm:inline" style={{ borderColor: LINE, color: MUT }}>Studio</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:gap-5">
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
          {me?.logged_in && (step > 0 || example) && (
            <button onClick={newGo} className="rounded-full border px-3 py-1 text-xs font-bold" style={{ borderColor: '#141413', color: INK, background: '#fff' }}>+ Νέα έρευνα</button>
          )}
          <StepDot i={0} label="Ερώτημα" />
          <StepDot i={1} label="Ερωτηματολόγιο" />
          <StepDot i={2} label="Δείγμα" />
          <StepDot i={3} label="Αποτελέσματα" />
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 pb-20 sm:px-6">
        {newOpen && (
          <div className="no-print mb-4 flex flex-wrap items-center gap-2 rounded-2xl border bg-white px-4 py-3 text-sm" style={{ borderColor: '#141413' }}>
            <p className="flex-1 basis-full sm:basis-0">Η τωρινή έρευνα θα κλείσει. Θες πρώτα να κρατήσεις τον σύνδεσμό της;</p>
            <button onClick={async () => { await copyLink(); }} className="rounded-xl border px-3 py-2 text-xs font-bold" style={{ borderColor: LINE, color: INK }}>🔗 Αντιγραφή συνδέσμου</button>
            <button onClick={resetAll} className="rounded-xl px-3 py-2 text-xs font-bold" style={{ background: '#141413', color: NEON }}>Νέα έρευνα →</button>
            <button onClick={() => setNewOpen(false)} className="px-2 py-2 text-xs font-semibold underline" style={{ color: MUT }}>Άκυρο</button>
            {shareMsg && <p className="basis-full text-xs" style={{ color: MUT }}>{shareMsg}</p>}
          </div>
        )}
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
              <p className="basis-full text-sm sm:basis-0 sm:flex-1" style={{ color: MUT }}>{shared ? 'Έρευνα που μοιράστηκαν μαζί σου μέσω Hyperadar. Το ερώτημα:' : 'Μια πραγματική έρευνα του Hyperadar, έτσι ακριβώς όπως θα τη δεις κι εσύ. Το αρχικό ερώτημα:'} <b style={{ color: INK }}>«{brief}»</b></p>
              {!shared && <button onClick={() => setVideoOpen((v) => !v)} className="rounded-xl border px-4 py-2 text-sm font-bold" style={{ borderColor: '#141413', color: INK }}>{videoOpen ? 'Κλείσε το βίντεο' : '▶ Πώς δουλεύει (90″)'}</button>}
              <a href={'/simulator/signin?mode=up&next=/simulator'} className="rounded-xl px-4 py-2 text-sm font-bold" style={{ background: '#141413', color: NEON }}>Κάνε τη δική σου →</a>
            </div>
            {videoOpen && <div className="mt-4"><HeroVideo compact /></div>}
          </div>
        )}
        {busy === 'example' && <p className="mt-10 text-center text-sm" style={{ color: MUT }}>Φορτώνω το παράδειγμα…</p>}

        {run && step < 3 && !example && (
          <div className="no-print mb-4 flex justify-end">
            <button onClick={() => setStep(3)} className="rounded-full px-4 py-1.5 text-xs font-bold" style={{ background: NEON, color: '#141413' }}>Επιστροφή στα αποτελέσματα →</button>
          </div>
        )}

        {/* ΒΗΜΑ 0: Brief */}
        {step === 0 && !example && (
          <div className="mx-auto mt-10 max-w-2xl rounded-3xl border bg-white p-8 shadow-sm" style={{ borderColor: LINE }}>
            <div className="mb-6 grid grid-cols-2 gap-1 rounded-2xl p-1" style={{ background: '#F3F1EC' }}>
              {([['ai', '✦ Σχεδίασε με AI'], ['own', '⤓ Δικό σου ερωτηματολόγιο']] as const).map(([v, l]) => (
                <button key={v} onClick={() => setMode(v)} className="rounded-xl py-2.5 text-sm font-bold"
                  style={mode === v ? { background: '#fff', color: INK, boxShadow: '0 1px 3px rgba(0,0,0,.08)' } : { color: MUT }}>{l}</button>
              ))}
            </div>
            {mode === 'own' ? (
              <>
                <h1 className="text-3xl font-semibold" style={{ fontFamily: SERIF }}>Το δικό σου ερωτηματολόγιο</h1>
                <p className="mt-2 text-sm" style={{ color: MUT }}>
                  Κάνε επικόλληση ή ανέβασε το ερωτηματολόγιό σου (Word, PDF, ή ό,τι σου έφτιαξε ChatGPT/Claude/Gemini). Μπαίνει <b>αυτούσιο</b>: ίδιες ερωτήσεις, ίδια σειρά, ίδια διατύπωση, ίδιες επιλογές — και το ελέγχεις πριν τρέξει.
                </p>
                <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={9}
                  placeholder={'Ε1. Πόσο συχνά…\n- Καθημερινά\n- 2-3 φορές την εβδομάδα\n…'}
                  className="mt-5 w-full rounded-2xl border p-4 text-sm outline-none" style={{ borderColor: LINE, background: '#FDFCFA' }} />
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <label className="cursor-pointer rounded-xl border px-4 py-2.5 text-sm font-bold" style={{ borderColor: '#141413', color: INK }}>
                    ⤒ Ανέβασε Word / PDF
                    <input type="file" accept=".docx,.pdf,.txt" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
                  </label>
                  {importText && <span className="text-xs" style={{ color: MUT }}>{importText.length.toLocaleString('el-GR')} χαρακτήρες</span>}
                </div>
                <button onClick={() => importGo()} disabled={busy === 'import' || importText.trim().length < 80}
                  className="mt-4 w-full rounded-xl py-3.5 text-base font-bold disabled:opacity-50" style={{ background: '#141413', color: NEON }}>
                  {busy === 'import' ? 'Διαβάζω το ερωτηματολόγιο…' : 'Διάβασε το ερωτηματολόγιο →'}
                </button>
                {busy === 'import' && (
                  <div className="mt-3">
                    <div className="flex justify-between text-xs font-bold" style={{ color: MUT }}>
                      <span>{progress ? 'Αναγνωρίζω τις ερωτήσεις…' : 'Βρίσκω ενότητες και ερωτήσεις…'}</span>
                      {progress && <span>{progress.done}/{progress.total}</span>}
                    </div>
                    <div className="mt-1.5 h-2 rounded-full" style={{ background: '#F0EDE6' }}>
                      <div className="h-2 rounded-full transition-all" style={{ width: `${progress ? Math.max(8, (progress.done / Math.max(1, progress.total)) * 100) : 5}%`, background: '#141413' }} />
                    </div>
                  </div>
                )}
                <p className="mt-3 text-center text-xs" style={{ color: MUT }}>Έως 10 ερωτήσεις: 1 πίστωση (όλα τα πακέτα) · 11–50 ερωτήσεις: Βαθιά έρευνα, Pro, 3 πιστώσεις</p>
              </>
            ) : (<>
            <h1 className="text-3xl font-semibold" style={{ fontFamily: SERIF }}>Σχεδίασε την έρευνά σου</h1>
            <p className="mt-2 text-sm" style={{ color: MUT }}>
              Γράψε με δικά σου λόγια τι θέλεις να μάθεις και ποιος είναι ο στόχος σου. Το ερωτηματολόγιο φτιάχνεται αυτόματα — και το πειράζεις πριν τρέξει.
            </p>
            <textarea value={brief} onChange={(e) => { setBrief(e.target.value); setImportOffer(null); }} rows={4}
              placeholder="π.χ. Θέλω να βγάλω νέα craft μπύρα στα 2,50€ για νέους σε μεγάλες πόλεις — αξίζει; Ή: Σκέφτομαι κανάλι με βίντεο εκπαίδευσης σκύλων, τι περιεχόμενο να κάνω;"
              className="mt-5 w-full rounded-2xl border p-4 text-base outline-none"
              style={{ borderColor: LINE, background: '#FDFCFA' }} />
            {importOffer ? (
              <div className="mt-4 rounded-2xl border-2 p-4" style={{ borderColor: '#141413', background: '#F7FBE0' }}>
                <p className="text-sm font-bold">📋 Εντοπίσαμε έτοιμο ερωτηματολόγιο με {importOffer.count} ερωτήσεις.</p>
                <p className="mt-1 text-sm">Θα διατηρήσουμε τις ερωτήσεις και τις επιλογές απαντήσεών σου <b>χωρίς αλλαγές</b>.</p>
                {importOffer.kind === 'partial' && importOffer.adds.length > 0 && (
                  <p className="mt-1 text-sm">Είδαμε και την οδηγία σου «{importOffer.adds[0].slice(0, 90)}» — οι δικές σου ερωτήσεις μένουν αυτούσιες και προσθέτουμε <b>μόνο</b> όσες ζητάς.</p>
                )}
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <button onClick={() => { setImportText(brief); setMode('own'); importGo(brief); }} className="flex-1 rounded-xl py-3 text-sm font-bold" style={{ background: '#141413', color: NEON }}>
                    Εισαγωγή αυτούσιου ερωτηματολογίου →
                  </button>
                  <button onClick={() => designGo(true)} className="rounded-xl border px-4 py-3 text-sm font-bold" style={{ borderColor: '#141413', color: INK }}>
                    Όχι, σχεδίασε νέο με AI
                  </button>
                </div>
              </div>
            ) : (
            <button onClick={() => designGo()} disabled={busy === 'design' || !brief.trim()}
              className="mt-4 w-full rounded-xl py-3.5 text-base font-bold disabled:opacity-50"
              style={{ background: '#141413', color: NEON }}>
              {busy === 'design' ? 'Σχεδιάζω το ερωτηματολόγιο…' : 'Σχεδίασε το ερωτηματολόγιο →'}
            </button>
            )}
            <p className="mt-3 text-center text-xs" style={{ color: MUT }}>Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών · 74.503 πραγματικοί ερωτώμενοι</p>
            {me && !me.logged_in && (
              <p className="mt-2 text-center text-sm"><a href="/simulator?example=1" className="font-semibold underline" style={{ color: INK }}>Θες να δεις πρώτα πώς μοιάζει; Δες ένα παράδειγμα →</a></p>
            )}
            </>)}
          </div>
        )}

        {/* ΒΗΜΑ 1: Ερωτηματολόγιο */}
        {step === 1 && (
          <div className="mt-8">
            <h2 className="text-2xl font-semibold" style={{ fontFamily: SERIF }}>{deep && design?.title ? design.title : 'Το ερωτηματολόγιό σου'}</h2>
            {design?.goal && <p className="mt-1 text-sm" style={{ color: MUT }}>Στόχος: {design.goal}</p>}
            {deep && (() => {
              const nq = qs.filter((q) => !q.screener).length;
              const big = nq > 10;
              const label = ({ text: 'διατύπωση', options: 'επιλογές', type: 'είδος', rebuilt: 'μεταφορά', split: 'χωρισμός', ai_options: 'επιλογές', rule: 'οδηγία σου', converted: 'είδος' } as Record<string, string>);
              return (
              <div className="mt-4 rounded-2xl border px-4 py-3 text-sm" style={{ borderColor: LINE, background: '#FFFEF8' }}>
                <b>{big ? 'Βαθιά έρευνα' : 'Το ερωτηματολόγιό σου'}:</b> {nq} ερωτήσεις · {big ? '3 πιστώσεις' : '1 πίστωση'}
                {importCheck && (
                  <p className="mt-1.5 text-[13px]" style={{ color: importCheck.missing.length ? '#B3261E' : '#2E7D32' }}>
                    {importCheck.missing.length
                      ? `⚠ Βρέθηκαν ${importCheck.got} από τις ${importCheck.expected} ερωτήσεις του κειμένου σου — λείπουν: ${importCheck.missing.map((m) => 'Ε' + m).join(', ')}. Δοκίμασε ξανά «Άλλαξε το ερωτηματολόγιο → Διάβασε».`
                      : `✓ Εισαγωγή αυτούσια: ${importCheck.got}/${importCheck.expected} ερωτήσεις, με την ίδια σειρά, διατύπωση και επιλογές.`}
                    {importCheck.added > 0 && <span style={{ color: INK }}> + {importCheck.added} νέες που ζήτησες (σημειώνονται «Νέα · AI»).</span>}
                  </p>
                )}
                {readInfo && (
                  <p className="mt-1.5 rounded-lg px-3 py-2 text-[13px]" style={{ background: '#F7FBE0', color: INK }}>
                    📋 <b>Διάβασα από το κείμενό σου:</b>{' '}
                    {[readInfo.n ? `Δείγμα ${readInfo.n.toLocaleString('el-GR')}` : null, readInfo.region,
                      readInfo.sex.length === 1 ? (readInfo.sex[0] === 1 ? 'Μόνο άνδρες' : 'Μόνο γυναίκες') : 'Όλα τα φύλα',
                      readInfo.bands.length ? `Ηλικίες ${readInfo.bands.map((b) => b.replace('65plus', '65+').replace('-', '–')).join(', ')}` : null,
                      readInfo.qualifier ? `Κοινό: ${readInfo.qualifier}` : null].filter(Boolean).join(' · ')}
                    {' '}— τα έβαλα στο βήμα «Δείγμα». Άλλαξέ τα αν θέλεις.
                    {readInfo.nCap && <span className="block text-[12px]" style={{ color: '#9A6700' }}>Το πακέτο σου φτάνει τα {readInfo.nCap.toLocaleString('el-GR')} προφίλ — μπήκαν {readInfo.nCap.toLocaleString('el-GR')}.</span>}
                  </p>
                )}
                {importCheck && importCheck.issues.length > 0 && (
                  <details className="mt-1.5 text-[12px]" style={{ color: MUT }}>
                    <summary className="cursor-pointer font-bold" style={{ color: INK }}>Τι προσαρμόστηκε ({importCheck.issues.length}) — δες</summary>
                    <ul className="mt-1 list-disc pl-5">
                      {importCheck.issues.map((x, k) => <li key={k}>{x.num ? `Ε${x.num}` : 'Ερώτηση'} · {label[x.kind] ?? ''}: {x.note}</li>)}
                    </ul>
                  </details>
                )}
                {review?.list.some((x) => x.status === 'applied') && (
                  <p className="mt-1 text-[12px]" style={{ color: INK }}>{(() => { const k = review.list.filter((x) => x.status === 'applied').length; return `+ ${k} ${k === 1 ? 'αλλαγή' : 'αλλαγές'} από τη «Βελτίωση με AI» που ${k === 1 ? 'αποδέχτηκες' : 'αποδέχτηκες'} (σημειώνονται στις ερωτήσεις).`; })()}</p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button onClick={reviewGo} disabled={review?.busy} className="rounded-xl border px-4 py-2 text-sm font-bold disabled:opacity-60" style={{ borderColor: '#141413', color: INK, background: '#fff' }}>
                    {review?.busy ? 'Ο ειδικός διαβάζει το ερωτηματολόγιο…' : `✦ Βελτίωσε με AI — προτάσεις ειδικού${paidPro(me) ? '' : ' · Pro'}`}
                  </button>
                  <span className="text-[12px]" style={{ color: MUT }}>Προαιρετικό · τίποτα δεν αλλάζει αν δεν πατήσεις «Εφάρμοσε».</span>
                </div>
                {review && !review.busy && (
                  <div className="mt-3 flex flex-col gap-2">
                    {review.list.length === 0 && <p className="text-[13px]" style={{ color: '#2E7D32' }}>✓ Ο ειδικός δεν βρήκε κάτι σημαντικό να αλλάξει — το ερωτηματολόγιό σου είναι καλό.</p>}
                    {review.list.map((sg) => {
                      const tq = sg.target ? qs.filter((q) => !q.screener).findIndex((q) => q.id === sg.target) : -1;
                      return (
                        <div key={sg.key} className="rounded-xl border bg-white p-3" style={{ borderColor: sg.status === 'applied' ? '#2E7D32' : LINE, opacity: sg.status === 'ignored' ? 0.5 : 1 }}>
                          <p className="text-[13px] font-bold">{sg.kind === 'add' ? '＋ Νέα ερώτηση' : tq >= 0 ? `Q${tq + 1}` : 'Ερώτηση'} · {sg.title}</p>
                          {sg.why && <p className="mt-0.5 text-[12px]" style={{ color: MUT }}>{sg.why}</p>}
                          {(sg.text || sg.options?.length) && (
                            <div className="mt-1.5 rounded-lg px-2.5 py-1.5 text-[12px]" style={{ background: '#F7FBE0' }}>
                              {sg.text && <p><b>{sg.kind === 'split' ? '1η: ' : ''}</b>{sg.text}</p>}
                              {sg.options?.length > 0 && <p style={{ color: MUT }}>Επιλογές: {sg.options.join(' · ')}</p>}
                              {sg.kind === 'split' && sg.second && <p className="mt-1"><b>2η: </b>{sg.second.text}{sg.second.options?.length ? <span style={{ color: MUT }}> — {sg.second.options.join(' · ')}</span> : null}</p>}
                            </div>
                          )}
                          <div className="mt-2 flex gap-2">
                            {sg.status === 'open' ? (<>
                              <button onClick={() => applySug(sg)} className="rounded-lg px-3 py-1.5 text-[12px] font-bold" style={{ background: '#141413', color: NEON }}>Εφάρμοσε</button>
                              <button onClick={() => setReview((r) => (r ? { ...r, list: r.list.map((x) => (x.key === sg.key ? { ...x, status: 'ignored' } : x)) } : r))} className="rounded-lg border px-3 py-1.5 text-[12px] font-bold" style={{ borderColor: LINE, color: MUT }}>Αγνόησε</button>
                            </>) : <span className="text-[12px] font-bold" style={{ color: sg.status === 'applied' ? '#2E7D32' : MUT }}>{sg.status === 'applied' ? '✓ Εφαρμόστηκε' : 'Αγνοήθηκε'}</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {nq > 50 && (
                  <p className="mt-2 rounded-xl px-3 py-2 text-[13px] font-semibold" style={{ background: '#FDECEA', color: '#B3261E' }}>
                    Το ερωτηματολόγιο έχει {nq} ερωτήσεις — τρέχουν έως 50. Σβήσε με ✕ όσες δεν χρειάζεσαι.
                  </p>
                )}
                {big && nq <= 50 && !(me?.plan === 'pro' || me?.plan === 'custom' || me?.plan === 'admin' || me?.trial_next) && (
                  <p className="mt-2 rounded-xl px-3 py-2 text-[13px] font-semibold" style={{ background: '#FDECEA', color: '#B3261E' }}>
                    Το ερωτηματολόγιό σου έχει {nq} ερωτήσεις — στο πακέτο σου τρέχουν έως 10. Σβήσε με ✕ όσες δεν χρειάζεσαι, ή <a href="/simulator/pricing" className="underline">αναβάθμισε σε Pro</a> για έως 50 (Βαθιά έρευνα).
                  </p>
                )}
                {qs.some((q) => q.screener) && (
                  <p className="mt-1 text-[12px]" style={{ color: MUT }}>
                    Οι ερωτήσεις-φίλτρα ({qs.filter((q) => q.screener).map((q) => q.text.slice(0, 40)).join(' · ')}) έγιναν <b>δείγμα</b> στο επόμενο βήμα{qualifier ? ` · κριτήριο: ${qualifier}` : ''}.
                  </p>
                )}
              </div>
              );
            })()}
            <div className="mt-5 flex flex-col gap-3">
              {qs.map((q, i) => q.screener ? null : (
                <div key={q.id ?? i}>
                {deep && q.section && q.section !== qs.filter((x) => !x.screener)[qs.filter((x) => !x.screener).indexOf(q) - 1]?.section && (
                  <h3 className="mb-2 mt-3 text-base font-semibold" style={{ fontFamily: SERIF }}>{q.section}</h3>
                )}
                <div className="rounded-2xl border bg-white p-4" style={{ borderColor: LINE }}>
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 sm:flex-nowrap">
                    <span className="mt-1 text-xs font-bold" style={{ color: MUT }}>Q{i + 1}</span>
                    <textarea value={q.text} rows={Math.max(1, Math.ceil(q.text.length / 38))}
                      onChange={(e) => setQs(qs.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)))}
                      className="min-w-0 flex-1 basis-[65%] resize-none rounded-lg border-0 bg-transparent text-sm font-semibold leading-snug outline-none sm:hidden" />
                    <input value={q.text}
                      onChange={(e) => setQs(qs.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)))}
                      className="hidden min-w-0 flex-1 rounded-lg border-0 bg-transparent text-sm font-semibold outline-none sm:block" />
                    {(() => {
                      const s = q.link_var ? SRC_STYLE.measured : q.web ? SRC_STYLE.web : SRC_STYLE.estimate;
                      return (
                        <span className="order-last ml-8 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold sm:order-none sm:ml-0"
                          style={{ background: s.bg, color: s.fg }}>
                          <Bars level={q.link_var ? 4 : q.web ? 2 : 1} color={s.fg} />
                          {q.link_var ? 'Μετριέται στο πάνελ' : q.web ? 'Μοντέλο + δημοσιευμένα στοιχεία' : 'Μοντέλο Hyperadar'}
                        </span>
                      );
                    })()}
                    <button onClick={() => setQs(qs.filter((_, k) => k !== i))} className="text-sm font-bold" style={{ color: '#B98585' }}>✕</button>
                  </div>
                  {(q.added_by_ai || q.ai_options || q.edited_by_ai) && (
                    <p className="mt-1 pl-8"><span className="rounded-full px-2 py-0.5 text-[10px] font-extrabold" style={{ background: NEON, color: '#141413' }}>{q.added_by_ai ? 'Νέα · AI (τη ζήτησες)' : q.edited_by_ai ? 'Αλλαγή AI (την αποδέχτηκες)' : 'Επιλογές από AI — έλεγξέ τες'}</span></p>
                  )}
                  {q.purpose && <p className="mt-1 pl-8 text-[12px]" style={{ color: MUT }}>Γιατί: {q.purpose}</p>}
                  <div className="mt-2 flex flex-wrap gap-1.5 pl-8">
                    <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: '#F3F1EC', color: MUT }}>
                      {({ likert: 'ΚΛΙΜΑΚΑ', binary: 'ΝΑΙ/ΟΧΙ', single: 'ΕΠΙΛΟΓΗ', multi: q.max_choices ? `ΠΟΛΛΑΠΛΕΣ · έως ${q.max_choices}` : 'ΠΟΛΛΑΠΛΕΣ', grid: `ΠΙΝΑΚΑΣ · ${q.rows?.length ?? 0} γραμμές`, sum: `ΜΟΙΡΑΣΙΑ 100% · ${q.rows?.length ?? 0} στοιχεία`, open: 'ΑΝΟΙΧΤΗ', numeric: `ΑΡΙΘΜΟΣ${q.unit ? ' · ' + q.unit : ''}` } as Record<string, string>)[q.type] ?? 'ΕΠΙΛΟΓΗ'}
                    </span>
                    {(q.options ?? []).map((o: string, k: number) => (
                      <span key={k} className="rounded-full border px-2.5 py-0.5 text-[11px]" style={{ borderColor: LINE, color: MUT }}>{o}</span>
                    ))}
                  </div>
                  {(q.type === 'grid' || q.type === 'sum') && q.rows?.length > 0 && (
                    <p className="mt-2 pl-8 text-[11px]" style={{ color: MUT }}>Γραμμές: {q.rows.join(' · ')}</p>
                  )}
                  {q.base && <p className="mt-1 pl-8 text-[11px]" style={{ color: MUT }}>Βάση: {q.base}</p>}
                  {q.stimulus && <p className="mt-1 pl-8 text-[11px] italic" style={{ color: MUT }}>Concept: {q.stimulus.slice(0, 160)}{q.stimulus.length > 160 ? '…' : ''}</p>}
                </div>
                </div>
              ))}
            </div>
            {!deep && (
              <div className="mt-5 rounded-2xl border p-4" style={{ borderColor: variants.length ? '#141413' : LINE, background: '#FFFEF8' }}>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold">Σύγκριση εκδοχών (A/B)</p>
                  {!abAllowed && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: '#141413', color: NEON }}>PRO</span>}
                  {abAllowed && me?.trial_next && !me?.features?.ab && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: NEON, color: '#141413' }}>ΔΩΡΕΑΝ ΣΤΗΝ 1η ΕΡΕΥΝΑ</span>}
                </div>
                <p className="mt-1 text-[12px]" style={{ color: MUT }}>Έχεις 2–4 εκδοχές; Δύο ονόματα, δύο τιμές, δύο συσκευασίες ή δύο μηνύματα. Το ίδιο δείγμα τις βλέπει όλες και μαθαίνεις ποια προτιμά — και γιατί.</p>
                {variants.length === 0 ? (
                  <button onClick={() => (abAllowed ? setVariants([{ name: '', text: '' }, { name: '', text: '' }]) : proGate('Η σύγκριση εκδοχών (A/B) περιλαμβάνεται στο Pro — το ίδιο δείγμα αξιολογεί 2 έως 4 εκδοχές σου.'))}
                    className="mt-3 rounded-xl border px-4 py-2 text-sm font-bold" style={{ borderColor: '#141413', color: INK, background: '#fff' }}>+ Πρόσθεσε εκδοχές</button>
                ) : (
                  <div className="mt-3 flex flex-col gap-2.5">
                    {variants.map((v, k) => (
                      <div key={k} className="flex items-start gap-2">
                        <span className="mt-2 w-5 text-sm font-bold">{String.fromCharCode(65 + k)}</span>
                        <div className="grid min-w-0 flex-1 gap-1.5 sm:grid-cols-[1fr_2fr]">
                          <input value={v.name} maxLength={60} placeholder="Σύντομο όνομα, π.χ. «Συσκευασία 500g · 2,49€»"
                            onChange={(e) => setVariants(variants.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)))}
                            className="rounded-lg border px-3 py-2 text-sm outline-none" style={{ borderColor: LINE, background: '#fff' }} />
                          <input value={v.text} maxLength={600} placeholder="Τι βλέπει ο ερωτώμενος: περιγραφή, τιμή, μήνυμα…"
                            onChange={(e) => setVariants(variants.map((x, j) => (j === k ? { ...x, text: e.target.value } : x)))}
                            className="rounded-lg border px-3 py-2 text-sm outline-none" style={{ borderColor: LINE, background: '#fff' }} />
                        </div>
                        <button onClick={() => setVariants(variants.length <= 2 ? [] : variants.filter((_, j) => j !== k))} className="mt-2 text-sm font-bold" style={{ color: '#B98585' }}>✕</button>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center gap-3">
                      {variants.length < 4 && <button onClick={() => setVariants([...variants, { name: '', text: '' }])} className="text-sm font-semibold underline" style={{ color: INK }}>+ Ακόμα μία</button>}
                      <button onClick={() => setVariants([])} className="text-sm font-semibold underline" style={{ color: MUT }}>Χωρίς σύγκριση</button>
                      {abList.length < 2 && <span className="text-[11px]" style={{ color: '#8A3B3B' }}>Συμπλήρωσε τουλάχιστον 2 εκδοχές.</span>}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="mt-6 flex items-center justify-between">
              <button onClick={() => { setStep(0); if (deep) setMode('own'); }} className="text-sm font-semibold underline" style={{ color: MUT }}>← {deep ? 'Άλλαξε το ερωτηματολόγιο' : 'Άλλαξε το ερώτημα'}</button>
              <button onClick={() => setStep(2)} disabled={qs.length < 3 || (deep && (qs.filter((q) => !q.screener).length > 50 || (qs.filter((q) => !q.screener).length > 10 && !proLike(me))))}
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
            <p className="mt-1 text-sm" style={{ color: MUT }}>Το δείγμα στήνεται από τα προφίλ 74.503 πραγματικών ερωτώμενων. Διάλεξε πόσα προφίλ θα έχει και ποιο κοινό αφορά.</p>

            <div className="mt-6 rounded-3xl border-2 bg-white p-6 shadow-sm" style={{ borderColor: '#141413' }}>
              <p className="text-xs font-bold tracking-wide" style={{ color: MUT }}>ΠΟΙΟΙ ΑΠΑΝΤΟΥΝ</p>
              <p className="mt-1 text-sm" style={{ color: MUT }}>Όλα τα ποσοστά της έρευνας θα αφορούν <b style={{ color: INK }}>μόνο</b> αυτή την ομάδα.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {([['all', 'Όλοι οι ενήλικες', 'Γενικός πληθυσμός'], ['sub', 'Μόνο μια ομάδα', 'π.χ. όσοι πίνουν αλκοόλ · όσοι δεν πίνουν · χρήστες AI']] as const).map(([v, t, d]) => (
                  <button key={v} onClick={() => { setAudMode(v); setAudTouched(true); }}
                    className="rounded-2xl border-2 p-4 text-left" style={audMode === v ? { borderColor: '#141413', background: '#F7FBE0' } : { borderColor: LINE, background: '#fff' }}>
                    <p className="flex items-center gap-2 text-sm font-bold">
                      <span className="inline-block h-4 w-4 rounded-full border-2" style={{ borderColor: '#141413', background: audMode === v ? '#141413' : '#fff', boxShadow: audMode === v ? 'inset 0 0 0 3px #F7FBE0' : 'none' }} />{t}
                    </p>
                    <p className="mt-1 pl-6 text-[12px]" style={{ color: MUT }}>{d}</p>
                  </button>
                ))}
              </div>
              {audMode === 'sub' && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold">Μόνο</span>
                  <input value={audText} onChange={(e) => { setAudText(e.target.value); setAudShare(null); setAudTouched(true); }} onBlur={() => audShareFor(audText)}
                    placeholder="όσοι πίνουν αλκοόλ · όσοι δεν πίνουν αλκοόλ · χρήστες εφαρμογών AI · γονείς παιδιών κάτω των 12"
                    className="min-w-0 flex-1 rounded-xl border px-4 py-2.5 text-sm outline-none" style={{ borderColor: '#141413', background: '#FDFCFA' }} />
                </div>
              )}
              {audBusy && <p className="mt-2 text-[12px]" style={{ color: MUT }}>✦ Διαβάζω την περιγραφή σου…</p>}
              {audSug && !audBusy && (
                <p className="mt-2 text-[12px]" style={{ color: MUT }}>
                  ✦ Από την περιγραφή σου: <b style={{ color: INK }}>{audSug.scope === 'sub' && audSug.label ? `μόνο ${audSug.label}` : 'όλοι οι ενήλικες'}</b>
                  {audSug.scope === 'sub' && audSug.share_pct ? ` · ≈${audSug.share_pct}% των ενηλίκων (εκτίμηση)` : ''}
                  {((audSug.scope === 'sub' && (audMode !== 'sub' || audText !== audSug.label)) || (audSug.scope !== 'sub' && audMode !== 'all')) && (
                    <button onClick={() => { if (audSug.scope === 'sub' && audSug.label) { setAudMode('sub'); setAudText(audSug.label); setAudShare(audSug.share_pct ?? null); } else setAudMode('all'); }}
                      className="ml-2 font-bold underline" style={{ color: INK }}>Χρησιμοποίησέ το</button>
                  )}
                </p>
              )}
              {audMode === 'sub' && audText.trim() && (
                <p className="mt-3 inline-block rounded-full px-3 py-1 text-[12px] font-bold" style={{ background: '#141413', color: NEON }}>
                  Βάση: μόνο {audText.trim()}{audShare ? ` · ≈${audShare}% των ενηλίκων` : ''}
                </p>
              )}
            </div>

            <div className="mt-4 rounded-3xl border bg-white p-6 shadow-sm" style={{ borderColor: LINE }}>
              <p className="text-xs font-bold tracking-wide" style={{ color: MUT }}>ΜΕΓΕΘΟΣ ΔΕΙΓΜΑΤΟΣ</p>
              <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-6">
                {SIZES.map((s) => (
                  <button key={s} onClick={() => (s > maxN && me?.logged_in ? proGate(s > 1000 ? 'Δείγμα 2.000 προφίλ υπάρχει στο Pro.' : 'Στη δωρεάν δοκιμή το δείγμα είναι έως 100 προφίλ. Στο Starter φτάνει τα 1.000, στο Pro τα 2.000.') : setN(s))}
                    className="rounded-2xl border px-4 py-3 text-center"
                    style={n === s ? { borderColor: '#141413', background: '#141413', color: '#fff' } : { borderColor: LINE, background: '#FDFCFA' }}>
                    <p className="text-lg font-bold" style={{ color: n === s ? NEON : INK }}>{s.toLocaleString('el-GR')}</p>
                    <p className="text-[11px]" style={{ color: n === s ? '#CFCBC0' : MUT }}>{s > maxN ? (s > 1000 ? '🔒 στο Pro' : '🔒 στο Starter') : 'προφίλ'}</p>
                  </button>
                ))}
              </div>
              {/* ελεύθερος αριθμός, έως το όριο του πακέτου */}
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span style={{ color: MUT }}>ή γράψε όσο θέλεις:</span>
                <input type="number" inputMode="numeric" min={100} max={maxN} step={10}
                  value={nText !== null ? nText : String(n)}
                  onChange={(e) => setNText(e.target.value)}
                  onBlur={() => { const v = Math.round(Number(nText)); if (nText !== null && Number.isFinite(v) && v > 0) { if (v > maxN && me?.logged_in) proGate(maxN >= 2000 ? `Το όριο του πακέτου σου είναι ${maxN.toLocaleString('el-GR')} προφίλ.` : maxN >= 1000 ? 'Έως 2.000 προφίλ υπάρχει στο Pro.' : 'Στη δωρεάν δοκιμή το δείγμα είναι έως 100 προφίλ.'); setN(Math.min(maxN, Math.max(100, v))); } setNText(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                  className="w-28 rounded-xl border px-3 py-2 text-right font-bold outline-none" style={{ borderColor: SIZES.includes(n) ? LINE : '#141413' }} />
                <span style={{ color: MUT }}>προφίλ (100 έως {maxN.toLocaleString('el-GR')})</span>
              </div>
              {me?.logged_in && (
                <p className="mt-2 text-[11px]" style={{ color: MUT }}>Δωρεάν: έως 100 προφίλ ανά έρευνα · Starter έως 1.000 · Pro έως 2.000.</p>
              )}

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
              <button onClick={runGo} disabled={busy === 'run' || (deep && (qs.filter((q) => !q.screener).length > 50 || (qs.filter((q) => !q.screener).length > 10 && !proLike(me))))}
                className="rounded-xl px-8 py-3.5 text-base font-bold disabled:opacity-60" style={{ background: '#141413', color: NEON }}>
                {busy === 'run' ? (deep ? 'Τρέχει η έρευνα…' : 'Τρέχει η έρευνα — λίγα δευτερόλεπτα…') : deep ? (qs.filter((q) => !q.screener).length > 10 ? `▶ Τρέξε τη Βαθιά έρευνα (${qs.filter((q) => !q.screener).length} ερωτήσεις · 3 πιστώσεις)` : `▶ Τρέξε την έρευνα (${qs.filter((q) => !q.screener).length} ερωτήσεις · 1 πίστωση)`) : `▶ Τρέξε την έρευνα (n=${n.toLocaleString('el-GR')}${abList.length >= 2 ? ` · ${abList.length} εκδοχές` : ''})`}
              </button>
            </div>
            {progress && (
              <div className="mt-5 rounded-2xl border bg-white p-4" style={{ borderColor: LINE }}>
                <div className="flex justify-between text-xs font-bold" style={{ color: MUT }}>
                  <span>{progress.done === 0 ? 'Ετοιμάζω το δείγμα και το προφίλ του κοινού…' : 'Απαντούν οι ερωτώμενοι…'}</span>
                  <span>{progress.done}/{progress.total}</span>
                </div>
                <div className="mt-2 h-2.5 rounded-full" style={{ background: '#F0EDE6' }}>
                  <div className="h-2.5 rounded-full transition-all" style={{ width: `${Math.max(4, (progress.done / Math.max(1, progress.total)) * 100)}%`, background: '#141413' }} />
                </div>
                <p className="mt-2 text-[11px]" style={{ color: MUT }}>Μια έρευνα 40+ ερωτήσεων παίρνει συνήθως 1–2 λεπτά.</p>
              </div>
            )}
          </div>
        )}

        {/* ΒΗΜΑ 3: Αποτελέσματα */}
        {step === 3 && run && (
          <div className="mt-8" id="report">
            <div className="print-only print-cover">
              <div style={{ background: '#141413', color: '#fff', borderRadius: 18, padding: '28px 30px 34px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ background: NEON, color: '#141413', borderRadius: 9, width: 34, height: 34, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 20 }}>h</span>
                    <span style={{ fontWeight: 800, fontSize: 20, letterSpacing: -0.3 }}>hyperadar</span>
                  </span>
                  <span style={{ fontSize: 11, color: '#CFCBC0' }}>{new Date().toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
                </div>
                <p style={{ marginTop: 46, fontSize: 11, fontWeight: 800, letterSpacing: 2, color: NEON }}>ΣΥΝΘΕΤΙΚΗ ΕΡΕΥΝΑ{deep ? ' · ΒΑΘΙΑ ΕΡΕΥΝΑ' : ''}</p>
                <h1 style={{ marginTop: 10, fontFamily: SERIF, fontSize: 30, lineHeight: 1.2, fontWeight: 600 }}>{reportTitle(brief)}</h1>
                <p style={{ marginTop: 14, fontSize: 12.5, lineHeight: 1.55, color: '#CFCBC0' }}>{brief}</p>
              </div>
              <div style={{ marginTop: 18, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
                {[
                  ['Δείγμα', `${run.sample.n.toLocaleString('el-GR')} προφίλ`],
                  ['Ποιοι απαντούν', run.sample.audience ? `μόνο ${run.sample.audience}` : 'όλοι οι ενήλικες'],
                  ['Περιοχή', String(run.sample.region ?? 'Πανελλαδικά')],
                  ['Ερωτήσεις', String((run.results ?? []).length)]
                ].map(([k, v]) => (
                  <div key={k} style={{ border: `1px solid ${LINE}`, borderRadius: 12, padding: '10px 12px' }}>
                    <div style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: 1, color: MUT }}>{k.toUpperCase()}</div>
                    <div style={{ marginTop: 3, fontSize: 13, fontWeight: 700 }}>{v}</div>
                  </div>
                ))}
              </div>
              <p style={{ marginTop: 16, fontSize: 10.5, lineHeight: 1.5, color: MUT }}>
                Τα αποτελέσματα είναι συνθετικές εκτιμήσεις του Μοντέλου Hyperadar, γειωμένες σε πραγματικά δεδομένα ερευνών, επίσημα στατιστικά και δημοσιευμένα στοιχεία της αγοράς — όχι μέτρηση πεδίου. Κάθε ερώτηση δείχνει πόσο τεκμηριωμένη είναι.
              </p>
            </div>
            {/* υποσέλιδο σε κάθε σελίδα του PDF (περιθώρια σελίδας του browser), εκτός από το εξώφυλλο */}
            <style dangerouslySetInnerHTML={{ __html: `@media print { @page { @bottom-left { content: "hyperadar · ${reportTitle(brief).replace(/[\\"]/g, ' ').replace(/[\r\n]+/g, ' ')}"; font: 600 8.5px -apple-system, system-ui, sans-serif; color: #6B675F; } @bottom-right { content: "hyperadar.eu · Ένα προϊόν της Viewscope · σελ. " counter(page) " / " counter(pages); font: 8.5px -apple-system, system-ui, sans-serif; color: #6B675F; } } @page :first { @bottom-left { content: none; } @bottom-right { content: none; } } }` }} />

            <div className="no-print mb-5 flex flex-wrap items-center gap-2 rounded-2xl border bg-white px-4 py-3" style={{ borderColor: LINE }}>
              <span className="mr-1 text-xs font-bold" style={{ color: MUT }}>ΜΟΙΡΑΣΟΥ ΤΗΝ ΕΡΕΥΝΑ</span>
              <button onClick={printGo} className="rounded-xl px-4 py-2 text-sm font-bold" style={{ background: '#141413', color: NEON }}>⤓ PDF</button>
              <button onClick={csvGo} className="rounded-xl border px-4 py-2 text-sm font-bold" style={{ borderColor: '#141413', color: INK }}>⤓ CSV{csvAllowed ? '' : ' · Pro'}</button>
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
                  Δείγμα {run.sample.n.toLocaleString('el-GR')} προφίλ · {run.sample.region}
                  {run.sample.ages?.length ? ` · ${run.sample.ages.join(', ')}` : ''} · {run.sample.sex} · {run.sample.years[0]}–{run.sample.years[1]}
                </p>
                {run.sample.region_note && <p className="text-xs" style={{ color: MUT }}>({run.sample.region_note})</p>}
                <p className="mt-2 inline-block rounded-full px-3 py-1 text-[12px] font-bold" style={{ background: '#141413', color: NEON }}>
                  Ποιοι απαντούν: {run.sample.audience ? `μόνο ${run.sample.audience}` : 'όλοι οι ενήλικες'}{run.sample.audience_share ? ` · ≈${run.sample.audience_share}% των ενηλίκων` : ''}
                </p>
                {run.sample.as_of && <p className="mt-1 text-xs" style={{ color: MUT }}>Δοκιμή «σαν τότε»: {run.sample.as_of}</p>}
              </div>
            </div>
            {run.market_ctx && <MarketCtx c={run.market_ctx} />}

            <div className="no-print mt-6 flex flex-col gap-3">
              <div className="flex gap-1 rounded-2xl border p-1.5 text-[15px] font-bold" style={{ borderColor: '#141413', background: '#fff', width: 'fit-content' }}>
                <button onClick={() => setView('results')} className="rounded-xl px-5 py-2.5" style={view === 'results' ? { background: '#141413', color: NEON } : { color: INK }}>📊 Αποτελέσματα</button>
                <button onClick={analysisGo} className="flex items-center gap-2 rounded-xl px-5 py-2.5" style={view === 'analysis' ? { background: '#141413', color: NEON } : { color: INK }}>
                  🔍 Ανάλυση{me?.features?.csv || run.trial_pro ? '' : ' · Pro'}
                  {view !== 'analysis' && <span className="rounded-full px-2 py-0.5 text-[10px] font-extrabold" style={{ background: NEON, color: '#141413' }}>ΝΕΟ</span>}
                </button>
              </div>
              {view === 'results' && (
                <button onClick={analysisGo} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left text-sm"
                  style={{ borderColor: '#141413', background: '#F7FBE0' }}>
                  {(() => { const kd = keyDimension(run.results ?? []); return kd
                    ? <span><b>Ανάλυση:</b> δες όλη την έρευνα ξεχωριστά ανά «{kd.text.slice(0, 80)}» · διασταυρώσεις «Δείξε __ ανά __» · CSV ανά ερωτώμενο για SPSS</span>
                    : <span><b>Ανάλυση:</b> ομάδες πελατών (π.χ. οδηγοί Toyota / Nissan / Mazda) · διασταυρώσεις «Δείξε __ ανά __» · CSV ανά ερωτώμενο για SPSS</span>; })()}
                  <span className="font-bold underline">Άνοιξε την Ανάλυση →</span>
                </button>
              )}
            </div>
            {view === 'analysis' && (busy === 'micro'
              ? <p className="mt-6 text-center text-sm" style={{ color: MUT }}>Ετοιμάζω τους συνθετικούς ερωτώμενους…</p>
              : micro ? <Analysis micro={micro} brief={brief} onGround={groundGo} grounded={grounded} evidence={Object.fromEntries((run.results ?? []).map((r: any) => [r.id, evidenceOf(r).label]))} /> : null)}

            {view === 'results' && (<>
            {/* υπόμνημα ετικετών (και στο PDF) */}
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl px-4 py-2.5 text-[11px]" style={{ background: '#FAF7F2', color: MUT }}>
              <span className="inline-flex items-center gap-1.5"><Bars level={3} color={INK} /><b style={{ color: INK }}>Simulated · Hyperadar</b> πατάει σε πραγματική μέτρηση για την ίδια ερώτηση</span>
              <span className="inline-flex items-center gap-1.5"><Bars level={2} color={INK} /><b style={{ color: INK }}>Synthetic · Hyperadar</b> εκτίμηση με συναφή στοιχεία</span>
              <span className="inline-flex items-center gap-1.5"><Bars level={1} color={INK} /><b style={{ color: INK }}>Synthetic · Hyperadar</b> εκτίμηση για νέο ερώτημα — δείχνει κατεύθυνση</span>
            </div>
            <div className="mt-5 flex flex-col gap-4">
              {run.results.map((r: any, i: number) => {
                const st = SRC_STYLE[r.kind] ?? SRC_STYLE.hypothesis;
                const dist = r.distribution as { label: string; pct: number }[] | null;
                const chartType = !dist ? null : dist.length === 2 ? 'binary' : r.type === 'single' ? 'single' : 'likert';
                return (
                  <div key={i}>
                  {r.section && r.section !== run.results[i - 1]?.section && (
                    <h3 className="mb-3 mt-4 text-lg font-semibold" style={{ fontFamily: SERIF }}>{r.section}</h3>
                  )}
                  <div className="rounded-2xl border bg-white p-5" style={{ borderColor: LINE }}>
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
                    {r.kpi && r.type !== 'numeric' && (
                      <div className="mt-3 inline-flex items-baseline gap-2 rounded-xl px-3 py-1.5" style={{ background: '#FAF7F2' }}>
                        <span className="text-[11px] font-bold" style={{ color: MUT }}>{r.kpi.label}</span>
                        <span className="text-xl font-bold" style={{ fontFamily: SERIF }}>{r.kpi.value}{r.kpi.unit ? ` ${r.kpi.unit}` : '%'}</span>
                        {r.kpi.note && <span className="text-[11px]" style={{ color: MUT }}>{r.kpi.note}</span>}
                      </div>
                    )}
                    {r.base && <p className="mt-1 text-[11px]" style={{ color: MUT }}>Βάση: {r.base}</p>}
                    {r.stimulus && r.stimulus !== run.results[i - 1]?.stimulus && (
                      <div className="mt-3 rounded-xl border-l-4 px-4 py-3 text-[13px]" style={{ borderColor: '#141413', background: '#FAF7F2' }}>
                        <p className="text-[10px] font-bold tracking-wide" style={{ color: MUT }}>CONCEPT ΠΟΥ ΔΙΑΒΑΣΑΝ</p>
                        <p className="mt-1 whitespace-pre-line">{r.stimulus}</p>
                      </div>
                    )}
                    {r.type === 'multi' && dist && <><MultiBars dist={dist} /><p className="mt-1 text-[10px]" style={{ color: MUT }}>Πολλαπλές απαντήσεις{r.max_choices ? ` (έως ${r.max_choices})` : ''} — τα ποσοστά δεν αθροίζουν 100.</p></>}
                    {r.type === 'grid' && r.grid && <GridView rows={r.grid} scale={r.options} />}
                    {r.type === 'sum' && r.shares && <SumView shares={r.shares} />}
                    {r.type === 'open' && r.themes && <OpenView themes={r.themes} none={r.none_pct} />}
                    {r.type === 'numeric' && r.numeric && <NumericView num={r.numeric} dist={dist} />}
                    {!['multi', 'grid', 'open', 'numeric', 'sum'].includes(r.type) && chartType === 'binary' && dist && <YesNo dist={dist} />}
                    {!['multi', 'grid', 'open', 'numeric', 'sum'].includes(r.type) && chartType === 'single' && dist && <Donut dist={dist} />}
                    {!['multi', 'grid', 'open', 'numeric', 'sum'].includes(r.type) && chartType === 'likert' && dist && <LikertBars dist={dist} />}
                    {r.kind === 'hypothesis' && <p className="mt-2 text-sm" style={{ color: MUT }}>{r.note}</p>}
                    {r.kind === 'estimate' && r.rationale && (
                      <p className="mt-3 text-[11px]" style={{ color: MUT }}><b>Πού στηρίζεται:</b> {r.rationale}</p>
                    )}
                    {(r.by_age || r.by_sex) && (
                      <div className="no-print mt-3">
                        <div className="flex flex-wrap gap-2">
                          {r.by_age && <button onClick={() => setByAgeOpen({ ...byAgeOpen, [i]: !byAgeOpen[i] })}
                            className="rounded-full border px-3 py-1 text-[11px] font-bold" style={{ borderColor: LINE, color: INK }}>
                            {byAgeOpen[i] ? '− Κρύψε ανά ηλικία' : '+ Ανά ηλικιακή ομάδα'}
                          </button>}
                          {r.by_sex && <button onClick={() => setBySexOpen({ ...bySexOpen, [i]: !bySexOpen[i] })}
                            className="rounded-full border px-3 py-1 text-[11px] font-bold" style={{ borderColor: LINE, color: INK }}>
                            {bySexOpen[i] ? '− Κρύψε ανά φύλο' : '+ Ανά φύλο'}
                          </button>}
                        </div>
                        {byAgeOpen[i] && r.by_age && <StackedBars byAge={r.by_age} type={r.type} />}
                        {bySexOpen[i] && r.by_sex && <StackedBars byAge={r.by_sex} type={r.type} />}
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
                  </div>
                );
              })}
            </div>

            {run.ab?.variants?.length >= 2 && <AbView ab={run.ab} />}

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
              <button onClick={printGo}
                className="rounded-xl border px-6 py-3 text-sm font-bold" style={{ borderColor: LINE, color: INK, background: '#fff' }}>
                ⤓ Λήψη PDF
              </button>
              <button onClick={csvGo}
                className="rounded-xl border px-6 py-3 text-sm font-bold" style={{ borderColor: LINE, color: INK, background: '#fff' }}>
                ⤓ Λήψη CSV{csvAllowed ? '' : ' · Pro'}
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
                      {advise.findings?.map((f: string, i: number) => <li key={i}>• {String(f).replace(/^\s*\d+[.)]\s*/, '')}</li>)}
                    </ul>
                  </div>
                  <div>
                    <p className="text-xs font-bold" style={{ color: '#9A4343' }}>ΚΟΚΚΙΝΕΣ ΣΗΜΑΙΕΣ</p>
                    <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                      {advise.risks?.map((f: string, i: number) => <li key={i}>• {String(f).replace(/^\s*\d+[.)]\s*/, '')}</li>)}
                    </ul>
                    {advise.segments?.length > 0 && (
                      <>
                        <p className="mt-4 text-xs font-bold" style={{ color: '#8A6400' }}>ΠΟΙΟΙ ΕΙΝΑΙ ΘΕΡΜΟΙ / ΨΥΧΡΟΙ</p>
                        <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                          {advise.segments.map((f: string, i: number) => <li key={i}>• {String(f).replace(/^\s*\d+[.)]\s*/, '')}</li>)}
                        </ul>
                      </>
                    )}
                    <p className="mt-4 text-xs font-bold" style={{ color: '#2E5EAA' }}>ΕΠΟΜΕΝΑ ΒΗΜΑΤΑ</p>
                    <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                      {advise.next_steps?.map((f: string, i: number) => <li key={i}>• {String(f).replace(/^\s*\d+[.)]\s*/, '')}</li>)}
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
                        {!pSurveys[persona.id] && (
                          <button onClick={personaSurveyGo} disabled={busy === 'psurvey'}
                            className="mt-3 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60" style={{ background: NEON, color: '#141413' }}>
                            {busy === 'psurvey' ? 'Συμπληρώνει το ερωτηματολόγιο…' : '📋 Να απαντήσει το ερωτηματολόγιο'}
                          </button>
                        )}
                        <div className="mt-4 flex max-h-[32rem] flex-col gap-2 overflow-y-auto rounded-2xl p-3" style={{ background: '#FAF7F2' }}>
                          {(() => {
                            const ps = pSurveys[persona.id];
                            if (!ps) return null;
                            const done = ps.shown >= ps.answers.length;
                            return (
                              <>
                                <div className="max-w-[92%] self-start rounded-2xl border bg-white px-4 py-3 text-sm" style={{ borderColor: LINE }}>
                                  <p className="text-[11px] font-bold tracking-wide" style={{ color: MUT }}>ΟΙ ΑΠΑΝΤΗΣΕΙΣ ΜΟΥ ΣΤΟ ΕΡΩΤΗΜΑΤΟΛΟΓΙΟ · {Math.min(ps.shown, ps.answers.length)}/{ps.answers.length}</p>
                                  <ol className="mt-2 flex flex-col gap-2">
                                    {ps.answers.slice(0, ps.shown).map((x, k) => (
                                      <li key={x.id + k}>
                                        <p className="text-[12px]" style={{ color: MUT }}>Q{k + 1}. {x.q}</p>
                                        <p className="font-semibold">→ {x.a}</p>
                                        {x.why && <p className="text-[12px] italic" style={{ color: INK }}>«{x.why}»</p>}
                                      </li>
                                    ))}
                                  </ol>
                                  {!done && <p className="mt-2 text-xs" style={{ color: MUT }}>συμπληρώνει…</p>}
                                </div>
                                {done && ps.summary && (
                                  <div className="max-w-[92%] self-start rounded-2xl px-4 py-3 text-sm" style={{ background: '#141413', color: '#fff' }}>
                                    <p className="text-[11px] font-bold tracking-wide" style={{ color: NEON }}>ΠΕΡΙΛΗΨΗ</p>
                                    <p className="mt-1">{ps.summary}</p>
                                    <p className="mt-2 text-[11px]" style={{ color: '#CFCBC0' }}>Οι επιλογές της ακολουθούν τα αποτελέσματα της έρευνας για την ομάδα της. Τώρα ρώτα «γιατί» — θυμάται τι απάντησε.</p>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                          {chat.length === 0 && !pSurveys[persona.id] && <p className="text-sm" style={{ color: MUT }}>Ρώτησέ τον/την ό,τι θα ρωτούσες σε ποιοτική συνέντευξη — π.χ. «Θα το αγόραζες; Τι θα σε κρατούσε πίσω;» — ή βάλε την να απαντήσει πρώτα όλο το ερωτηματολόγιο.</p>}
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

            <div className="no-print mt-6 text-center">
              <button onClick={() => { analysisGo(); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="rounded-xl px-5 py-3 text-sm font-bold" style={{ background: '#141413', color: NEON }}>
                🔍 Συνέχισε στην Ανάλυση: ομάδες πελατών, διασταυρώσεις, CSV για SPSS →
              </button>
            </div>
            </>)}
            <p className="mt-8 text-center text-xs" style={{ color: MUT }}>{run.disclaimer}</p>
          </div>
        )}
      </div>
    </main>
  );
}
