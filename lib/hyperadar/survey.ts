// Hyperadar — Μηχανή συνθετικής έρευνας (GWI-style):
// 1) design: από το brief του χρήστη → στοχευμένο ερωτηματολόγιο 10 ερωτήσεων
// 2) run: δείγμα πραγματικών ερωτώμενων + απαντήσεις ανά ερώτηση από 3 πηγές
//    (ΜΕΤΡΗΜΕΝΟ / ΔΗΜΟΣΙΕΥΜΕΝΗ ΕΡΕΥΝΑ / ΣΥΝΘΕΤΙΚΗ ΕΚΤΙΜΗΣΗ με γείωση)
// 3) advise: ανάλυση σε βάθος + συστάσεις
// 4) persona: συνθετικός ερωτώμενος από ΠΡΑΓΜΑΤΙΚΟ προφίλ του δείγματος
//
// ΙΕΡΟΣ ΚΑΝΟΝΑΣ: κάθε νούμερο έχει δηλωμένη προέλευση. Οι εκτιμήσεις
// δένονται πάνω στα μετρημένα (anchors) και περνούν από κανονικοποίηση
// στον κώδικα — το LLM δεν «τυπώνει» ποτέ κατευθείαν στο UI.

import { ask, VARS, VALUE_LABELS, drawRespondent } from './engine';
import { findCategory, prettyCat } from './concept';
import { stats } from './market';
import { llmJson, llmText, brainErrors } from './brain';
import { webStat, webErrors } from './web';

// ---------- Κοινό: δείγμα ----------

export type AgeBand = 'u18' | '18-24' | '25-34' | '35-44' | '45-54' | '55-64' | '65plus';
export const AGE_BAND_LABELS: Record<AgeBand, string> = {
  u18: 'Κάτω των 18', '18-24': '18–24', '25-34': '25–34', '35-44': '35–44',
  '45-54': '45–54', '55-64': '55–64', '65plus': '65+'
};
// Οι έρευνες μετρούν 4 ομάδες: 1=<25, 2=25–39, 3=40–54, 4=55+.
// Οι λεπτές ζώνες πατούν στις κοντινότερες ομάδες (και σημειώνονται ως εκτίμηση).
const BAND_GROUPS: Record<AgeBand, number[]> = {
  u18: [1], '18-24': [1], '25-34': [2], '35-44': [2, 3],
  '45-54': [3], '55-64': [4], '65plus': [4]
};
export function bandsToGroups(bands?: AgeBand[]): number[] | undefined {
  if (!bands || !bands.length) return undefined;
  const s = new Set<number>();
  for (const b of bands) for (const g of BAND_GROUPS[b] ?? []) s.add(g);
  return Array.from(s);
}

export type Sample = {
  n: number;                       // 500 / 700 / 1000 / 2000
  bands?: AgeBand[];
  sex?: number[];                  // 1 άνδρες, 2 γυναίκες
  region?: string;                 // ελεύθερο ή preset («Πανελλαδικά», «Θεσσαλονίκη», «Χανιά»…)
  urban?: number[];                // λύνεται από το region profile
  region_note?: string;
  years?: [number, number];
};

export function marginOfError(n: number): number {
  return Math.round(1.96 * Math.sqrt(0.25 / Math.max(1, n)) * 1000) / 10; // ± ποσοστιαίες μονάδες
}

// Προφίλ περιοχής: ντετερμινιστικά presets + LLM για ελεύθερο κείμενο (στο design)
const BIG = 'προφίλ μεγάλου αστικού κέντρου (>100 χιλ. κάτοικοι)';
const MID = 'προφίλ μεσαίας/μικρής πόλης (10–100 χιλ. κάτοικοι)';
const RUR = 'προφίλ αγροτικής περιοχής/χωριού (έως 10 χιλ. κάτοικοι)';
const REGION_PRESETS: Record<string, { urban?: number[]; note: string }> = {
  'Πανελλαδικά': { note: 'αντιπροσωπευτικό όλης της χώρας' },
  // Πόλεις (dropdown)
  'Αθήνα': { urban: [1], note: BIG },
  'Θεσσαλονίκη': { urban: [1], note: BIG },
  'Πάτρα': { urban: [1], note: BIG },
  'Ηράκλειο': { urban: [1], note: BIG },
  'Λάρισα': { urban: [1], note: BIG },
  'Βόλος': { urban: [2], note: MID },
  'Ιωάννινα': { urban: [2], note: MID },
  'Χανιά': { urban: [2], note: MID },
  'Καβάλα': { urban: [2], note: MID },
  'Καλαμάτα': { urban: [2], note: MID },
  'Ρόδος': { urban: [2], note: MID },
  'Χαλκίδα': { urban: [2], note: MID },
  'Αλεξανδρούπολη': { urban: [2], note: MID },
  'Κέρκυρα': { urban: [2], note: MID },
  'Τρίκαλα': { urban: [2], note: MID },
  'Σέρρες': { urban: [2], note: MID },
  // Περιπτώσεις μεγέθους (όταν δεν ενδιαφέρει συγκεκριμένη πόλη)
  'Μεγάλη πόλη (πάνω από 100 χιλ. κατοίκους)': { urban: [1], note: BIG },
  'Μεσαία/μικρή πόλη (10–100 χιλ. κατοίκους)': { urban: [2], note: MID },
  'Αγροτική περιοχή / χωριό (έως 10 χιλ. κατοίκους)': { urban: [3], note: RUR }
};
export const REGION_OPTIONS = Object.keys(REGION_PRESETS);
export function resolveRegion(region?: string): { urban?: number[]; note: string } {
  if (!region || !region.trim()) return { note: 'αντιπροσωπευτικό όλης της χώρας' };
  return REGION_PRESETS[region.trim()] ?? { note: 'ελεύθερη περιοχή — λύνεται στο σχεδιασμό' };
}

// ---------- 1) Σχεδιασμός ερωτηματολογίου ----------

export type SurveyQ = {
  id: string;
  text: string;
  options: string[];        // 3–5 επιλογές απάντησης (κλίμακα)
  link_var: string | null;  // μετρήσιμη μεταβλητή μας, αν υπάρχει
  web: boolean;             // πιθανό δημοσιευμένο στοιχείο
};

const DESIGN_SYSTEM = `Είσαι ο σχεδιαστής ερευνών του Hyperadar (συνθετικές έρευνες για την ελληνική αγορά).
Σου δίνεται το brief του χρήστη (τι θέλει να μάθει, στόχος, κοινό) και οι ΔΙΑΘΕΣΙΜΕΣ μετρήσιμες μεταβλητές μας (allowed_vars, από 74.503 πραγματικούς Έλληνες ερωτώμενους).

Απάντησε ΜΟΝΟ με έγκυρο JSON:
{
 "goal": "μία πρόταση: τι θέλει να μάθει ο χρήστης",
 "intent": "product" | "content" | "campaign" | "question" | "other",
 "market_query": "2-4 ελληνικές λέξεις: σχετική κατηγορία προϊόντων e-shop (σαν τίτλος κατηγορίας, π.χ. «λιχουδιές σκύλων», «μπύρες»), ή null",
 "region_profile": {"urban": [1 ή 2 ή 3, ...], "note": "..."} — ΜΟΝΟ αν το brief/δείγμα αναφέρει συγκεκριμένη περιοχή που ΔΕΝ είναι preset (π.χ. «Χανιά» → urban [2,3], note «προφίλ μικρής πόλης/ημιαστικό, Κρήτη»), αλλιώς null,
 "questions": [10 αντικείμενα:
   {"text": "ερώτηση έρευνας ΠΑΝΩ στο brief, όπως θα τη ρωτούσε ινστιτούτο",
    "options": ["3-5 επιλογές απάντησης, αμοιβαία αποκλειόμενες, σε φυσική σειρά κλίμακας"],
    "link_var": "όνομα από allowed_vars ΑΝ η ερώτηση απαντιέται από αυτή τη μεταβλητή, αλλιώς null",
    "web": true/false — true αν είναι ΠΙΘΑΝΟ να υπάρχει δημοσιευμένο στατιστικό (χρήση/κατοχή/μέγεθος αγοράς/τάσεις)}
 ]
}

ΚΑΝΟΝΕΣ: Οι 10 ερωτήσεις καλύπτουν: γνώση/χρήση, πρόθεση (αγοράς/θέασης), συχνότητα, διάθεση πληρωμής, κανάλια, εμπόδια, κίνητρα, σύγκριση με ανταγωνισμό, δημογραφική διάθεση, συνολική στάση — ΟΛΕΣ δεμένες στο συγκεκριμένο brief, όχι γενικόλογες. 1-2 ερωτήσεις να πατούν σε allowed_vars όπου πραγματικά ταιριάζει. 2-3 με web:true. Μίλα στον πληθυντικό ευγενείας μέσα στις ερωτήσεις («Πόσο πιθανό είναι να…»).`;

export async function designSurvey(brief: string, region?: string) {
  const j = await llmJson(
    DESIGN_SYSTEM,
    JSON.stringify({
      brief,
      region: region ?? null,
      allowed_vars: Object.fromEntries(Object.entries(VARS).map(([k, v]) => [k, v.label]))
    }),
    2600, 28000
  );
  if (!j) return null;
  const qs: SurveyQ[] = (Array.isArray(j.questions) ? j.questions : [])
    .slice(0, 10)
    .map((x: any, i: number) => ({
      id: 'q' + (i + 1),
      text: String(x?.text ?? '').slice(0, 300),
      options: (Array.isArray(x?.options) ? x.options : []).slice(0, 5).map((o: any) => String(o).slice(0, 80)),
      link_var: x?.link_var && String(x.link_var) in VARS ? String(x.link_var) : null,
      web: Boolean(x?.web)
    }))
    .filter((q: SurveyQ) => q.text && q.options.length >= 2);

  // Κατηγορία αγοράς: το LLM περιγράφει, ο ΚΩΔΙΚΑΣ ταιριάζει
  let category: string | null = null;
  if (j.market_query) category = findCategory(String(j.market_query)).category ?? null;
  const market: any = category ? stats(category) : null;

  const rp = j.region_profile && Array.isArray(j.region_profile.urban)
    ? { urban: j.region_profile.urban.map(Number).filter((u: number) => u >= 1 && u <= 3), note: String(j.region_profile.note ?? '').slice(0, 160) }
    : null;

  return {
    goal: String(j.goal ?? '').slice(0, 300),
    intent: String(j.intent ?? 'other'),
    category,
    category_label: prettyCat(category),
    market: market && market.status === 'ok' ? market : null,
    region_profile: rp,
    questions: qs
  };
}

// ---------- 2) Τρέξιμο έρευνας ----------

const AGE_GROUP_LABELS: Record<number, string> = { 1: '<25', 2: '25–39', 3: '40–54', 4: '55+' };

function crosstab(v: string, base: any, sample: { n: number; seed: number }) {
  const byAge: any[] = [];
  const groups: number[] = base.age?.length ? base.age : [1, 2, 3, 4];
  for (const g of groups) {
    const r: any = ask({ var: v, ...base, age: [g], sample: { n: Math.ceil(sample.n / 4), seed: sample.seed + g } });
    if (r.status === 'ok') byAge.push({ group: AGE_GROUP_LABELS[g], pct: r.value });
  }
  const bySex: any[] = [];
  for (const s of [1, 2]) {
    const r: any = ask({ var: v, ...base, sex: [s], sample: { n: Math.ceil(sample.n / 2), seed: sample.seed + 10 + s } });
    if (r.status === 'ok') bySex.push({ group: s === 1 ? 'Άνδρες' : 'Γυναίκες', pct: r.value });
  }
  return { byAge, bySex };
}

const ESTIMATE_SYSTEM = `Είσαι το στατιστικό μοντέλο εκτίμησης του Hyperadar. Παράγεις ΣΥΝΘΕΤΙΚΕΣ ΕΚΤΙΜΗΣΕΙΣ κατανομών για ερωτήσεις έρευνας στην Ελλάδα, ΔΕΜΕΝΕΣ στα anchors που σου δίνονται (ΜΕΤΡΗΜΕΝΑ ποσοστά από 74.503 πραγματικούς ερωτώμενους, στοιχεία αγοράς, δημοσιευμένα ευρήματα). Το προφίλ του δείγματος (ηλικίες, φύλο, περιοχή) πρέπει να επηρεάζει τις εκτιμήσεις σου με λογικό τρόπο.

Απάντησε ΜΟΝΟ με έγκυρο JSON:
{"estimates": [για ΚΑΘΕ ερώτηση με τη σειρά που δόθηκε:
  {"id": "...", "distribution": [ποσοστό ανά επιλογή, ΙΔΙΑ σειρά με τις options, άθροισμα 100],
   "confidence": "μέτρια" | "χαμηλή",
   "rationale": "μία σύντομη πρόταση: σε ποια anchors στηρίχθηκες"}]}

ΚΑΝΟΝΕΣ: Ρεαλισμός, όχι ομοιόμορφες κατανομές-τεμπελιάς και όχι ακραία 90/10 χωρίς λόγο. Αν τα anchors δείχνουν οικονομική πίεση, οι απαντήσεις διάθεσης πληρωμής γέρνουν χαμηλά. confidence «μέτρια» μόνο όταν πατάς σε σχετικό anchor, αλλιώς «χαμηλή».`;

export async function runSurvey(input: {
  brief: string;
  goal?: string;
  questions: SurveyQ[];
  sample: Sample;
  category?: string | null;
}) {
  const seed = (Date.now() % 2147483647) >>> 0;
  const years: [number, number] = input.sample.years ?? [2015, 2025];
  const ageGroups = bandsToGroups(input.sample.bands);
  let rr = input.sample.urban?.length
    ? { urban: input.sample.urban, note: input.sample.region_note ?? '' }
    : resolveRegion(input.sample.region);
  if (rr.note.startsWith('ελεύθερη')) {
    const j = await llmJson(
      'Δίνεται όνομα ελληνικής περιοχής/πόλης. Απάντησε ΜΟΝΟ JSON: {"urban":[1 και/ή 2 και/ή 3],"note":"σύντομο προφίλ"} όπου 1=μεγάλη πόλη >100χιλ, 2=μεσαία/μικρή πόλη 10-100χιλ, 3=αγροτική/χωριό <10χιλ. Για νησί/νομό δώσε το μείγμα του (π.χ. [2,3]).',
      String(input.sample.region), 200, 10000
    );
    const u = Array.isArray(j?.urban) ? j.urban.map(Number).filter((x: number) => x >= 1 && x <= 3) : [];
    rr = u.length
      ? { urban: u, note: `${input.sample.region}: ${String(j.note ?? '').slice(0, 120)} (μοντελοποιημένο προφίλ)` }
      : { note: 'η περιοχή δεν αναγνωρίστηκε — πανελλαδικό προφίλ' };
  }
  const base = { age: ageGroups, sex: input.sample.sex, urban: rr.urban, years };
  const n = Math.min(Math.max(input.sample.n || 1000, 100), 5000);
  const sample = { n, seed };

  // Λεπτές ζώνες ηλικίας που δεν μετριούνται αυτούσιες → σημείωση
  const fineBands = (input.sample.bands ?? []).filter((b) => ['u18', '18-24', '25-34', '35-44', '45-54', '55-64', '65plus'].includes(b));
  const bandNote = fineBands.length
    ? 'Οι έρευνες μετρούν τις ομάδες <25 / 25–39 / 40–54 / 55+. Οι ζώνες που διάλεξες πατούν στις κοντινότερες ομάδες.'
    : null;

  // 1ο πέρασμα: μετρημένα + ζωντανό ψάξιμο (παράλληλα)
  const results: any[] = new Array(input.questions.length).fill(null);
  const webIdx: number[] = [];
  const estIdx: number[] = [];
  input.questions.forEach((q, i) => {
    if (q.link_var && q.link_var in VARS) {
      const r: any = ask({ var: q.link_var, ...base, sample });
      if (r.status === 'ok') {
        const dist = (r.distribution ?? []).map((d: any) => ({ label: d.label, pct: d.pct }));
        results[i] = {
          ...q, kind: 'measured', n: r.n, value: r.value, national: r.national,
          distribution: dist.length ? dist : null,
          crosstab: crosstab(q.link_var, base, sample),
          source_label: `ΜΕΤΡΗΜΕΝΟ · n=${r.n.toLocaleString('el-GR')}`
        };
        return;
      }
    }
    if (q.web && webIdx.length < 3) webIdx.push(i);
    else estIdx.push(i);
  });

  const webRes = await Promise.all(webIdx.map((i) => webStat(input.questions[i].text, input.brief)));
  const webAnchors: string[] = [];
  webIdx.forEach((qi, k) => {
    const w = webRes[k];
    if (w && w.found && w.source_url) {
      webAnchors.push(w.stat_text);
      results[qi] = {
        ...input.questions[qi], kind: 'web', stat_text: w.stat_text, pct: w.pct, year: w.year,
        source_internal: { title: w.source_title, url: w.source_url }, // μόνο για εσωτερικό έλεγχο — ΔΕΝ εμφανίζεται στον πελάτη
        source_label: `ΔΗΜΟΣΙΕΥΜΕΝΗ ΕΡΕΥΝΑ${w.year ? ' · ' + w.year : ''}`
      };
    } else {
      estIdx.push(qi);
    }
  });

  // 2ο πέρασμα: συνθετικές εκτιμήσεις με γείωση — ΜΙΑ κλήση για όλες
  if (estIdx.length) {
    estIdx.sort((a, b) => a - b);
    const anchors = {
      measured: results.filter((r) => r?.kind === 'measured').map((r) => ({ q: r.text, value_pct: r.value, distribution: r.distribution })),
      market: input.category ? stats(input.category) : null,
      published: webAnchors,
      sample_profile: {
        n, ages: input.sample.bands ?? 'όλες', sex: input.sample.sex ?? 'όλα',
        region: input.sample.region ?? 'Πανελλαδικά', region_note: rr.note, years
      }
    };
    const j = await llmJson(
      ESTIMATE_SYSTEM,
      JSON.stringify({
        brief: input.brief,
        anchors,
        questions: estIdx.map((i) => ({ id: input.questions[i].id, text: input.questions[i].text, options: input.questions[i].options }))
      }),
      2600, 28000
    );
    const byId = new Map<string, any>();
    for (const e of j?.estimates ?? []) if (e?.id) byId.set(String(e.id), e);
    for (const i of estIdx) {
      const q = input.questions[i];
      const e = byId.get(q.id);
      let dist: { label: string; pct: number }[] | null = null;
      if (e && Array.isArray(e.distribution) && e.distribution.length === q.options.length) {
        let vals = e.distribution.map((x: any) => Math.max(0, Number(x) || 0));
        const sum = vals.reduce((a: number, b: number) => a + b, 0);
        if (sum > 0) {
          vals = vals.map((v: number) => Math.round((v / sum) * 1000) / 10); // κανονικοποίηση στο 100 — στον ΚΩΔΙΚΑ
          dist = q.options.map((label, k) => ({ label, pct: vals[k] }));
        }
      }
      results[i] = dist
        ? { ...q, kind: 'estimate', distribution: dist, confidence: e.confidence === 'μέτρια' ? 'μέτρια' : 'χαμηλή', rationale: String(e.rationale ?? '').slice(0, 200), source_label: 'ΣΥΝΘΕΤΙΚΗ ΕΚΤΙΜΗΣΗ' }
        : { ...q, kind: 'hypothesis', source_label: 'ΥΠΟΘΕΣΗ · προς έλεγχο', note: 'Δεν στάθηκε δυνατή αξιόπιστη εκτίμηση — θέλει πραγματική μέτρηση.' };
    }
  }

  // Συνολική βεβαιότητα
  let conf = 30;
  for (const r of results) {
    if (!r) continue;
    if (r.kind === 'measured') conf += 7;
    else if (r.kind === 'web') conf += 5;
    else if (r.kind === 'estimate') conf += r.confidence === 'μέτρια' ? 3 : 1;
  }
  const confidence = Math.min(95, conf);

  return {
    seed,
    sample: {
      n, margin_of_error: marginOfError(n),
      ages: (input.sample.bands ?? []).map((b) => AGE_BAND_LABELS[b]),
      sex: input.sample.sex?.length === 1 ? (input.sample.sex[0] === 1 ? 'Άνδρες' : 'Γυναίκες') : 'Όλα τα φύλα',
      region: input.sample.region || 'Πανελλαδικά',
      region_note: rr.note, years, band_note: bandNote
    },
    results: results.filter(Boolean),
    confidence,
    confidence_label: confidence >= 75 ? 'Υψηλή' : confidence >= 55 ? 'Μέτρια' : 'Χαμηλή',
    disclaimer: 'Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών'
  };
}

// ---------- 3) Συμβουλή σε βάθος ----------

const ADVISE_SYSTEM = `Είσαι ο ανώτερος ερευνητικός σύμβουλος του Hyperadar. Σου δίνεται ολόκληρη συνθετική έρευνα (brief, δείγμα, αποτελέσματα ανά ερώτηση με την προέλευσή τους). Κάνε ανάλυση ΣΕ ΒΑΘΟΣ.

Απάντησε ΜΟΝΟ με έγκυρο JSON:
{"headline": "ένα δυνατό συμπέρασμα-τίτλος",
 "findings": ["4-6 ευρήματα: τι δείχνει η έρευνα, πάντα με αναφορά στο νούμερο και στην ερώτηση απ' όπου προκύπτει"],
 "risks": ["2-3 κίνδυνοι/κόκκινες σημαίες"],
 "recommendations": ["3-5 συγκεκριμένες συστάσεις δράσης, πρακτικές, στον ενικό"],
 "next_steps": ["2-3 επόμενα βήματα (τι να μετρήσει/δοκιμάσει μετά)"]}

ΚΑΝΟΝΕΣ: Χρησιμοποίησε ΜΟΝΟ τα νούμερα που σου δόθηκαν, ΑΥΤΟΥΣΙΑ. Ξεχώρισε στο λόγο σου τα μετρημένα από τις εκτιμήσεις όπου είναι κρίσιμο. Γράψε σαν senior σύμβουλος: καθαρά, χωρίς φλυαρία, με θέση.`;

export async function adviseSurvey(brief: string, runResult: any) {
  const slim = {
    brief,
    sample: runResult.sample,
    results: (runResult.results ?? []).map((r: any) => ({
      q: r.text, kind: r.kind, value: r.value ?? r.pct ?? null,
      distribution: r.distribution ?? null, stat: r.stat_text ?? null, confidence: r.confidence ?? null
    }))
  };
  const j = await llmJson(ADVISE_SYSTEM, JSON.stringify(slim), 2200, 28000);
  if (!j) return null;
  const arr = (x: any, max: number) => (Array.isArray(x) ? x.slice(0, max).map(String) : []);
  return {
    headline: String(j.headline ?? '').slice(0, 200),
    findings: arr(j.findings, 6),
    risks: arr(j.risks, 3),
    recommendations: arr(j.recommendations, 5),
    next_steps: arr(j.next_steps, 3)
  };
}

// ---------- 4) Συνθετικός ερωτώμενος ----------

const SEX_L: Record<number, string> = { 1: 'άνδρας', 2: 'γυναίκα' };
const URBAN_L: Record<number, string> = { 1: 'μεγάλη πόλη', 2: 'μικρή πόλη', 3: 'αγροτική περιοχή' };

function profileFacts(p: any): string[] {
  const facts: string[] = [];
  facts.push(`${SEX_L[p.sex] ?? 'άτομο'}, ηλικιακή ομάδα ${AGE_GROUP_LABELS[p.age_group] ?? '—'}, ζει σε ${URBAN_L[p.urban] ?? '—'}`);
  for (const [v, val] of Object.entries(p.answers ?? {})) {
    if (val == null) continue;
    const lbl = (VALUE_LABELS as any)[v]?.[val as number];
    if (lbl) facts.push(`${(VARS as any)[v]?.label ?? v}: «${lbl}»`);
  }
  return facts.slice(0, 10);
}

const PERSONA_SYSTEM = `Δημιουργείς την ταυτότητα ενός ΣΥΝΘΕΤΙΚΟΥ ερωτώμενου για πλατφόρμα ερευνών. Σου δίνονται τα ΠΡΑΓΜΑΤΙΚΑ χαρακτηριστικά του (από ανώνυμο ερωτώμενο έρευνας) και το θέμα της έρευνας.
Απάντησε ΜΟΝΟ με JSON:
{"name": "ελληνικό όνομα + αρχικό επωνύμου που ταιριάζει σε φύλο/ηλικία (π.χ. «Μαρία Κ.»)",
 "age": συγκεκριμένη ηλικία (αριθμός) ΜΕΣΑ στην ηλικιακή του ομάδα,
 "occupation": "πιθανό επάγγελμα/ρόλος συμβατό με το προφίλ",
 "bio": "2-3 προτάσεις πρώτου προσώπου: ποιος είμαι, πώς ζω — ΣΥΜΒΑΤΟ με τα χαρακτηριστικά, σχετικό με το θέμα",
 "traits": ["3 σύντομα χαρακτηριστικά προσωπικότητας"]}`;

export async function personaStart(opts: { brief: string; sample: Sample }) {
  const ageGroups = bandsToGroups(opts.sample.bands);
  const rr = opts.sample.urban?.length ? { urban: opts.sample.urban } : resolveRegion(opts.sample.region);
  const seed = (Date.now() % 2147483647) >>> 0;
  const p = drawRespondent({ age: ageGroups, sex: opts.sample.sex, urban: rr.urban, years: opts.sample.years ?? [2015, 2025], seed });
  if (!p) return null;
  const facts = profileFacts(p);
  const j = await llmJson(PERSONA_SYSTEM, JSON.stringify({ topic: opts.brief, facts }), 900, 22000, 0.9);
  return {
    seed,
    profile: {
      sex: p.sex, age_group: AGE_GROUP_LABELS[p.age_group as number] ?? '—',
      urban: URBAN_L[p.urban as number] ?? '—', facts
    },
    identity: j
      ? {
          name: String(j.name ?? 'Ερωτώμενος').slice(0, 60),
          age: Number(j.age) || null,
          occupation: String(j.occupation ?? '').slice(0, 80),
          bio: String(j.bio ?? '').slice(0, 500),
          traits: Array.isArray(j.traits) ? j.traits.slice(0, 3).map(String) : []
        }
      : null,
    disclaimer: 'Συνθετικό πρόσωπο βασισμένο σε πραγματικό, ανώνυμο προφίλ ερωτώμενου'
  };
}

export async function personaChat(opts: {
  brief: string;
  identity: any;
  facts: string[];
  history: { role: 'user' | 'assistant'; content: string }[];
}) {
  const sys = `Είσαι ο/η ${opts.identity?.name ?? 'συνθετικός ερωτώμενος'}, ${opts.identity?.age ?? ''} ετών, ${opts.identity?.occupation ?? ''}. ΠΡΑΓΜΑΤΙΚΑ χαρακτηριστικά σου (από ανώνυμη έρευνα): ${opts.facts.join(' · ')}. Βιογραφικό: ${opts.identity?.bio ?? ''}
Μιλάς ΠΑΝΤΑ σε πρώτο πρόσωπο, φυσικά, σαν άνθρωπος σε ποιοτική συνέντευξη για το θέμα: «${opts.brief}». Μένεις ΣΥΝΕΠΗΣ με τα χαρακτηριστικά σου (αν δυσκολεύεσαι οικονομικά, αυτό φαίνεται στις απαντήσεις σου). Απαντάς με προσωπική εμπειρία και γνώμη — ΠΟΤΕ στατιστικά, ποσοστά ή «οι Έλληνες πιστεύουν». 2-5 προτάσεις τη φορά, καθημερινή γλώσσα.`;
  const reply = await llmText(sys, opts.history.slice(-12), 500, 22000);
  return reply;
}

export { brainErrors, webErrors };
