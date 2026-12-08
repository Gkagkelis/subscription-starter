// HYPERADAR — αρχεία εξαγωγής ανά ερωτώμενο (CSV · SPSS .sps · κωδικοποίηση) + συγκεντρωτικό CSV.
// ΜΙΑ υλοποίηση για browser ΚΑΙ server (Φάση 4: εξαγωγή από τα ΑΠΟΘΗΚΕΥΜΕΝΑ δεδομένα της έρευνας — D-035 Γ). Καθαρός κώδικας.
export type ExportMeta = { id: string; text: string; type: string; options: string[]; rows: string[] | null; multi: boolean; dir?: string; unit?: string | null; has_val?: boolean };
export type ExportPack = { cols: string[]; rows: number[][]; prof: number[][]; nums?: Record<string, (number | null)[]> };
export type ExportMicro = { meta: ExportMeta[]; export: ExportPack };
export const DEMO: { key: string; label: string; col: number; codes: Record<number, string> }[] = [
  { key: '_age', label: 'Ηλικία', col: 0, codes: { 1: '<25', 2: '25–39', 3: '40–54', 4: '55+' } },
  { key: '_sex', label: 'Φύλο', col: 1, codes: { 1: 'Άνδρες', 2: 'Γυναίκες' } },
  { key: '_area', label: 'Περιοχή', col: 2, codes: { 1: 'Μεγάλη πόλη', 2: 'Μικρή/μεσαία πόλη', 3: 'Αγροτική περιοχή' } },
  { key: '_edu', label: 'Μόρφωση', col: 3, codes: { 1: 'Βασική', 2: 'Μέση', 3: 'Ανώτερη/ανώτατη' } },
  { key: '_cls', label: 'Κοινωνική τάξη (αυτοπροσδιορισμός)', col: 4, codes: { 1: 'Εργατική', 2: 'Κατώτερη μεσαία', 3: 'Μεσαία', 4: 'Ανώτερη μεσαία' } }
];

export function buildRowFiles(m: ExportMicro, brief: string, o: { weighting?: string } = {}): { csv: string; sps: string; book: string } {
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
    `* Στάθμιση: ${o.weighting && o.weighting !== 'none' ? o.weighting : 'καμία — κάθε προφίλ μετρά 1'}.`,
    `* ΟΔΗΓΙΕΣ: βάλε το hyperadar_data.csv στον ίδιο φάκελο, άλλαξε τη διαδρομή στη γραμμή /FILE και πάτα Run > All.`,
    `* Για σωστά ελληνικά: Edit > Options > Language > Unicode (πριν ανοίξεις δεδομένα).`,
    `GET DATA`, `  /TYPE=TXT`, `  /FILE='hyperadar_data.csv'`, `  /ENCODING='UTF8'`, `  /DELCASE=LINE`, `  /DELIMITERS=";"`, `  /ARRANGEMENT=DELIMITED`, `  /FIRSTCASE=2`, `  /VARIABLES=`,
    `  id A6`, ...cols.map((c) => `  ${c.name} ${c.fmt}`), `.`,
    `VARIABLE LABELS`, `  id 'Συνθετικό προφίλ (Synthetic Profile)'`, ...cols.map((c) => `  /${c.name} ${q(c.label)}`), `.`,
    `VALUE LABELS`, ...cols.filter((c) => c.values).map((c, k) => `  ${k ? '/' : ''}${c.name} ${Object.entries(c.values!).map(([v, l]) => `${v} ${q(l)}`).join(' ')}`), `.`,
    ...(cols.some((c) => c.miss) ? [`MISSING VALUES ${cols.filter((c) => c.miss).map((c) => c.name).join(' ')} (99).`] : []),
    `EXECUTE.`
  ].join('\r\n');
  const book = '﻿' + ['Μεταβλητή;Ερώτηση;Κωδικός;Τιμή', ...cols.flatMap((c) => (c.values ? Object.entries(c.values).map(([v, l]) => [c.name, c.label, v, l]) : [[c.name, c.label, '', '']]).map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(';')))].join('\r\n');
  return { csv, sps, book };
}

// Συγκεντρωτικό CSV (ποσοστά ανά επιλογή) — από τα ΙΔΙΑ αποτελέσματα που βλέπει ο πελάτης
export function buildAggCsv(results: any[], o: { weighting?: string; n?: number | null } = {}): string {
  const esc = (x: any) => `"${String(x ?? '').replace(/"/g, '""')}"`;
  const out = ['Ερώτηση;Κείμενο;Γραμμή/Επιλογή;Ποσοστό %;Προέλευση'];
  results.forEach((r, i) => {
    if (!r) return; const Q = `Q${i + 1}`; const src = r.kind === 'measured' ? 'Μετρημένο' : r.kind === 'hypothesis' ? 'Υπόθεση (χωρίς αριθμούς)' : 'Εκτίμηση';
    if (Array.isArray(r.distribution)) for (const d of r.distribution) out.push([Q, esc(r.text), esc(d.label), String(d.pct).replace('.', ','), src].join(';'));
    else if (Array.isArray(r.grid)) for (const g of r.grid) for (const d of g.dist ?? []) out.push([Q, esc(r.text), esc(`${g.row} — ${d.label}`), String(d.pct).replace('.', ','), src].join(';'));
    else if (Array.isArray(r.shares)) for (const s of r.shares) out.push([Q, esc(r.text), esc(s.row), String(s.pct).replace('.', ','), src].join(';'));
    else if (Array.isArray(r.themes)) for (const t of r.themes) out.push([Q, esc(r.text), esc(t.theme), String(t.pct).replace('.', ','), src].join(';'));
    else out.push([Q, esc(r.text), '', '', src].join(';'));
  });
  out.push('', `"Προσομοιωμένη έρευνα (Simulated Research): προσομοιωμένες απαντήσεις συνθετικών προφίλ, βασισμένες σε πραγματικά ιστορικά δεδομένα ερευνών — όχι απαντήσεις πραγματικών συμμετεχόντων.";;;;`, `"Στάθμιση: ${o.weighting && o.weighting !== 'none' ? o.weighting : 'καμία'}${o.n ? ` · ${o.n} συνθετικά προφίλ` : ''}";;;;`);
  return '\ufeff' + out.join('\r\n');
}
