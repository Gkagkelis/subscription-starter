import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import path from 'path';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Hyperadar κανόνας: ο κώδικας (python) μετράει — το κείμενο εδώ απλώς
// περιγράφει τα έτοιμα νούμερα. Κανένα ποσοστό δεν γεννιέται στο LLM/TS.

function runPython(payload: object): Promise<any> {
  const script = path.join(process.cwd(), 'python', 'ask.py');
  return new Promise((resolve, reject) => {
    execFile(
      'python3',
      [script, JSON.stringify(payload)],
      { timeout: 55000, maxBuffer: 10 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return reject(err);
        try {
          resolve(JSON.parse(stdout));
        } catch (e) {
          reject(new Error('Bad engine output: ' + String(stdout).slice(0, 200)));
        }
      }
    );
  });
}

function narrate(out: any): string {
  const r = out.result;
  if (!r || r.status !== 'ok') return out.message ?? 'Δεν υπάρχουν αρκετά δεδομένα για αυτόν τον συνδυασμό.';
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
  // Ντετερμινιστική πρόταση επόμενου βήματος πάνω σε ήδη μετρημένα μεγέθη.
  if (r.national != null && Math.abs(r.value - r.national) >= 5) {
    return {
      text: 'Το κοινό σου αποκλίνει αισθητά από τον εθνικό μέσο — δες το ίδιο σε όλο τον πληθυσμό για σύγκριση.',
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
  const payload = {
    question: String(body.question ?? '').slice(0, 500),
    var: body.var,
    age: body.age,
    sex: body.sex,
    edu: body.edu,
    urban: body.urban,
    years: body.years
  };
  Object.keys(payload).forEach((k) => (payload as any)[k] === undefined && delete (payload as any)[k]);

  try {
    const out = await runPython(payload);
    return NextResponse.json({
      ...out,
      narrative: narrate(out),
      advice: advise(out),
      disclaimer: 'Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών'
    });
  } catch (e: any) {
    return NextResponse.json({ error: 'engine_failed', detail: String(e?.message ?? e) }, { status: 500 });
  }
}
