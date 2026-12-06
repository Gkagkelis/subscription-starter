// Hyperadar engine σε TypeScript — τρέχει σε Vercel (χωρίς Python).
// Κανόνας: ο κώδικας μετράει. Εδώ υλοποιείται το ΜΕΤΡΗΜΕΝΟ μονοπάτι
// (πραγματικές απαντήσεις). Το ΜΟΝΤΕΛΟ (logistic regression) τρέχει μόνο
// στο python/ σε host με Python — εδώ επιστρέφουμε ειλικρινές
// insufficient_data αντί να μαντέψουμε.

import fs from 'fs';
import path from 'path';

export const VARS: Record<string, { thr: number; label: string }> = {
  eu_image: { thr: 4, label: 'θετική εικόνα ΕΕ' },
  trust_eu: { thr: 2, label: 'εμπιστοσύνη ΕΕ' },
  trust_gov: { thr: 2, label: 'εμπιστοσύνη κυβέρνησης' },
  left_right: { thr: 3, label: 'δεξιά' },
  bills: { thr: 3, label: 'δυσκολία πληρωμών' },
  dem_sat_gr: { thr: 3, label: 'ικανοποίηση δημοκρατίας' },
  voice_gr: { thr: 3, label: 'η φωνή μου μετράει' },
  eu_future: { thr: 3, label: 'αισιοδοξία ΕΕ' },
  economy: { thr: 3, label: 'καλή οικονομία' },
  currency: { thr: 1, label: 'υπέρ ευρώ' },
  eu_climate: { thr: 1, label: 'κλίμα σημαντικό' },
  me_immig: { thr: 1, label: 'μετανάστευση' }
};

const DEMO = ['year', 'age', 'sex', 'education', 'urban', 'occupation', 'household'] as const;

export const VALUE_LABELS: Record<string, Record<number, string>> = {
  bills: { 1: 'Ποτέ/σχεδόν ποτέ', 2: 'Μερικές φορές', 3: 'Τις περισσότερες φορές' },
  economy: { 1: 'Πολύ κακή', 2: 'Μάλλον κακή', 3: 'Μάλλον καλή', 4: 'Πολύ καλή' },
  eu_image: { 1: 'Πολύ αρνητική', 2: 'Αρνητική', 3: 'Ουδέτερη', 4: 'Θετική', 5: 'Πολύ θετική' },
  dem_sat_gr: { 1: 'Καθόλου', 2: 'Όχι πολύ', 3: 'Αρκετά', 4: 'Πολύ' },
  eu_future: { 1: 'Πολύ απαισιόδοξος', 2: 'Μάλλον απαισιόδοξος', 3: 'Μάλλον αισιόδοξος', 4: 'Πολύ αισιόδοξος' },
  left_right: { 1: 'Αριστερά', 2: 'Κέντρο', 3: 'Δεξιά' },
  trust_eu: { 1: 'Δεν εμπιστεύεται', 2: 'Εμπιστεύεται' },
  trust_gov: { 1: 'Δεν εμπιστεύεται', 2: 'Εμπιστεύεται' },
  currency: { 0: 'Κατά', 1: 'Υπέρ' },
  eu_climate: { 0: 'Όχι σημαντικό', 1: 'Σημαντικό' },
  me_immig: { 0: 'Όχι σημαντικό', 1: 'Σημαντικό' },
  voice_gr: { 1: 'Διαφωνώ απόλυτα', 2: 'Διαφωνώ', 3: 'Συμφωνώ', 4: 'Συμφωνώ απόλυτα' }
};
const COLS = [...DEMO, 'social_class', ...Object.keys(VARS)];

type Data = { n: number; col: Record<string, Float64Array> };
let _data: Data | null = null;

function load(): Data {
  if (_data) return _data;
  const file = path.join(process.cwd(), 'data', 'greeks_coded.csv');
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const header = lines[0].replace(/^﻿/, '').split(',');
  const idx: Record<string, number> = {};
  for (const c of COLS) idx[c] = header.indexOf(c);
  const n = lines.length - 1;
  const col: Record<string, Float64Array> = {};
  for (const c of COLS) col[c] = new Float64Array(n).fill(NaN);
  let m = 0;
  for (let i = 1; i < lines.length; i++) {
    const row = lines[i];
    if (!row) continue;
    const parts = row.split(',');
    for (const c of COLS) {
      const v = parts[idx[c]];
      if (v !== undefined && v !== '') {
        const f = Number(v);
        if (!Number.isNaN(f)) col[c][m] = f;
      }
    }
    m++;
  }
  // Φύλο: στο αρχείο 1=άνδρας, 0=γυναίκα· στην εφαρμογή 1=άνδρας, 2=γυναίκα
  if (col.sex) for (let i = 0; i < m; i++) if (col.sex[i] === 0) col.sex[i] = 2;
  // Περιοχή: στο αρχείο 1=αγροτική/χωριό, 2=μικρή/μεσαία πόλη, 3=μεγάλη πόλη (κωδικοποίηση Ευρωβαρόμετρου —
  // επιβεβαιώνεται: το 3 έχει τη μεγαλύτερη μόρφωση). Στην εφαρμογή 1=μεγάλη πόλη, 3=αγροτική (όπως Eurostat DEG1/2/3).
  if (col.urban) for (let i = 0; i < m; i++) if (!Number.isNaN(col.urban[i])) col.urban[i] = 4 - col.urban[i];
  _data = { n: m, col };
  return _data;
}

export type Query = {
  var: string;
  age?: number[];
  sex?: number[];
  edu?: number[];
  urban?: number[];
  years?: [number, number];
  // Πραγματική δειγματοληψία: τράβηξε n τυχαίους ερωτώμενους (με seed για αναπαραγωγή)
  sample?: { n: number; seed: number };
};

// xorshift32 — φτηνό, αναπαραγώγιμο «ζάρι»
function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function ask(q: Query) {
  const spec = VARS[q.var];
  if (!spec)
    return { status: 'unknown_var', var: q.var, known_vars: Object.keys(VARS) };

  const d = load();
  const [y0, y1] = q.years ?? [2000, 2025];
  const inSet = (arr: number[] | undefined, v: number) =>
    !arr || arr.length === 0 || arr.includes(v);

  let audN = 0, obsN = 0, obsHit = 0, natN = 0, natHit = 0;
  const counts = new Map<number, number>();
  const { col } = d;
  const vv = col[q.var];

  // Αν ζητήθηκε δείγμα: μάζεψε τους επιλέξιμους, ανακάτεψε με seed, κράτα n
  let pick: Set<number> | null = null;
  if (q.sample && q.sample.n > 0) {
    const idxs: number[] = [];
    for (let i = 0; i < d.n; i++) {
      const yr = col.year[i];
      if (!(yr >= y0 && yr <= y1)) continue;
      if (Number.isNaN(vv[i])) continue;
      if (inSet(q.age, col.age[i]) && inSet(q.sex, col.sex[i]) && inSet(q.edu, col.education[i]) && inSet(q.urban, col.urban[i]))
        idxs.push(i);
    }
    if (idxs.length > q.sample.n) {
      const r = rng(q.sample.seed);
      for (let i = idxs.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
      }
      idxs.length = q.sample.n;
    }
    pick = new Set(idxs);
  }

  for (let i = 0; i < d.n; i++) {
    const yr = col.year[i];
    if (!(yr >= y0 && yr <= y1)) continue;
    const val = vv[i];
    if (!Number.isNaN(val)) {
      natN++;
      if (val >= spec.thr) natHit++;
    }
    if (
      inSet(q.age, col.age[i]) &&
      inSet(q.sex, col.sex[i]) &&
      inSet(q.edu, col.education[i]) &&
      inSet(q.urban, col.urban[i])
    ) {
      audN++;
      if (!Number.isNaN(val) && (!pick || pick.has(i))) {
        obsN++;
        if (val >= spec.thr) obsHit++;
        counts.set(val, (counts.get(val) ?? 0) + 1);
      }
    }
  }

  const base = {
    status: 'ok' as const,
    var: q.var,
    label: spec.label,
    audience_n: audN,
    years: [y0, y1],
    disclaimer: 'Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών'
  };

  if (obsN >= 100) {
    const labels = VALUE_LABELS[q.var] ?? {};
    const dist = Array.from(counts.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([v, c]) => ({
        value: v,
        label: labels[v] ?? String(v),
        pct: Math.round((c / obsN) * 1000) / 10
      }));
    const out: any = {
      ...base,
      type: 'measured',
      value: Math.round((obsHit / obsN) * 1000) / 10,
      n: obsN,
      national: natN ? Math.round((natHit / natN) * 1000) / 10 : null,
      distribution: dist
    };
    if (obsN < 200) out.warning = 'small_sample';
    return out;
  }
  const m = modeled(q, base, y0, y1);
  if (m) return m;
  return {
    ...base,
    status: 'insufficient_data',
    hint: 'Στενό κοινό για μέτρηση — διεύρυνε ηλικίες/περιοχές ή τα χρόνια. (Το στατιστικό μοντέλο για στενά κοινά έρχεται στην επόμενη έκδοση.)'
  };
}


// --- ΜΟΝΤΕΛΟ: προ-εκπαιδευμένα βάρη από python/precompute_model.py ---
const MODEL_DEMO = ['age', 'sex', 'education', 'urban', 'occupation', 'household'];
let _model: any | null = null;
function loadModel(): any {
  if (_model) return _model;
  const file = path.join(process.cwd(), 'data', 'model_params.json');
  _model = JSON.parse(fs.readFileSync(file, 'utf8'));
  return _model;
}
function pyStr(v: number): string {
  return Number.isNaN(v) ? 'nan' : v.toFixed(1);
}
function snapWindow(y0: number, y1: number): string | null {
  const m = loadModel().windows;
  const key = `${y0}-${y1}`;
  if (m[key]) return key;
  if (y0 >= 2018 && m['2020-2025']) return '2020-2025';
  if (y0 >= 2008 && m['2015-2025']) return '2015-2025';
  return null;
}
function modeled(q: Query, base: any, y0: number, y1: number) {
  const wkey = snapWindow(y0, y1);
  if (!wkey) return null;
  const params = loadModel().windows[wkey]?.[q.var];
  if (!params) return null;
  const d = load();
  const { col } = d;
  const inSet = (arr: number[] | undefined, v: number) =>
    !arr || arr.length === 0 || arr.includes(v);
  const [w0, w1] = wkey.split('-').map(Number);
  const preds: number[] = [];
  for (let i = 0; i < d.n; i++) {
    const yr = col.year[i];
    if (!(yr >= w0 && yr <= w1)) continue;
    if (
      !inSet(q.age, col.age[i]) || !inSet(q.sex, col.sex[i]) ||
      !inSet(q.edu, col.education[i]) || !inSet(q.urban, col.urban[i])
    ) continue;
    let z = params.bias + params.delta;
    for (const c of MODEL_DEMO) {
      let v = col[c][i];
      if (c === 'sex' && v === 2) v = 0; // πίσω στην κωδικοποίηση του μοντέλου (0=γυναίκα)
      if (c === 'urban' && !Number.isNaN(v)) v = 4 - v; // πίσω στην κωδικοποίηση του αρχείου (1=αγροτική)
      let w = params.weights[`${c}_${pyStr(v)}`];
      if (w === undefined && !Number.isNaN(v)) w = params.weights[`${c}_${String(Math.round(v))}`];
      if (w !== undefined) z += w;
    }
    preds.push(1 / (1 + Math.exp(-z)));
  }
  if (preds.length === 0) return null;
  preds.sort((a, b) => a - b);
  const mean = preds.reduce((a, b) => a + b, 0) / preds.length;
  const pct = (p: number) => preds[Math.min(preds.length - 1, Math.max(0, Math.round((preds.length - 1) * p)))];
  return {
    ...base,
    years: [w0, w1],
    type: 'modeled',
    value: Math.round(mean * 1000) / 10,
    error_margin: 2.5,
    range: [Math.round(pct(0.1) * 100), Math.round(pct(0.9) * 100)],
    national: params.anchor,
    delta_national: Math.round((mean * 100 - params.anchor) * 10) / 10
  };
}
// --- Αντιστοίχιση ελεύθερης ερώτησης σε μεταβλητή (ντετερμινιστική) ---
const KEYWORDS: Record<string, string[]> = {
  eu_image: ['ευρωπαικη ενωση', 'εε', 'εικονα της εε', 'ευρωπη', 'φιλοευρωπα'],
  trust_eu: ['εμπιστοσυνη στην εε', 'εμπιστευονται την ευρωπαικη'],
  trust_gov: ['κυβερνηση', 'εμπιστοσυνη στην κυβερνηση', 'κρατος'],
  left_right: ['δεξια', 'αριστερα', 'ιδεολογια', 'πολιτικη θεση'],
  bills: ['λογαριασμους', 'δυσκολια πληρωμης', 'τα βγαζουν περα', 'οικονομικη δυσκολια', 'ακριβεια στο νοικοκυριο'],
  dem_sat_gr: ['δημοκρατια', 'ικανοποιηση απο τη δημοκρατια'],
  voice_gr: ['η φωνη μου μετραει', 'επιρροη στα κοινα'],
  eu_future: ['μελλον της εε', 'αισιοδοξια για την ευρωπη'],
  economy: ['οικονομια', 'κατασταση της οικονομιας', 'οικονομικη κατασταση'],
  currency: ['ευρω', 'νομισμα', 'δραχμη'],
  eu_climate: ['κλιμα', 'κλιματικη αλλαγη', 'περιβαλλον'],
  me_immig: ['μεταναστευση', 'μεταναστες', 'προσφυγικο']
};

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

export function matchQuestion(question: string) {
  const qn = norm(question || '');
  const scores: [string, number][] = [];
  for (const [v, kws] of Object.entries(KEYWORDS)) {
    let best = 0;
    for (const kw of kws) {
      if (qn.includes(kw)) best = Math.max(best, kw.length > 6 ? 1.0 : 0.8);
      else {
        const words = kw.split(' ').filter((w) => w.length > 3);
        if (words.length && words.every((w) => qn.includes(w.slice(0, 6))))
          best = Math.max(best, 0.6);
      }
    }
    if (best) scores.push([v, best]);
  }
  scores.sort((a, b) => b[1] - a[1]);
  const cand = (vs: string[]) => vs.map((v) => ({ var: v, label: VARS[v].label }));
  if (!scores.length)
    return { match: 'none' as const, var: null, relevance: 0, candidates: cand(Object.keys(VARS).slice(0, 3)) };
  const [v, sc] = scores[0];
  return {
    match: sc >= 0.8 ? ('exact' as const) : ('close' as const),
    var: v,
    relevance: Math.round(sc * 100),
    candidates: cand(scores.slice(0, 3).map((x) => x[0]))
  };
}


// Τράβηξε έναν πραγματικό ερωτώμενο που ταιριάζει στα φίλτρα — για τον
// «συνθετικό ερωτώμενο». Επιστρέφει τις πραγματικές του απαντήσεις.
export function drawRespondent(f: { age?: number[]; sex?: number[]; urban?: number[]; years?: [number, number]; seed: number }) {
  const d = load();
  const { col } = d;
  const [y0, y1] = f.years ?? [2015, 2025];
  const inSet = (arr: number[] | undefined, v: number) => !arr || arr.length === 0 || arr.includes(v);
  const idxs: number[] = [];
  for (let i = 0; i < d.n; i++) {
    const yr = col.year[i];
    if (!(yr >= y0 && yr <= y1)) continue;
    if (Number.isNaN(col.age[i]) || Number.isNaN(col.sex[i])) continue;
    if (inSet(f.age, col.age[i]) && inSet(f.sex, col.sex[i]) && inSet(f.urban, col.urban[i])) idxs.push(i);
  }
  if (!idxs.length) return null;
  let s = (f.seed >>> 0) || 1;
  s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
  const i = idxs[Math.floor((s / 4294967296) * idxs.length)];
  const g = (c: string) => (Number.isNaN(col[c]?.[i]) ? null : col[c][i]);
  return {
    year: g('year'), sex: g('sex'), age_group: g('age'), urban: g('urban'),
    education: g('education'), household: g('household'), occupation: g('occupation'), social_class: g('social_class'),
    answers: Object.fromEntries(Object.keys(VARS).map((v) => [v, g(v)]))
  };
}

// Δημογραφικά του πάνελ (για τη σύντηξη με επίσημα στατιστικά): ηλικιακή ομάδα 1–4, φύλο 1/2,
// μόρφωση 1–3, περιοχή 1–3 (μεγάλη πόλη / μικρή-μεσαία / αγροτική). NaN = άγνωστο.
export function panelDemo(years: [number, number] = [2015, 2025]) {
  const d = load();
  const { col } = d;
  const idx: number[] = [];
  for (let i = 0; i < d.n; i++) {
    const yr = col.year[i];
    if (yr >= years[0] && yr <= years[1] && !Number.isNaN(col.age[i]) && !Number.isNaN(col.sex[i])) idx.push(i);
  }
  return { idx, age: col.age, sex: col.sex, edu: col.education, urban: col.urban, cls: col.social_class, hh: col.household, occ: col.occupation, year: col.year };
}
