'use client';

// Hyperadar — «Ανάλυση» (Pro): ομάδες (segments), διασταυρώσεις, εξαγωγή ανά ερωτώμενο (CSV + SPSS)
// Δουλεύει πάνω στα ΣΥΝΘΕΤΙΚΑ δεδομένα ανά ερωτώμενο (ίδια σύνολα με την έρευνα).
import { useMemo, useState } from 'react';

const NEON = '#D9F21C';
const INK = '#1F1E1B';
const MUT = '#6B675F';
const LINE = '#E8E3D9';
const SERIF = 'Literata, Georgia, serif';

type Meta = { id: string; text: string; type: string; options: string[]; rows: string[] | null; multi: boolean; dir?: string; unit?: string | null; has_val?: boolean };
type Pack = { cols: string[]; rows: number[][]; prof: number[][]; nums?: Record<string, (number | null)[]> };
export type MicroData = { meta: Meta[]; export: Pack; analysis: Pack; non_user_share?: number };

// Δημογραφικά (στήλες του prof): ηλικιακή ομάδα, φύλο, περιοχή, μόρφωση, τάξη, ηλικία, μέγεθος νοικοκυριού
const DEMO: { key: string; label: string; col: number; codes: Record<number, string> }[] = [
  { key: '_age', label: 'Ηλικία', col: 0, codes: { 1: '<25', 2: '25–39', 3: '40–54', 4: '55+' } },
  { key: '_sex', label: 'Φύλο', col: 1, codes: { 1: 'Άνδρες', 2: 'Γυναίκες' } },
  { key: '_area', label: 'Περιοχή', col: 2, codes: { 1: 'Μεγάλη πόλη', 2: 'Μικρή/μεσαία πόλη', 3: 'Αγροτική περιοχή' } },
  { key: '_edu', label: 'Μόρφωση', col: 3, codes: { 1: 'Βασική', 2: 'Μέση', 3: 'Ανώτερη/ανώτατη' } },
  { key: '_cls', label: 'Κοινωνική τάξη (αυτοπροσδιορισμός)', col: 4, codes: { 1: 'Εργατική', 2: 'Κατώτερη μεσαία', 3: 'Μεσαία', 4: 'Ανώτερη μεσαία' } }
];

// Μεταβλητή = ερώτηση (ή γραμμή πίνακα) ή δημογραφικό
type Var = { key: string; label: string; short: string; options: string[]; multi: boolean; get: (i: number) => number }; // single: 1..m (0=κενό)· multi: bitmask
function variables(m: MicroData, pack: Pack): Var[] {
  const out: Var[] = [];
  m.meta.forEach((q, qi) => {
    const n = `Q${qi + 1}`;
    if (q.type === 'sum') return; // «μοίρασε 100%»: αριθμοί, όχι κατηγορίες — μόνο στο αρχείο
    if (q.rows) q.rows.forEach((row, ri) => {
      const c = pack.cols.indexOf(`${q.id}_${ri + 1}`); if (c < 0) return;
      out.push({ key: `${q.id}_${ri + 1}`, label: `${n} · ${row}`, short: `${n}.${ri + 1}`, options: q.options, multi: false, get: (i) => pack.rows[i][c] });
    });
    else { const c = pack.cols.indexOf(q.id); if (c >= 0) out.push({ key: q.id, label: `${n}. ${q.text}`, short: n, options: q.options, multi: q.multi, get: (i) => pack.rows[i][c] }); }
  });
  return out;
}
function demoVars(pack: Pack): Var[] {
  return DEMO.map((d) => { const codes = Object.keys(d.codes).map(Number); return { key: d.key, label: d.label, short: d.label, options: codes.map((c) => d.codes[c]), multi: false, get: (i: number) => { const v = pack.prof[i][d.col]; const k = codes.indexOf(v); return k >= 0 ? k + 1 : 0; } }; });
}

// Ποια ερώτηση «χωρίζει» καλύτερα το κοινό σε αυτή την έρευνα (π.χ. επαγγελματική ιδιότητα, μέγεθος επιχείρησης, μάρκα που χρησιμοποιεί)
// — κώδικας, χωρίς AI: ερώτηση μίας επιλογής με κατηγορίες (όχι κλίμακα), κατά προτίμηση «ποιος είσαι» και νωρίς στο ερωτηματολόγιο
const KEY_RE = /ιδι[οό]τητ|επ[αά]γγελμ|επαγγελματικ|ρ[οό]λο|θ[εέ]ση\s+σας|κλ[αά]δο|μ[εέ]γεθο[ςσ]\s+(της\s+)?(επιχε[ιί]ρ|εταιρ)|τ[υύ]πο[ςσ]\s+(επιχε[ιί]ρ|εταιρ|νοικοκυρ)|απασχ[οό]λ|εργ[αά]ζεσ|ιδιοκτ[ηή]τ|εισ[οό]δημ|οικογενειακ|παιδι[αά]|μ[αά]ρκα|εταιρ[ιί]α\s+(που|σας)|πελ[αά]τη|χρ[ηή]στη|πο[ιί]ο\s+(κιν[ηή]το|αυτοκ[ιί]νητο|δ[ιί]κτυο)|τι\s+(οδηγε[ιί]τε|χρησιμοποιε[ιί]τε)/i;
const SCALE_LIKE = /καθ[οό]λου|λ[ιί]γο|π[οο]λ[υύ]|μ[εέ]τρια|πιθαν|απ[ιί]θαν|συμφων|διαφων|ικανοποι|σημαντικ|καθημεριν|εβδομαδια|μηνια|π[οό]τε/i;
export function keyDimension(qs: { id: string; text: string; type: string; options?: string[] }[]): { id: string; text: string } | null {
  let best: { id: string; text: string; s: number } | null = null;
  qs.forEach((q, i) => {
    const o = q.options ?? [];
    if (q.type !== 'single' || o.length < 3 || o.length > 12) return;
    if (o.filter((x) => SCALE_LIKE.test(x)).length >= Math.ceil(o.length / 2)) return; // κλίμακα/συχνότητα — όχι ομάδες
    let s = KEY_RE.test(q.text) ? 10 : 0;
    s += i < 3 ? 4 : i < 6 ? 2 : 0;
    s += o.length >= 4 && o.length <= 9 ? 1 : 0;
    if (s >= 10 && (!best || s > best.s)) best = { id: q.id, text: q.text, s };
  });
  return best ? { id: (best as any).id, text: (best as any).text } : null;
}

// Πίνακας: γραμμές = επιλογές της Β, στήλες = ομάδες (επιλογές της Α), ποσοστό στήλης
function table(N: number, B: Var, groups: { label: string; test: (i: number) => boolean }[]) {
  return groups.map((g) => {
    let base = 0; const cnt = B.options.map(() => 0);
    for (let i = 0; i < N; i++) {
      if (!g.test(i)) continue;
      const v = B.get(i);
      if (B.multi) { if (!v) continue; base++; B.options.forEach((_, j) => { if (v & (1 << j)) cnt[j]++; }); } // 0 = δεν ρωτήθηκε (δεν αφορά)
      else if (v > 0) { base++; cnt[v - 1]++; }
    }
    return { label: g.label, base, pct: cnt.map((c) => (base ? (100 * c) / base : 0)) };
  });
}
const f1 = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',');

function Table({ B, cols, total }: { B: Var; cols: { label: string; base: number; pct: number[]; share?: number }[]; total: { pct: number[] } }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] border-collapse text-[12px]">
        <thead>
          <tr>
            <th className="sticky left-0 bg-white py-1.5 pr-3 text-left font-semibold" style={{ color: MUT }}>{B.multi ? 'Πολλαπλές απαντήσεις' : ''}</th>
            <th className="px-2 py-1.5 text-right font-bold">Σύνολο</th>
            {cols.map((c) => (
              <th key={c.label} className="px-2 py-1.5 text-right font-bold">
                {c.label}
                <div className="text-[10px] font-normal" style={{ color: MUT }}>{c.share != null ? `${f1(c.share)}% του κοινού` : `βάση ${c.base}`}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {B.options.map((o, j) => (
            <tr key={j} className="border-t" style={{ borderColor: LINE }}>
              <td className="sticky left-0 bg-white py-1.5 pr-3" style={{ color: INK }}>{o}</td>
              <td className="px-2 py-1.5 text-right font-semibold">{f1(total.pct[j])}%</td>
              {cols.map((c) => {
                const d = c.pct[j] - total.pct[j];
                const bg = c.base < 1 ? 'transparent' : d >= 5 ? `rgba(62,142,110,${Math.min(0.45, 0.12 + d / 60)})` : d <= -5 ? `rgba(201,99,122,${Math.min(0.4, 0.1 - d / 60)})` : 'transparent';
                return <td key={c.label} className="px-2 py-1.5 text-right" style={{ background: bg }}>{c.base ? `${f1(c.pct[j])}%` : '—'}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- Εξαγωγή: CSV ανά ερωτώμενο + SPSS (.sps) + κωδικοποίηση, σε .zip ----------
function crc32(buf: Uint8Array) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function zip(files: { name: string; data: string }[]) {
  const enc = new TextEncoder(); const parts: Uint8Array[] = []; const central: Uint8Array[] = []; let off = 0;
  const u16 = (v: number) => [v & 255, (v >>> 8) & 255]; const u32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const f of files) {
    const nm = enc.encode(f.name); const d = enc.encode(f.data); const c = crc32(d);
    const head = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(nm.length), ...u16(0)]);
    parts.push(head, nm, d);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(nm.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nm);
    off += head.length + nm.length + d.length;
  }
  const csize = central.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array([0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(csize), ...u32(off), ...u16(0)]);
  return new Blob([...parts, ...central, end] as BlobPart[], { type: 'application/zip' });
}
function exportZip(m: MicroData, brief: string) {
  const P = m.export; const N = P.rows.length;
  const q = (s: string) => `'${String(s).replace(/'/g, "''").slice(0, 250)}'`;
  type Col = { name: string; label: string; values: Record<number, string> | null; get: (i: number) => number | null; fmt: string; miss?: boolean };
  const NA = 99, NA_L = 'Δεν αφορά (δεν ρωτήθηκε)';
  const cols: Col[] = [
    { name: 'agegrp', label: 'Ηλικιακή ομάδα', values: DEMO[0].codes, get: (i) => P.prof[i][0] || null, fmt: 'F1.0' },
    { name: 'age', label: 'Ηλικία (συνθετική, μέσα στην ομάδα)', values: null, get: (i) => P.prof[i][5] || null, fmt: 'F2.0' },
    { name: 'sex', label: 'Φύλο', values: { 1: 'Άνδρας', 2: 'Γυναίκα' }, get: (i) => P.prof[i][1] || null, fmt: 'F1.0' },
    { name: 'area', label: 'Περιοχή', values: DEMO[2].codes, get: (i) => P.prof[i][2] || null, fmt: 'F1.0' },
    { name: 'edu', label: 'Μόρφωση', values: DEMO[3].codes, get: (i) => P.prof[i][3] || null, fmt: 'F1.0' },
    { name: 'class', label: 'Κοινωνική τάξη (αυτοπροσδιορισμός)', values: DEMO[4].codes, get: (i) => P.prof[i][4] || null, fmt: 'F1.0' },
    { name: 'hhsize', label: 'Μέλη νοικοκυριού (4 = 4+)', values: null, get: (i) => P.prof[i][6] || null, fmt: 'F1.0' }
  ];
  m.meta.forEach((mq, qi) => {
    const base = `q${qi + 1}`;
    const vals = Object.fromEntries(mq.options.map((o, j) => [j + 1, o]));
    if (mq.type === 'sum' && mq.rows) mq.rows.forEach((row, ri) => { const c = P.cols.indexOf(`${mq.id}_${ri + 1}`); cols.push({ name: `${base}_${ri + 1}`, label: `Q${qi + 1}. ${mq.text} — ${row} (% · σύνολο 100)`, values: null, get: (i) => (c >= 0 ? P.rows[i][c] : null), fmt: 'F3.0' }); });
    else if (mq.rows) mq.rows.forEach((row, ri) => { const c = P.cols.indexOf(`${mq.id}_${ri + 1}`); cols.push({ name: `${base}_${ri + 1}`, label: `Q${qi + 1}. ${mq.text} — ${row}`, values: { ...vals, [NA]: NA_L }, get: (i) => P.rows[i][c] || NA, fmt: 'F2.0', miss: true }); });
    else if (mq.multi) { const c = P.cols.indexOf(mq.id); mq.options.forEach((o, j) => cols.push({ name: `${base}_${j + 1}`, label: `Q${qi + 1}. ${mq.text} — ${o}`, values: { 0: 'Όχι', 1: 'Ναι', [NA]: NA_L }, get: (i) => (P.rows[i][c] ? ((P.rows[i][c] >> j) & 1) : NA), miss: true, fmt: 'F1.0' })); }
    else {
      const c = P.cols.indexOf(mq.id); cols.push({ name: base, label: `Q${qi + 1}. ${mq.text}`, values: { ...vals, [NA]: NA_L }, get: (i) => P.rows[i][c] || NA, fmt: 'F2.0', miss: true });
      const nv = P.nums?.[mq.id];
      if (nv) cols.push({ name: `${base}_val`, label: `Q${qi + 1}. ${mq.text} — τιμή${mq.unit ? ` (${mq.unit})` : ''} (συνθετική, μέσα στο διάστημα)`, values: null, get: (i) => (nv[i] == null ? null : nv[i]), fmt: 'F10.1' });
    }
  });
  const csv = '﻿' + ['id;' + cols.map((c) => c.name).join(';'), ...Array.from({ length: N }, (_, i) => `P${String(i + 1).padStart(4, '0')};` + cols.map((c) => { const v = c.get(i); return v == null ? '' : String(v); }).join(';'))].join('\r\n');
  const sps = [
    `* Hyperadar — συνθετικά δεδομένα ανά ερωτώμενο (${N} προφίλ).`,
    `* Έρευνα: ${brief.replace(/\s+/g, ' ').slice(0, 200)}.`,
    `* Τα σύνολα συμφωνούν με τα αποτελέσματα της έρευνας. Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών.`,
    `* ΟΔΗΓΙΕΣ: βάλε το hyperadar_data.csv στον ίδιο φάκελο, άλλαξε τη διαδρομή στη γραμμή /FILE και πάτα Run > All.`,
    `* Για σωστά ελληνικά: Edit > Options > Language > Unicode (πριν ανοίξεις δεδομένα).`,
    `GET DATA`, `  /TYPE=TXT`, `  /FILE='hyperadar_data.csv'`, `  /ENCODING='UTF8'`, `  /DELCASE=LINE`, `  /DELIMITERS=";"`, `  /ARRANGEMENT=DELIMITED`, `  /FIRSTCASE=2`, `  /VARIABLES=`,
    `  id A6`, ...cols.map((c) => `  ${c.name} ${c.fmt}`), `.`,
    `VARIABLE LABELS`, `  id 'Συνθετικός ερωτώμενος'`, ...cols.map((c) => `  /${c.name} ${q(c.label)}`), `.`,
    `VALUE LABELS`, ...cols.filter((c) => c.values).map((c, k) => `  ${k ? '/' : ''}${c.name} ${Object.entries(c.values!).map(([v, l]) => `${v} ${q(l)}`).join(' ')}`), `.`,
    ...(cols.some((c) => c.miss) ? [`MISSING VALUES ${cols.filter((c) => c.miss).map((c) => c.name).join(' ')} (99).`] : []),
    `EXECUTE.`
  ].join('\r\n');
  const book = '﻿' + ['Μεταβλητή;Ερώτηση;Κωδικός;Τιμή', ...cols.flatMap((c) => (c.values ? Object.entries(c.values).map(([v, l]) => [c.name, c.label, v, l]) : [[c.name, c.label, '', '']]).map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(';')))].join('\r\n');
  const blob = zip([{ name: 'hyperadar_data.csv', data: csv }, { name: 'hyperadar_labels.sps', data: sps }, { name: 'hyperadar_codebook.csv', data: book }]);
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = 'hyperadar-dedomena-ana-erotomeno.zip'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export default function Analysis({ micro, brief, evidence, onGround, grounded }: { micro: MicroData; brief: string; evidence: Record<string, string>; onGround?: (qid: string) => Promise<string>; grounded?: Record<string, string> }) {
  const [gBusy, setGBusy] = useState(''); const [gMsg, setGMsg] = useState<Record<string, string>>({});
  const P = micro.analysis; const N = P.rows.length;
  const qv = useMemo(() => variables(micro, P), [micro]);
  const dv = useMemo(() => demoVars(P), [micro]);
  const all = [...qv, ...dv];
  const segCandidates = all.filter((v) => v.options.length >= 2 && v.options.length <= 12);
  // προεπιλογή: η ερώτηση-κλειδί της έρευνας (π.χ. επαγγελματική ιδιότητα) με τις 5 μεγαλύτερες ομάδες της
  const keyQ = useMemo(() => keyDimension(micro.meta.map((q) => ({ id: q.id, text: q.text, type: q.multi ? 'multi' : q.rows ? 'grid' : q.type, options: q.options }))), [micro]);
  const keyVar = keyQ ? qv.find((v) => v.key === keyQ.id) : undefined;
  const keyTop = useMemo(() => {
    if (!keyVar) return [] as number[];
    const sh = keyVar.options.map((o, j) => { let c = 0, b = 0; for (let i = 0; i < N; i++) { const v = keyVar.get(i); if (v > 0) { b++; if (v === j + 1) c++; } } return { j, o, p: b ? c / b : 0 }; });
    return sh.filter((x) => !/^(άλλο|αλλο|κανέν|δεν\s)/i.test(x.o)).sort((a, b) => b.p - a.p).slice(0, 5).map((x) => x.j).sort((a, b) => a - b);
  }, [keyVar]);
  const [segKey, setSegKey] = useState(keyVar ? keyVar.key : '');
  const [segSel, setSegSel] = useState<number[]>(keyTop);
  const [rowKey, setRowKey] = useState(qv[0]?.key ?? '');
  const [colKey, setColKey] = useState('_sex');
  const seg = all.find((v) => v.key === segKey);
  const totalOf = (B: Var) => table(N, B, [{ label: 'Σύνολο', test: () => true }])[0];
  const shareOf = (V: Var, j: number) => { let c = 0, b = 0; for (let i = 0; i < N; i++) { const v = V.get(i); if (V.multi) { if (!v) continue; b++; if (v & (1 << j)) c++; } else if (v > 0) { b++; if (v === j + 1) c++; } } return b ? (100 * c) / b : 0; };
  const testOf = (V: Var, j: number) => (i: number) => { const v = V.get(i); return V.multi ? Boolean(v & (1 << j)) : v === j + 1; };
  const B = all.find((v) => v.key === rowKey); const A = all.find((v) => v.key === colKey);
  const sel = (key: string) => (
    <select value={key === 'row' ? rowKey : colKey} onChange={(e) => (key === 'row' ? setRowKey(e.target.value) : setColKey(e.target.value))}
      className="min-w-0 max-w-full flex-1 rounded-lg border px-2 py-1.5 text-[12px]" style={{ borderColor: LINE, background: '#fff' }}>
      <optgroup label="Ερωτήσεις">{qv.map((v) => <option key={v.key} value={v.key}>{v.label.slice(0, 90)}</option>)}</optgroup>
      <optgroup label="Δημογραφικά">{dv.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}</optgroup>
    </select>
  );
  return (
    <div className="mt-5 flex flex-col gap-5">
      <div className="rounded-2xl border bg-white p-5" style={{ borderColor: LINE }}>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-[220px] flex-1">
            <p className="text-sm font-semibold">Δεδομένα ανά ερωτώμενο</p>
            <p className="mt-0.5 text-[12px]" style={{ color: MUT }}>{micro.export.rows.length.toLocaleString('el-GR')} συνθετικοί ερωτώμενοι από πραγματικά, ανώνυμα προφίλ του πάνελ. Τα σύνολα είναι ίδια με τα αποτελέσματα· οι διασταυρώσεις και οι ομάδες είναι εκτίμηση του Μοντέλου Hyperadar.</p>
          </div>
          <button onClick={() => exportZip(micro, brief)} className="rounded-xl px-4 py-2 text-sm font-bold" style={{ background: '#141413', color: NEON }}>⤓ CSV ανά ερωτώμενο + SPSS</button>
        </div>
      </div>

      {/* Ομάδες */}
      <div className="rounded-2xl border bg-white p-5" style={{ borderColor: LINE }}>
        <h3 className="text-lg font-semibold" style={{ fontFamily: SERIF }}>Ομάδες κοινού</h3>
        <p className="text-[12px]" style={{ color: MUT }}>Διάλεξε μια ερώτηση και τις απαντήσεις που σε ενδιαφέρουν (π.χ. «Τι αυτοκίνητο οδηγείς» → Nissan, Toyota, Mazda). Όλη η έρευνα βγαίνει ξεχωριστά για κάθε ομάδα.</p>
        {keyVar && segKey === keyVar.key && <p className="mt-2 rounded-lg px-3 py-2 text-[12px]" style={{ background: '#F7FBE0', color: INK }}><b>Προτεινόμενη ανάλυση για αυτή την έρευνα:</b> ανά «{keyVar.label.replace(/^Q\d+\.\s*/, '').slice(0, 90)}» — οι μεγαλύτερες ομάδες είναι ήδη επιλεγμένες. Άλλαξέ το όποτε θέλεις.</p>}
        <select value={segKey} onChange={(e) => { setSegKey(e.target.value); setSegSel([]); }} className="mt-3 w-full rounded-lg border px-3 py-2 text-sm" style={{ borderColor: LINE, background: '#fff' }}>
          <option value="">Διάλεξε ερώτηση ή δημογραφικό…</option>
          <optgroup label="Ερωτήσεις">{segCandidates.filter((v) => !v.key.startsWith('_')).map((v) => <option key={v.key} value={v.key}>{v.label.slice(0, 110)}</option>)}</optgroup>
          <optgroup label="Δημογραφικά">{dv.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}</optgroup>
        </select>
        {seg && (
          <div className="mt-3 flex flex-wrap gap-2">
            {seg.options.map((o, j) => {
              const on = segSel.includes(j);
              return (
                <button key={j} onClick={() => setSegSel(on ? segSel.filter((x) => x !== j) : segSel.length < 5 ? [...segSel, j] : segSel)}
                  className="rounded-full border px-3 py-1 text-[12px] font-semibold" style={on ? { background: '#141413', color: NEON, borderColor: '#141413' } : { borderColor: LINE, color: INK }}>
                  {on ? '☑' : '☐'} {o} <span style={{ color: on ? '#CFCBC0' : MUT }}>· {f1(shareOf(seg, j))}%</span>
                </button>
              );
            })}
            <span className="self-center text-[11px]" style={{ color: MUT }}>έως 5 ομάδες</span>
            {!seg.key.startsWith('_') && onGround && !seg.key.includes('_') && (
              <div className="basis-full">
                {grounded?.[seg.key]
                  ? <p className="text-[12px] font-semibold" style={{ color: '#2F7A5B' }}>✓ Ποιοι είναι μέσα σε κάθε ομάδα: {grounded[seg.key] === 'category' ? 'ρυθμισμένο με το γνωστό προφίλ της κατηγορίας' : 'γειωμένο με στοιχεία αγοράς'}</p>
                  : <button disabled={!!gBusy} onClick={async () => { setGBusy(seg.key); const m = await onGround(seg.key); setGMsg({ ...gMsg, [seg.key]: m }); setGBusy(''); }}
                      className="rounded-xl border px-3 py-1.5 text-[12px] font-bold disabled:opacity-60" style={{ borderColor: '#141413', color: INK }}>
                      {gBusy === seg.key ? 'Ψάχνω δημοσιευμένα στοιχεία… (έως 1 λεπτό)' : '🔎 Γείωσε τις ομάδες με στοιχεία αγοράς'}
                    </button>}
                {gMsg[seg.key] && !grounded?.[seg.key] && <p className="mt-1 text-[11px]" style={{ color: MUT }}>{gMsg[seg.key]}</p>}
              </div>
            )}
          </div>
        )}
        {seg && segSel.length > 0 && (
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-[11px]" style={{ color: MUT }}>
              {seg.key.startsWith('_') ? 'Οι ομάδες είναι δημογραφικές (από τα πραγματικά προφίλ του πάνελ).' : `Η ερώτηση των ομάδων: ${evidence[seg.key.split('_')[0]] ?? 'Μοντέλο Hyperadar'}.`} Πράσινο/κόκκινο = πάνω/κάτω από το σύνολο κατά 5+ μονάδες. Οι διαφορές ανάμεσα στις ομάδες είναι εκτίμηση του Μοντέλου Hyperadar.
            </p>
            {qv.filter((v) => v.key !== seg.key).map((Bq) => {
              const groups = segSel.map((j) => ({ label: seg.options[j], test: testOf(seg, j) }));
              const t = table(N, Bq, groups).map((c, k) => ({ ...c, share: shareOf(seg, segSel[k]) }));
              return (
                <div key={Bq.key}>
                  <p className="mb-1 text-[13px] font-semibold">{Bq.label}</p>
                  <Table B={Bq} cols={t} total={totalOf(Bq)} />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Διασταύρωση */}
      <div className="rounded-2xl border bg-white p-5" style={{ borderColor: LINE }}>
        <h3 className="text-lg font-semibold" style={{ fontFamily: SERIF }}>Διασταύρωση</h3>
        <p className="text-[12px]" style={{ color: MUT }}>Δες πώς απαντά κάθε ομάδα μιας ερώτησης σε μια άλλη (π.χ. όσοι είπαν «καθόλου» στην Q2, τι λένε στην Q5).</p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
          <span className="font-semibold">Δείξε</span>{sel('row')}<span className="font-semibold">ανά</span>{sel('col')}
        </div>
        {B && A && B.key !== A.key && (
          <div className="mt-4">
            <Table B={B} cols={table(N, B, A.options.map((o, j) => ({ label: o, test: testOf(A, j) }))).map((c, j) => ({ ...c, share: shareOf(A, j) }))} total={totalOf(B)} />
            <p className="mt-2 text-[11px]" style={{ color: MUT }}>Ποσοστά ανά στήλη (κάθε στήλη = 100%{B.multi ? ', πολλαπλές απαντήσεις' : ''}). Όσοι δεν ρωτήθηκαν την ερώτηση («Δεν αφορά») δεν μετράνε στα ποσοστά. {A.key.startsWith('_') ? '' : 'Η σχέση ανάμεσα στις δύο ερωτήσεις είναι εκτίμηση του Μοντέλου Hyperadar.'}</p>
          </div>
        )}
      </div>
    </div>
  );
}

// Η Persona = μία γραμμή του ίδιου αρχείου: ίδια ηλικιακή ομάδα και φύλο, «θετικότητα» ανάλογη της στάσης της
const AGE_CODE: Record<string, number> = { '<25': 1, '25–39': 2, '40–54': 3, '55+': 4 };
export function personaRow(m: MicroData, ageGroup: string, sex: number, stance: string, seed: number): Record<string, string> | null {
  const P = m.analysis; const a = AGE_CODE[ageGroup];
  const cand: { i: number; score: number }[] = [];
  for (let i = 0; i < P.rows.length; i++) {
    if ((a && P.prof[i][0] !== a) || (sex && P.prof[i][1] !== sex)) continue;
    let s = 0, k = 0;
    m.meta.forEach((q) => {
      if (q.rows || q.multi || !q.dir || q.dir === 'none') return;
      const c = P.cols.indexOf(q.id); const v = P.rows[i][c]; if (!(v > 0) || q.options.length < 2) return;
      const pos = (v - 1) / (q.options.length - 1); s += q.dir === 'first' ? 1 - pos : pos; k++;
    });
    cand.push({ i, score: k ? s / k : 0.5 });
  }
  if (!cand.length) return null;
  cand.sort((x, y) => x.score - y.score);
  const band = stance === 'positive' ? [0.7, 1] : stance === 'negative' ? [0, 0.3] : [0.35, 0.65];
  const lo = Math.floor(band[0] * (cand.length - 1)), hi = Math.max(lo, Math.floor(band[1] * (cand.length - 1)));
  const pick = cand[lo + (Math.abs(seed) % (hi - lo + 1))].i;
  const out: Record<string, string> = {};
  m.meta.forEach((q) => {
    if (q.type === 'sum' && q.rows) { out[q.id] = q.rows.map((row, ri) => `${row}: ${P.rows[pick][P.cols.indexOf(`${q.id}_${ri + 1}`)] ?? 0}%`).join(' · '); return; }
    if (q.rows) { const parts = q.rows.map((row, ri) => { const v = P.rows[pick][P.cols.indexOf(`${q.id}_${ri + 1}`)]; return v > 0 ? `${row}: ${q.options[v - 1]}` : null; }).filter(Boolean); if (parts.length) out[q.id] = parts.join(' · '); return; }
    const v = P.rows[pick][P.cols.indexOf(q.id)];
    if (q.multi) { const l = q.options.filter((_, j) => v & (1 << j)); out[q.id] = l.length ? l.join(', ') : '—'; return; }
    out[q.id] = v > 0 ? q.options[v - 1] : 'Δεν με αφορά — δεν το αγοράζω';
  });
  return out;
}
