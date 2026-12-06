'use client';

// Hyperadar — εργαλειοθήκη διαγραμμάτων έρευνας αγοράς (καθαρό SVG, χωρίς βιβλιοθήκες)
// Stacked bars · Heatmap · Funnel · Γραμμή τάσης · Χάρτης ανταγωνισμού (bubble) · Radar

const INK = '#1F1E1B';
const MUT = '#6B675F';
const LINE = '#E8E3D9';
const SERIF = 'Literata, Georgia, serif';
export const CAT_COLORS = ['#141413', '#D9A62E', '#3E8E6E', '#4C7FD6', '#C9637A', '#8A7BD6', '#E3A08A'];
const LIKERT5 = ['#C9637A', '#E3A08A', '#CFCBC0', '#8FC2A9', '#3E8E6E'];
const LIKERT4 = ['#C9637A', '#E3A08A', '#8FC2A9', '#3E8E6E'];
const LIKERT3 = ['#C9637A', '#CFCBC0', '#3E8E6E'];

type D = { label: string; pct: number };
export function paletteFor(type: string, n: number) {
  if (type === 'likert') return n === 5 ? LIKERT5 : n === 4 ? LIKERT4 : n === 3 ? LIKERT3 : CAT_COLORS;
  return CAT_COLORS;
}

// 100% stacked bars — μία μπάρα ανά ηλικιακή ομάδα
export function StackedBars({ byAge, type }: { byAge: Record<string, D[]>; type: string }) {
  const groups = Object.keys(byAge);
  const first = byAge[groups[0]] ?? [];
  const pal = paletteFor(type, first.length);
  const sexes = groups.some((g) => /Άνδρ|Γυναίκ/.test(g));
  const note = sexes
    ? (type === 'multi' ? 'Κάθε μπάρα: το % των ανδρών / των γυναικών που επέλεξε αυτή την απάντηση (πολλές απαντήσεις). Δεν δείχνει πόσοι άνδρες και γυναίκες είναι στο δείγμα.'
      : 'Κάθε μπάρα = 100% των ανδρών / 100% των γυναικών: τι απάντησαν οι άνδρες και τι οι γυναίκες. Δεν δείχνει πόσοι άνδρες και γυναίκες είναι στο δείγμα.')
    : (type === 'multi' ? 'Κάθε μπάρα: το % της ηλικιακής ομάδας που επέλεξε αυτή την απάντηση (πολλές απαντήσεις).' : 'Κάθε μπάρα = 100% της ηλικιακής ομάδας.');
  // πολλές απαντήσεις: τα ποσοστά δεν αθροίζουν 100 → μία γραμμή ανά απάντηση, μία μπάρα ανά ομάδα (όχι στοίβα)
  if (type === 'multi') return (
    <div className="mt-3">
      <div className="flex flex-col gap-2.5">
        {first.map((d0, i) => (
          <div key={i}>
            <div className="text-[11px] font-semibold" style={{ color: INK }}>{d0.label}</div>
            {groups.map((g) => { const v = byAge[g][i]?.pct ?? 0; return (
              <div key={g} className="mt-1 flex items-center gap-2">
                <span className="w-14 text-[10px]" style={{ color: MUT }}>{g}</span>
                <div className="h-3.5 flex-1 overflow-hidden rounded" style={{ background: '#F0EDE6' }}><div style={{ width: `${Math.min(100, v)}%`, background: pal[i % pal.length], height: '100%' }} /></div>
                <span className="w-10 text-right text-[10px] font-bold" style={{ color: INK }}>{Math.round(v)}%</span>
              </div>); })}
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px]" style={{ color: MUT }}>{note}</p>
    </div>
  );
  return (
    <div className="mt-3">
      <div className="flex flex-col gap-2">
        {groups.map((g) => (
          <div key={g} className="flex items-center gap-3">
            <span className="w-14 text-xs font-semibold" style={{ color: INK }}>{g}</span>
            <div className="flex h-6 flex-1 overflow-hidden rounded-md" style={{ background: '#F0EDE6' }}>
              {byAge[g].map((d, i) => (
                <div key={i} title={`${d.label}: ${d.pct}%`} style={{ width: `${d.pct}%`, background: pal[i % pal.length] }}
                  className="flex items-center justify-center text-[10px] font-bold text-white">
                  {d.pct >= 12 ? `${Math.round(d.pct)}%` : ''}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-3">
        {first.map((d, i) => (
          <span key={i} className="flex items-center gap-1.5 text-[11px]" style={{ color: MUT }}>
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: pal[i % pal.length] }} />{d.label}
          </span>
        ))}
      </div>
      <p className="mt-1 text-[10px]" style={{ color: MUT }}>{note}</p>
    </div>
  );
}

// Heatmap: ερώτηση × ηλικιακή ομάδα
export function Heatmap({ groups, rows }: { groups: string[]; rows: { question: string; kind: string; cells: { group: string; pct: number | null }[] }[] }) {
  const vals = rows.flatMap((r) => r.cells.map((c) => c.pct ?? 0));
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const color = (v: number | null) => {
    if (v == null) return '#F3F1EC';
    const t = hi > lo ? (v - lo) / (hi - lo) : 0.5;
    const l = 94 - t * 50; // ανοιχτό → σκούρο πράσινο
    return `hsl(155, 38%, ${l}%)`;
  };
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full border-separate" style={{ borderSpacing: 3 }}>
        <thead>
          <tr>
            <th className="text-left text-[11px] font-bold" style={{ color: MUT }}>Ερώτηση</th>
            {groups.map((g) => <th key={g} className="text-center text-[11px] font-bold" style={{ color: MUT }}>{g}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="max-w-[260px] truncate pr-2 text-[12px]" style={{ color: INK }} title={r.question}>
                {r.question}{r.kind === 'measured' ? ' ·' : ''}
              </td>
              {r.cells.map((c, k) => (
                <td key={k} className="rounded-md text-center text-[12px] font-bold" style={{ background: color(c.pct), color: c.pct != null && (c.pct - lo) / Math.max(1, hi - lo) > 0.6 ? '#fff' : INK, padding: '8px 4px' }}>
                  {c.pct != null ? `${c.pct}%` : '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-[11px]" style={{ color: MUT }}>Δείκτης: Top-2-box για κλίμακες, «Ναι» για δυαδικές, μερίδιο κυρίαρχης επιλογής για κατηγορικές. Σκούρο = θερμότερη ομάδα.</p>
    </div>
  );
}

// Funnel: γνώση → ενδιαφέρον → πρόθεση → αγορά
export function Funnel({ steps }: { steps: { stage: string; pct: number; question: string; kind: string }[] }) {
  const max = Math.max(...steps.map((s) => s.pct), 1);
  return (
    <div className="mt-3 flex flex-col gap-2">
      {steps.map((s, i) => {
        const w = Math.max(18, (s.pct / max) * 100);
        return (
          <div key={i} className="flex items-center gap-3">
            <span className="w-32 text-xs font-semibold" style={{ color: INK }}>{s.stage}</span>
            <div className="flex-1">
              <div className="mx-auto flex h-9 items-center justify-center rounded-md text-sm font-bold text-white"
                style={{ width: `${w}%`, background: CAT_COLORS[i % CAT_COLORS.length] }}>
                {s.pct}%
              </div>
            </div>
          </div>
        );
      })}
      <div className="mt-1 flex flex-col gap-0.5">
        {steps.map((s, i) => <p key={i} className="truncate text-[11px]" style={{ color: MUT }}>{s.stage}: {s.question}</p>)}
      </div>
    </div>
  );
}

// Γραμμή τάσης (μετρημένα παράθυρα)
export function TrendLine({ points }: { points: { period: string; pct: number }[] }) {
  const W = 420, H = 120, PL = 36, PR = 12, PT = 14, PB = 26;
  const xs = points.map((_, i) => PL + (i * (W - PL - PR)) / Math.max(1, points.length - 1));
  const vals = points.map((p) => p.pct);
  const lo = Math.max(0, Math.min(...vals) - 5), hi = Math.min(100, Math.max(...vals) + 5);
  const y = (v: number) => PT + (1 - (v - lo) / Math.max(1, hi - lo)) * (H - PT - PB);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${xs[i]},${y(p.pct)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full max-w-md">
      <line x1={PL} y1={H - PB} x2={W - PR} y2={H - PB} stroke={LINE} />
      <path d={path} fill="none" stroke="#4C7FD6" strokeWidth="2.5" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={xs[i]} cy={y(p.pct)} r="4" fill="#4C7FD6" />
          <text x={xs[i]} y={y(p.pct) - 8} textAnchor="middle" fontSize="11" fontWeight="700" fill={INK}>{p.pct}%</text>
          <text x={xs[i]} y={H - 8} textAnchor="middle" fontSize="10" fill={MUT}>{p.period}</text>
        </g>
      ))}
    </svg>
  );
}

// Χάρτης ανταγωνισμού: τιμή × βαθμολογία, μέγεθος = πλήθος προϊόντων
export function BubbleMap({ points }: { points: { brand: string; x: number; y: number | null; r: number }[] }) {
  const rated = points.filter((p) => p.y != null);
  const useRating = rated.length >= 3;
  const pts = useRating ? rated : points;
  const W = 520, H = 260, PL = 44, PR = 20, PT = 16, PB = 34;
  const xv = pts.map((p) => p.x), yv = pts.map((p) => (useRating ? (p.y as number) : p.r));
  const xlo = Math.min(...xv), xhi = Math.max(...xv), ylo = Math.min(...yv), yhi = Math.max(...yv);
  const rmax = Math.max(...pts.map((p) => p.r), 1);
  const X = (v: number) => PL + ((v - xlo) / Math.max(0.01, xhi - xlo)) * (W - PL - PR);
  const Y = (v: number) => PT + (1 - (v - ylo) / Math.max(0.01, yhi - ylo)) * (H - PT - PB);
  return (
    <div className="mt-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        <line x1={PL} y1={H - PB} x2={W - PR} y2={H - PB} stroke={LINE} />
        <line x1={PL} y1={PT} x2={PL} y2={H - PB} stroke={LINE} />
        <line x1={X((xlo + xhi) / 2)} y1={PT} x2={X((xlo + xhi) / 2)} y2={H - PB} stroke={LINE} strokeDasharray="4 4" />
        <line x1={PL} y1={Y((ylo + yhi) / 2)} x2={W - PR} y2={Y((ylo + yhi) / 2)} stroke={LINE} strokeDasharray="4 4" />
        {pts.map((p, i) => {
          const r = 8 + Math.sqrt(p.r / rmax) * 22;
          return (
            <g key={i}>
              <circle cx={X(p.x)} cy={Y(useRating ? (p.y as number) : p.r)} r={r} fill={CAT_COLORS[i % CAT_COLORS.length]} opacity="0.75" />
              <text x={X(p.x)} y={Y(useRating ? (p.y as number) : p.r) - r - 4} textAnchor="middle" fontSize="11" fontWeight="700" fill={INK}>{p.brand}</text>
            </g>
          );
        })}
        <text x={W - PR} y={H - 10} textAnchor="end" fontSize="10" fill={MUT}>Διάμεση τιμή (€) →</text>
        <text x={12} y={PT + 10} fontSize="10" fill={MUT} transform={`rotate(-90 12 ${PT + 10})`} textAnchor="end">{useRating ? 'Βαθμολογία →' : 'Πλήθος προϊόντων →'}</text>
      </svg>
      <p className="text-[11px]" style={{ color: MUT }}>Μέγεθος κύκλου = πλήθος προϊόντων στην κατηγορία. Δεδομένα αγοράς.</p>
    </div>
  );
}

// Radar ανταγωνιστών (συνθετική εκτίμηση)
export function Radar({ attributes, scores }: { attributes: string[]; scores: Record<string, number[]> }) {
  const names = Object.keys(scores).slice(0, 5);
  const N = attributes.length, cx = 150, cy = 140, R = 95;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / N;
  const pt = (i: number, v: number) => [cx + Math.cos(ang(i)) * R * (v / 5), cy + Math.sin(ang(i)) * R * (v / 5)];
  return (
    <div className="mt-3 flex items-center gap-4">
      <svg viewBox="0 0 300 290" className="h-60 w-60 shrink-0">
        {[1, 2, 3, 4, 5].map((lvl) => (
          <polygon key={lvl} points={attributes.map((_, i) => pt(i, lvl).join(',')).join(' ')} fill="none" stroke={LINE} />
        ))}
        {attributes.map((a, i) => {
          const [x, y] = pt(i, 5.55);
          return <text key={a} x={x} y={y} textAnchor="middle" fontSize="10" fill={MUT}>{a}</text>;
        })}
        {names.map((nm, k) => (
          <polygon key={nm} points={scores[nm].map((v, i) => pt(i, v).join(',')).join(' ')}
            fill={CAT_COLORS[k % CAT_COLORS.length]} fillOpacity="0.12" stroke={CAT_COLORS[k % CAT_COLORS.length]} strokeWidth="2" />
        ))}
      </svg>
      <div className="flex flex-col gap-1.5">
        {names.map((nm, k) => (
          <span key={nm} className="flex items-center gap-2 text-sm" style={{ color: INK }}>
            <span className="h-3 w-3 rounded-sm" style={{ background: CAT_COLORS[k % CAT_COLORS.length] }} />{nm}
          </span>
        ))}
        <p className="mt-1 max-w-[220px] text-[11px]" style={{ color: MUT }}>Βαθμολογία 1–5 ανά χαρακτηριστικό · συνθετική εκτίμηση</p>
      </div>
    </div>
  );
}

// Πορτρέτο-σκίτσο συνθετικού ερωτώμενου — μοναδικό ανά seed, συνεπές με φύλο/ηλικία
export function Face({ seed, sex, age }: { seed: number; sex: number; age: number }) {
  const r = (k: number) => ((seed * (k * 2654435761 % 4294967296)) >>> 0) % 1000 / 1000; // ψευδοτυχαίο 0-1
  const skins = ['#F3D9C4', '#EBC8A9', '#D9A985', '#C58C5E', '#A66B42', '#F7E3D1'];
  const skin = skins[Math.floor(r(1) * skins.length)];
  const older = age >= 55;
  const hairColors = older && r(2) < 0.7 ? ['#B9B4AA', '#8F8A80', '#D8D3C8'] : ['#2B2A28', '#4A3626', '#6E4A2B', '#1F1E1B', '#8A5A2B', '#C9A24D'];
  const hair = hairColors[Math.floor(r(3) * hairColors.length)];
  const female = sex === 2;
  const bald = !female && older && r(4) < 0.35;
  const glasses = r(5) < (age >= 45 ? 0.5 : 0.22);
  const beard = !female && age >= 24 && r(6) < 0.4;
  const longHair = female ? r(7) < 0.7 : false;
  const bg = `hsl(${Math.floor(r(8) * 360)}, 45%, 90%)`;
  const headW = 34 + r(9) * 6, headH = 42 + r(10) * 6;
  const smile = 0.6 + r(11) * 0.8;
  const st = { stroke: '#2B2A28', strokeWidth: 1.6, fill: 'none' as const, strokeLinecap: 'round' as const };
  return (
    <svg viewBox="0 0 120 120" className="h-24 w-24 shrink-0 rounded-2xl shadow-sm" style={{ background: bg }}>
      {/* ώμοι */}
      <path d={`M14 120 Q60 ${88 + r(12) * 6} 106 120 Z`} fill={`hsl(${Math.floor(r(13) * 360)}, 30%, 45%)`} />
      {/* λαιμός */}
      <rect x="51" y="72" width="18" height="18" fill={skin} stroke="#2B2A28" strokeWidth="1.2" />
      {/* μακριά μαλλιά πίσω */}
      {longHair && <path d={`M${60 - headW - 4} 60 Q${60 - headW - 8} 100 ${60 - headW + 6} 104 L${60 + headW - 6} 104 Q${60 + headW + 8} 100 ${60 + headW + 4} 60 Z`} fill={hair} />}
      {/* κεφάλι */}
      <ellipse cx="60" cy="52" rx={headW} ry={headH} fill={skin} stroke="#2B2A28" strokeWidth="1.6" />
      {/* μαλλιά */}
      {!bald && (
        female
          ? <path d={`M${60 - headW} 50 Q${60 - headW + 2} ${8 + r(14) * 4} 60 ${10 + r(15) * 4} Q${60 + headW - 2} ${8 + r(16) * 4} ${60 + headW} 50 Q${60 + headW - 6} 30 ${60 + headW * 0.5} 24 Q60 ${18 + r(17) * 8} ${60 - headW * 0.5} 26 Q${60 - headW + 6} 30 ${60 - headW} 50 Z`} fill={hair} />
          : <path d={`M${60 - headW + 1} 44 Q${60 - headW + 3} ${12 + r(14) * 6} 60 ${12 + r(15) * 5} Q${60 + headW - 3} ${12 + r(16) * 6} ${60 + headW - 1} 44 Q${60 + headW - 8} ${30 + r(17) * 6} 60 ${26 + r(18) * 6} Q${60 - headW + 8} ${30 + r(19) * 6} ${60 - headW + 1} 44 Z`} fill={hair} />
      )}
      {bald && <path d={`M${60 - headW + 2} 46 Q${60 - headW + 4} 30 ${60 - headW + 10} 28`} {...st} stroke={hair} strokeWidth="5" />}
      {/* αυτιά */}
      <ellipse cx={60 - headW} cy="54" rx="4" ry="6" fill={skin} stroke="#2B2A28" strokeWidth="1.2" />
      <ellipse cx={60 + headW} cy="54" rx="4" ry="6" fill={skin} stroke="#2B2A28" strokeWidth="1.2" />
      {female && r(20) < 0.5 && <><circle cx={60 - headW} cy="61" r="1.8" fill="#D9A62E" /><circle cx={60 + headW} cy="61" r="1.8" fill="#D9A62E" /></>}
      {/* φρύδια */}
      <path d={`M${47} ${42 - r(21) * 2} Q52 ${39 - r(22) * 3} 56 ${42}`} {...st} />
      <path d={`M${64} ${42} Q68 ${39 - r(23) * 3} 73 ${42 - r(24) * 2}`} {...st} />
      {/* μάτια */}
      <ellipse cx="51" cy="49" rx="3.6" ry="2.6" fill="#fff" stroke="#2B2A28" strokeWidth="1.2" />
      <ellipse cx="69" cy="49" rx="3.6" ry="2.6" fill="#fff" stroke="#2B2A28" strokeWidth="1.2" />
      <circle cx={51 + (r(25) - 0.5) * 2} cy="49.5" r="1.5" fill="#2B2A28" />
      <circle cx={69 + (r(25) - 0.5) * 2} cy="49.5" r="1.5" fill="#2B2A28" />
      {/* γυαλιά */}
      {glasses && <><circle cx="51" cy="49" r="7" {...st} /><circle cx="69" cy="49" r="7" {...st} /><path d="M58 49 L62 49" {...st} /></>}
      {/* μύτη */}
      <path d={`M60 50 L${58 - r(26) * 2} 60 Q60 62 ${62 + r(27)} 60`} {...st} />
      {/* ρυτίδες */}
      {older && <><path d="M44 54 Q46 58 44 62" {...st} strokeWidth="1" /><path d="M76 54 Q74 58 76 62" {...st} strokeWidth="1" /></>}
      {/* γένια (κάτω από το στόμα) */}
      {beard && <path d={`M${60 - headW + 8} 70 Q60 ${96 + r(28) * 4} ${60 + headW - 8} 70 Q60 78 ${60 - headW + 8} 70 Z`} fill={hair} opacity="0.85" />}
      {/* στόμα */}
      <path d={`M52 66 Q60 ${66 + smile * 5} 68 66`} {...st} strokeWidth="1.8" />
    </svg>
  );
}

export const CHART_SERIF = SERIF;
