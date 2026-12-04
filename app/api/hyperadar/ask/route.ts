import { NextRequest, NextResponse } from 'next/server';
import { ask, matchQuestion } from '@/lib/hyperadar/engine';
import { concept, findCategory } from '@/lib/hyperadar/concept';

// --- Αυτόματη αναγνώριση πρόθεσης: προϊόν ή ερώτηση στάσης; ---
const PRODUCT_SIGNALS = ['προιον', 'προϊόν', 'λανσαρ', 'βγαλω', 'δημιουργ', 'φτιαξ', 'πουλ', 'κυκλοφορ', 'συσκευασ', 'μαρκα', 'μάρκα', 'brand', 'ml', 'γρ ', 'gr ', 'lt', 'λιτρ'];
function deacc(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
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
export const maxDuration = 30;

// Hyperadar κανόνας: ο κώδικας μετράει — το κείμενο εδώ απλώς περιγράφει
// τα έτοιμα νούμερα. Κανένα ποσοστό δεν γεννιέται από LLM.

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

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  const question = String(body.question ?? '').slice(0, 500);
  const aud = { age: body.age, sex: body.sex, edu: body.edu, urban: body.urban, years: body.years };

  // Ρητή μεταβλητή (κουμπιά εναλλακτικών) → ερώτηση στάσης
  if (body.var) {
    const out: any = { kind: 'ask', match: 'exact', var: String(body.var), relevance: 100, candidates: [] };
    out.result = ask({ var: out.var, ...aud });
    return NextResponse.json({ ...out, narrative: narrate(out), advice: advise(out),
      disclaimer: 'Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών' });
  }

  const m = matchQuestion(question);

  // ΑΥΤΟΜΑΤΗ απόφαση: μοιάζει με προϊόν; → πλήρης γείωση σε αγορά + κοινό
  if (looksLikeProduct(question, m.match)) {
    const price = body.price != null ? Number(body.price) : extractPrice(question);
    const c = concept({ description: question, price, ...aud });
    if (c.category || m.match === 'none') {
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
    const m = matchQuestion(q);
    if (looksLikeProduct(q, m.match)) {
      const c = concept({ description: q, price: extractPrice(q), age: nums('age'), sex: nums('sex'), urban: nums('urban') });
      if (c.category || m.match === 'none') return NextResponse.json({ kind: 'concept', ...c });
    }
    const out: any = { kind: 'ask', ...m };
    out.result = m.var ? ask({ var: m.var, age: nums('age'), sex: nums('sex'), urban: nums('urban') }) : null;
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
