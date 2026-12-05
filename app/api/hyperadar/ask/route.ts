import { NextRequest, NextResponse } from 'next/server';
import { ask, matchQuestion, VARS } from '@/lib/hyperadar/engine';
import { concept, findCategory, prettyCat } from '@/lib/hyperadar/concept';
import { stats } from '@/lib/hyperadar/market';
import { brain, brainErrors } from '@/lib/hyperadar/brain';
import { webStat, webErrors } from '@/lib/hyperadar/web';

// --- Αυτόματη αναγνώριση πρόθεσης: προϊόν ή ερώτηση στάσης; ---
const PRODUCT_SIGNALS = ['προιον', 'προϊόν', 'λανσαρ', 'βγαλω', 'δημιουργ', 'φτιαξ', 'πουλ', 'κυκλοφορ', 'συσκευασ', 'μαρκα', 'μάρκα', 'brand', 'ml', 'γρ ', 'gr ', 'lt', 'λιτρ'];
function deacc(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}
function extractPrice(text: string): number | undefined {
  const m =
    deacc(text).match(/(?:στα|στις|τιμη|τιμή|απο|από)?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:€|ευρω)/) ??
    text.match(/€\s*(\d+(?:[.,]\d{1,2})?)/);
  return m ? Number(m[1].replace(',', '.')) : undefined;
}
function looksLikeProduct(text: string, matchKind: string): boolean {
  const t = deacc(text);
  if (PRODUCT_SIGNALS.some((s) => t.includes(deacc(s)))) return true;
  if (matchKind !== 'exact' && findCategory(text).category) return true;
  return false;
}

export const runtime = 'nodejs';
export const maxDuration = 60;

// Hyperadar κανόνας: ο κώδικας μετράει — το AI σχεδιάζει & μιλάει.
// Ποσοστά στο αποτέλεσμα: ΜΕΤΡΗΜΕΝΑ (δικά μας δεδομένα), ΠΗΓΗ (με link),
// ή ΥΠΟΘΕΣΗ (ρητά χωρίς νούμερο). Ποτέ εφευρημένα.

function narrate(out: any): string {
  const r = out.result;
  if (!r) return out.message ?? 'Αυτό δεν υπάρχει στα δεδομένα μας.';
  if (r.status === 'insufficient_data')
    return r.hint ?? 'Δεν υπάρχουν αρκετά δεδομένα για αυτόν τον συνδυασμό.';
  const tag =
    r.type === 'measured'
      ? `ΜΕΤΡΗΜΕΝΟ, n=${r.n.toLocaleString('el-GR')}`
      : `ΜΟΝΤΕΛΟ, ±${r.error_margin} μονάδες`;
  let s = `${r.label}: ${r.value}% στο κοινό σου [${tag}].`;
  if (r.national != null) {
    const d = Math.round((r.value - r.national) * 10) / 10;
    s += ` Εθνικός μέσος: ${r.national}% (${d >= 0 ? '+' : ''}${d} μονάδες).`;
  }
  if (r.warning === 'small_sample') s += ' Προσοχή: μικρό δείγμα (n<200).';
  return s;
}

function advise(out: any): { text: string; action: object } | null {
  const r = out.result;
  if (!r || r.status !== 'ok') return null;
  if (r.national != null && Math.abs(r.value - r.national) >= 5) {
    return {
      text: 'Το κοινό σου αποκλίνει αισθητά από τον εθνικό μέσο — τρέξε το ίδιο σε όλο τον πληθυσμό για σύγκριση.',
      action: { var: r.var, years: r.years }
    };
  }
  const [y0, y1] = r.years ?? [2000, 2025];
  if (y0 > 2000) {
    return {
      text: `Δες πώς κινήθηκε διαχρονικά: τρέξε το ίδιο για 2000–${y1}.`,
      action: { var: r.var, years: [2000, y1] }
    };
  }
  return null;
}

// Κόβει κάθε πρόταση του reply που περιέχει ποσοστό που ΔΕΝ υπάρχει στα επιτρεπτά
function sanitizeReply(reply: string, allowed: number[]): string {
  const sentences = reply.split(/(?<=[.!;])\s+/);
  const kept = sentences.filter((s) => {
    const ms = s.match(/\d+(?:[.,]\d+)?\s*%/g);
    if (!ms) return true;
    return ms.every((tok) => {
      const v = Number(tok.replace('%', '').replace(',', '.').trim());
      return allowed.some((a) => Math.abs(a - v) < 0.05);
    });
  });
  return kept.join(' ').trim();
}

type Aud = { age?: number[]; sex?: number[]; edu?: number[]; urban?: number[]; years?: [number, number] };

// --- Πλήρης ροή «ιδέας» (προϊόν/περιεχόμενο/καμπάνια): GWI-style ---
// 1) υποψήφιες κατηγορίες → 2) ο εγκέφαλος διαλέγει κατηγορία & σχεδιάζει
// ερωτηματολόγιο πάνω στο θέμα → 3) ο κώδικας μετράει ό,τι αντιστοιχεί σε
// μεταβλητές, το web βρίσκει δημοσιευμένα στοιχεία με πηγή, τα υπόλοιπα
// μένουν ρητά υποθέσεις.
async function conceptPipeline(question: string, price: number | undefined, aud: Aud, debug: boolean) {
  const auto = findCategory(question);
  const cands = [auto.category, ...(auto.alternatives ?? [])].filter(Boolean).slice(0, 5) as string[];
  const candInfo = cands.map((s) => {
    const st: any = stats(s);
    return {
      slug: s,
      label: prettyCat(s),
      n_products: st?.status === 'ok' ? st.n_products : null,
      price_median: st?.status === 'ok' ? st.price_median : null,
      sample_brands: st?.status === 'ok' ? (st.top_brands ?? []).slice(0, 3).map((b: any) => b.brand) : []
    };
  });

  // Βασικά ΜΕΤΡΗΜΕΝΑ facts για να πατήσει η απάντηση
  const coreVars = ['bills', 'economy', 'dem_sat_gr'];
  const facts: any[] = [];
  const years: [number, number] = aud.years ?? [2015, 2025]; // ίδιο παράθυρο παντού
  for (const v of coreVars) {
    const r: any = ask({ var: v, ...aud, years });
    if (r.status === 'ok')
      facts.push({ what: r.label, var: v, value_pct: r.value, n: r.n, type: r.type, national: r.national });
  }

  const b = await brain({ user_text: question, price: price ?? null, candidates: candInfo, facts });

  // Κατηγορία: το AI περιγράφει την αγορά με λέξεις, ο ΚΩΔΙΚΑΣ κάνει το ταίριασμα
  const picked = b
    ? (b.category_query ? (findCategory(b.category_query).category ?? null) : null)
    : (auto.category ?? null);

  const c: any = concept({ description: question, price, ...aud }, picked);

  if (b) {
    // ΜΟΝΟ ποσοστά εδώ — ποτέ τιμές σε ευρώ (αλλιώς «36.6€» νομιμοποιεί «36.6%»)
    const allowed: number[] = [];
    for (const f of facts) { allowed.push(f.value_pct); if (f.national != null) allowed.push(f.national); }
    let reply = sanitizeReply(b.reply, allowed);
    if (!reply && facts.length) reply = `Με βάση τα μετρημένα δεδομένα: ${facts.map((f) => `${f.what} ${f.value_pct}%`).join(' · ')}.`;
    c.ai = { intent: b.intent, reply: reply || b.reply.replace(/\d+(?:[.,]\d+)?\s*%/g, ''), followups: b.followups };

    if (b.questionnaire.length >= 3) {
      const qn: any[] = [];
      const webQs: { i: number; text: string }[] = [];
      // Ποιες πάνε για ζωντανό ψάξιμο: όσες σημάδεψε ο εγκέφαλος, και αν είναι
      // κάτω από 2, συμπληρώνουμε από τις υπόλοιπες μη-μετρήσιμες.
      const wantWeb = new Set<number>();
      b.questionnaire.forEach((it, idx) => { if (!it.var && it.web) wantWeb.add(idx); });
      b.questionnaire.forEach((it, idx) => { if (wantWeb.size < 2 && !it.var && !wantWeb.has(idx)) wantWeb.add(idx); });
      b.questionnaire.forEach((item, idx) => {
        if (item.var && item.var in VARS) {
          qn.push({ kind: 'measured', question: item.text, relevance: 'close', ...ask({ var: item.var, ...aud, years }) });
        } else if (wantWeb.has(idx) && webQs.length < 3) {
          webQs.push({ i: qn.length, text: item.text });
          qn.push(null);
        } else {
          qn.push({ kind: 'hypothesis', status: 'ok', question: item.text, hypothesis: item.hypothesis });
        }
      });
      const webRes = await Promise.all(webQs.map((w) => webStat(w.text, question)));
      webQs.forEach((w, k) => {
        const r = webRes[k];
        qn[w.i] =
          r && r.found && r.source_url
            ? { kind: 'web', status: 'ok', question: w.text, stat_text: r.stat_text, pct: r.pct, source_title: r.source_title, source_url: r.source_url, year: r.year }
            : { kind: 'hypothesis', status: 'ok', question: w.text, hypothesis: null, note: 'Δεν βρέθηκε δημοσιευμένη έρευνα — θέλει πραγματική μέτρηση' };
      });
      c.questionnaire = qn.filter(Boolean);
    }
  }

  // Χωρίς εγκέφαλο (ή χωρίς ερωτηματολόγιο): το βασικό μετρημένο σετ
  if (!c.questionnaire) {
    c.questionnaire = (c.audience ?? []).map((x: any) => ({ kind: 'measured', ...x }));
  }

  // Βεβαιότητα v2: μετράει ΤΙ είδους απαντήσεις έχει το ερωτηματολόγιο
  let conf = 35 + (picked ? 20 : 0) + (price != null ? 5 : 0);
  for (const x of c.questionnaire) {
    if (x.kind === 'measured' && x.status === 'ok') conf += x.type === 'measured' ? 8 : 4;
    else if (x.kind === 'web') conf += 6;
  }
  c.confidence = Math.min(95, conf);
  c.confidence_label = c.confidence >= 75 ? 'Ισχυρή' : c.confidence >= 55 ? 'Καλή' : 'Κατευθυντική';

  if (debug) c.ai_debug = [...brainErrors, ...webErrors];
  return c;
}

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  const question = String(body.question ?? '').slice(0, 500);
  const aud: Aud = { age: body.age, sex: body.sex, edu: body.edu, urban: body.urban, years: body.years };

  // Ρητή μεταβλητή (κουμπιά εναλλακτικών) → ερώτηση στάσης
  if (body.var) {
    const out: any = { kind: 'ask', match: 'exact', var: String(body.var), relevance: 100, candidates: [] };
    out.result = ask({ var: out.var, ...aud });
    return NextResponse.json({ ...out, narrative: narrate(out), advice: advise(out),
      disclaimer: 'Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών' });
  }

  const m = matchQuestion(question);

  // ΑΥΤΟΜΑΤΗ απόφαση: μοιάζει με ιδέα/προϊόν; → πλήρης ροή
  if (looksLikeProduct(question, m.match)) {
    const price = body.price != null ? Number(body.price) : extractPrice(question);
    const c = await conceptPipeline(question, price, aud, Boolean(body.debug));
    if (c.category || c.ai || m.match === 'none') {
      return NextResponse.json({ kind: 'concept', ...c });
    }
  }

  const out: any = { kind: 'ask', ...m };
  if (m.match === 'none' || !m.var) {
    out.result = null;
    out.message = 'Αυτό δεν υπάρχει στα δεδομένα μας. Κοντινές μεταβλητές που ΥΠΑΡΧΟΥΝ προτείνονται.';
  } else {
    out.result = ask({ var: m.var, ...aud });
  }
  const b = await brain({
    user_text: question,
    detected: { matched_var: m.var, match: m.match },
    candidates: [],
    facts: out.result && out.result.status === 'ok'
      ? [{ what: out.result.label, var: out.result.var, value_pct: out.result.value, n: out.result.n, type: out.result.type, national: out.result.national }]
      : []
  });
  if (b) {
    const al: number[] = out.result && out.result.status === 'ok'
      ? [out.result.value, out.result.national].filter((x: any) => x != null)
      : [];
    const rep = sanitizeReply(b.reply, al);
    out.ai = { intent: b.intent, reply: rep || narrate(out), followups: b.followups };
  }
  return NextResponse.json({ ...out, narrative: narrate(out), advice: advise(out),
    disclaimer: 'Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών' });
}

export async function GET(req: NextRequest) {
  // Υγειονομικός έλεγχος/δοκιμή: /api/hyperadar/ask?var=eu_image&age=2,3&years=2020-2025
  const sp = req.nextUrl.searchParams;
  const nums = (k: string) => sp.get(k)?.split(',').map(Number).filter((n) => !Number.isNaN(n));
  const yr = sp.get('years')?.split('-').map(Number);
  const v = sp.get('var');
  const q = sp.get('q');
  if (q) {
    const aud: Aud = { age: nums('age'), sex: nums('sex'), urban: nums('urban') };
    const m = matchQuestion(q);
    if (looksLikeProduct(q, m.match)) {
      const c = await conceptPipeline(q, extractPrice(q), aud, Boolean(sp.get('debug')));
      if (c.category || c.ai || m.match === 'none') {
        return NextResponse.json({ kind: 'concept', ...c });
      }
    }
    const out: any = { kind: 'ask', ...m };
    out.result = m.var ? ask({ var: m.var, ...aud }) : null;
    const b = await brain({ user_text: q, detected: { matched_var: m.var }, candidates: [], facts: [] });
    if (b) out.ai = { intent: b.intent, reply: b.reply, followups: b.followups };
    if (sp.get('debug')) out.ai_debug = [...brainErrors, ...webErrors];
    return NextResponse.json(out);
  }
  if (!v) return NextResponse.json({ ok: true, service: 'hyperadar' });
  const result = ask({
    var: v,
    age: nums('age'),
    sex: nums('sex'),
    edu: nums('edu'),
    urban: nums('urban'),
    years: yr && yr.length === 2 ? [yr[0], yr[1]] : undefined
  });
  return NextResponse.json({ result });
}
