'use client';

import { useState } from 'react';

// Hyperadar /simulator — πιστό στη μακέτα: σκούρο φόντο, neon accent,
// σήμανση ΜΕΤΡΗΜΕΝΟ/ΜΟΝΤΕΛΟ σε κάθε νούμερο, σύμβουλος με «Να το τρέξω;».

const NEON = '#D9F21C';

const AGE = [
  { v: 1, label: '<25' },
  { v: 2, label: '25–39' },
  { v: 3, label: '40–54' },
  { v: 4, label: '55+' }
];
const SEX = [
  { v: 1, label: 'Άνδρες' },
  { v: 0, label: 'Γυναίκες' }
];
const URBAN = [
  { v: 3, label: 'Μεγάλη πόλη' },
  { v: 2, label: 'Μικρή πόλη' },
  { v: 1, label: 'Αγροτική' }
];

function Chip({
  active,
  onClick,
  children
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className="rounded-full border px-4 py-1.5 text-sm transition"
      style={
        active
          ? { background: '#12263C', borderColor: '#3E8EF7', color: '#B9D6FD' }
          : { background: '#161B22', borderColor: '#2A3442', color: '#9BA7B4' }
      }
    >
      {children}
    </button>
  );
}

export default function Simulator() {
  const [question, setQuestion] = useState('');
  const [age, setAge] = useState<number[]>([]);
  const [sex, setSex] = useState<number[]>([]);
  const [urban, setUrban] = useState<number[]>([]);
  const [years, setYears] = useState<[number, number]>([2015, 2025]);
  const [loading, setLoading] = useState(false);
  const [res, setRes] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const toggle = (arr: number[], set: (a: number[]) => void, v: number) =>
    set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  async function run(extra?: any) {
    if (!extra && question.trim().length < 5) {
      setError('Γράψε πρώτα την ερώτησή σου.');
      return;
    }
    setError(null);
    setLoading(true);
    setRes(null);
    try {
      const body: any = extra ?? { question };
      if (!extra) {
        if (age.length) body.age = age;
        if (sex.length) body.sex = sex;
        if (urban.length) body.urban = urban;
        body.years = years;
      }
      const r = await fetch('/api/hyperadar/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail ?? j.error ?? 'Σφάλμα');
      setRes(j);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setLoading(false);
    }
  }

  const result = res?.result;

  return (
    <div className="min-h-screen" style={{ background: '#0E1116', color: '#F5F2EA' }}>
      <div
        className="flex flex-wrap items-center gap-4 border-b px-8 py-4"
        style={{ borderColor: '#222B36' }}
      >
        <span className="text-lg font-bold">hyperadar</span>
        <span className="ml-auto rounded-full border px-3 py-1 text-xs" style={{ borderColor: '#2A3442', color: '#9BA7B4' }}>
          Beta — εσωτερική δοκιμή
        </span>
      </div>

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
        <div>
          <h1 className="text-2xl font-bold">Τι θέλεις να μάθεις;</h1>
          <p className="mt-1 text-sm" style={{ color: '#9BA7B4' }}>
            Γράψε το ελεύθερα — π.χ. «Πόσοι δυσκολεύονται να πληρώσουν τους λογαριασμούς;»
          </p>
        </div>

        <div className="rounded-2xl border p-5" style={{ background: '#161B22', borderColor: '#2A3442' }}>
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            rows={2}
            className="w-full resize-none bg-transparent text-base outline-none"
            placeholder="Η ερώτησή σου…"
            style={{ color: '#F5F2EA' }}
          />
          <div className="mt-3 flex items-center gap-3">
            <button
              onClick={() => run()}
              disabled={loading}
              className="rounded-lg px-5 py-2.5 text-sm font-bold"
              style={{ background: NEON, color: '#141413', opacity: loading ? 0.6 : 1 }}
            >
              {loading ? 'Μετράω…' : 'Ρώτα'}
            </button>
            {error && <span className="text-sm" style={{ color: '#F09595' }}>{error}</span>}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-xs font-semibold tracking-wider" style={{ color: '#9BA7B4' }}>ΤΟ ΚΟΙΝΟ ΣΟΥ</p>
          <div className="flex flex-wrap gap-2">
            {SEX.map((o) => (
              <Chip key={o.v} active={sex.includes(o.v)} onClick={() => toggle(sex, setSex, o.v)}>{o.label}</Chip>
            ))}
            {AGE.map((o) => (
              <Chip key={o.v} active={age.includes(o.v)} onClick={() => toggle(age, setAge, o.v)}>{o.label}</Chip>
            ))}
            {URBAN.map((o) => (
              <Chip key={o.v} active={urban.includes(o.v)} onClick={() => toggle(urban, setUrban, o.v)}>{o.label}</Chip>
            ))}
            <Chip active={years[0] === 2000} onClick={() => setYears(years[0] === 2000 ? [2015, 2025] : [2000, 2025])}>
              {years[0] === 2000 ? 'Όλα τα χρόνια (2000–2025)' : 'Πρόσφατα (2015–2025)'}
            </Chip>
          </div>
        </div>

        {res && (
          <div className="flex flex-col gap-4">
            {res.match === 'none' && (
              <div className="rounded-2xl border p-5" style={{ background: '#161B22', borderColor: '#2A3442' }}>
                <p className="font-semibold">Αυτό δεν υπάρχει στα δεδομένα μας.</p>
                <p className="mt-1 text-sm" style={{ color: '#9BA7B4' }}>Δοκίμασε κάτι από αυτά που ΥΠΑΡΧΟΥΝ:</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {res.candidates?.map((c: any) => (
                    <button key={c.var} onClick={() => run({ var: c.var, age, sex, urban, years })}
                      className="rounded-full border px-4 py-1.5 text-sm"
                      style={{ borderColor: '#3A4654', color: '#F5F2EA' }}>
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {result && result.status === 'ok' && (
              <div className="rounded-2xl border p-6" style={{ background: '#161B22', borderColor: '#2A3442' }}>
                <div className="flex flex-wrap items-center gap-3">
                  <p className="flex-1 font-semibold">{result.label}</p>
                  {result.type === 'measured' ? (
                    <span className="rounded-full px-3 py-1 text-xs font-semibold" style={{ background: '#0F2E24', color: '#2DD4A7' }}>
                      ΜΕΤΡΗΜΕΝΟ · n={result.n?.toLocaleString('el-GR')}
                    </span>
                  ) : (
                    <span className="rounded-full px-3 py-1 text-xs font-semibold" style={{ background: '#332A10', color: '#F0B429' }}>
                      ΜΟΝΤΕΛΟ · ±{result.error_margin} μονάδες
                    </span>
                  )}
                  {res.match === 'close' && (
                    <span className="rounded-full px-3 py-1 text-xs" style={{ background: '#332A10', color: '#F0B429' }}>
                      Κοντινή αντιστοίχιση {res.relevance}%
                    </span>
                  )}
                </div>
                <div className="mt-4 flex items-center gap-4">
                  <div className="h-5 flex-1 rounded" style={{ background: '#0E1116' }}>
                    <div className="h-5 rounded" style={{ width: `${Math.min(100, result.value)}%`, background: result.type === 'measured' ? '#3E8EF7' : '#F0B429' }} />
                  </div>
                  <span className="text-2xl font-bold">{result.value}%</span>
                </div>
                <p className="mt-3 text-sm" style={{ color: '#9BA7B4' }}>{res.narrative}</p>
                {result.type === 'modeled' && result.range && (
                  <p className="mt-1 text-xs" style={{ color: '#717D8A' }}>Εύρος: {result.range[0]}%–{result.range[1]}%</p>
                )}
              </div>
            )}

            {result && result.status === 'insufficient_data' && (
              <div className="rounded-2xl border p-5" style={{ background: '#161B22', borderColor: '#2A3442' }}>
                <p className="font-semibold">Λίγα δεδομένα για αυτόν τον συνδυασμό.</p>
                <p className="mt-1 text-sm" style={{ color: '#9BA7B4' }}>Δοκίμασε ευρύτερο κοινό ή περισσότερα χρόνια — δεν μαντεύουμε.</p>
              </div>
            )}

            {res.advice && (
              <div className="rounded-2xl border p-5" style={{ background: '#10213A', borderColor: '#3E8EF7' }}>
                <p className="text-xs font-bold tracking-wider" style={{ color: '#8FBDFB' }}>Ο ΣΥΜΒΟΥΛΟΣ ΠΡΟΤΕΙΝΕΙ</p>
                <p className="mt-2 text-sm" style={{ color: '#E8ECF1' }}>{res.advice.text}</p>
                <button onClick={() => run(res.advice.action)}
                  className="mt-3 rounded-lg px-4 py-2 text-sm font-bold"
                  style={{ background: NEON, color: '#141413' }}>
                  Να το τρέξω;
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="border-t px-8 py-3 text-xs" style={{ borderColor: '#222B36', color: '#717D8A' }}>
        Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών
      </div>
    </div>
  );
}
