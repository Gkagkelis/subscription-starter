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
  const [cres, setCres] = useState<any>(null);
  const [qi, setQi] = useState(0);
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
      setCres(null); setRes(null);
      if (j.kind === 'concept') { setCres(j); setQi(0); } else setRes(j);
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
          <h1 className="text-2xl font-bold">Ρώτησε το κοινό σου.</h1>
          <p className="mt-1 text-sm" style={{ color: '#9BA7B4' }}>
            Προϊόν, τιμή, στάση, ιδέα — γράψ' το όπως το σκέφτεσαι. Π.χ. «Νέα μπύρα lager στα 2,50€» ή «Πόσοι δυσκολεύονται με τους λογαριασμούς;»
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

        {cres && (
          <div className="flex flex-col gap-4">
            {cres.ai && (
              <div className="rounded-2xl border p-5" style={{ background: '#10213A', borderColor: '#3E8EF7' }}>
                <p className="text-xs font-bold tracking-wider" style={{ color: '#8FBDFB' }}>Ο ΣΥΜΒΟΥΛΟΣ</p>
                <p className="mt-2 text-sm leading-relaxed" style={{ color: '#E8ECF1' }}>{cres.ai.reply}</p>
                {cres.ai.followups?.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {cres.ai.followups.map((f: string, i: number) => (
                      <button key={i} onClick={() => setQuestion(question + ' — ' + f + ' ')}
                        className="rounded-full border px-4 py-1.5 text-left text-sm"
                        style={{ borderColor: NEON, color: NEON }}>
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {cres.market && cres.market.status === 'ok' && (
              <div className="rounded-2xl border p-6" style={{ background: '#161B22', borderColor: '#2A3442' }}>
                <p className="text-xs font-bold tracking-wider" style={{ color: '#9BA7B4' }}>{cres.ai && cres.ai.intent === 'content' ? 'ΣΧΕΤΙΚΗ ΑΓΟΡΑ' : 'Η ΑΓΟΡΑ'} · {cres.category_label || cres.category}</p>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div><p className="text-xl font-bold">{cres.market.n_products}</p><p className="text-xs" style={{ color: '#717D8A' }}>προϊόντα</p></div>
                  <div><p className="text-xl font-bold">{cres.market.price_median}€</p><p className="text-xs" style={{ color: '#717D8A' }}>διάμεση τιμή</p></div>
                  <div><p className="text-xl font-bold">{cres.market.price_p25}–{cres.market.price_p75}€</p><p className="text-xs" style={{ color: '#717D8A' }}>τυπικό εύρος</p></div>
                  <div><p className="text-xl font-bold">{cres.market.n_brands}</p><p className="text-xs" style={{ color: '#717D8A' }}>μάρκες</p></div>
                </div>
                {cres.price_position && cres.price_position.status === 'ok' && (
                  <p className="mt-3 text-sm" style={{ color: '#E8ECF1' }}>
                    Η τιμή σου <b>{cres.price_position.price}€</b> → <b>{cres.price_position.percentile}ο εκατοστημόριο</b> της κατηγορίας.
                  </p>
                )}
              </div>
            )}
            {!cres.category && (
              <div className="rounded-2xl border p-5" style={{ background: '#161B22', borderColor: '#2A3442' }}>
                <p className="font-semibold">{cres.ai ? 'Δεν υπάρχει άμεσα σχετική αγορά προϊόντων στα δεδομένα.' : 'Δεν αναγνώρισα κατηγορία αγοράς.'}</p>
                <p className="mt-1 text-sm" style={{ color: '#9BA7B4' }}>{cres.ai ? 'Το ερωτηματολόγιο και ο σύμβουλος παρακάτω ισχύουν κανονικά.' : 'Γράψε πιο συγκεκριμένα το προϊόν (π.χ. «μπύρα», «άρωμα», «σοκολάτα»).'}</p>
              </div>
            )}
            {(() => {
              const list = (cres.questionnaire ?? cres.audience) as any[];
              if (!list || list.length === 0) return null;
              return (
              <div className="rounded-2xl border p-6" style={{ background: '#161B22', borderColor: '#2A3442' }}>
                <div className="flex flex-wrap items-center gap-3">
                  <p className="flex-1 text-xs font-bold tracking-wider" style={{ color: '#9BA7B4' }}>ΕΡΩΤΗΜΑΤΟΛΟΓΙΟ · πάνω στο θέμα σου</p>
                  {cres.confidence != null && (
                    <span className="rounded-full px-3 py-1 text-xs font-bold"
                      style={cres.confidence >= 75 ? { background: '#0F2E24', color: '#2DD4A7' } : { background: '#332A10', color: '#F0B429' }}>
                      Βεβαιότητα: {cres.confidence_label} · {cres.confidence}%
                    </span>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {list.map((b: any, i: number) => (
                    <button key={i} onClick={() => setQi(i)}
                      className="rounded-full border px-4 py-1.5 text-sm font-semibold"
                      style={i === qi ? { borderColor: NEON, color: NEON, background: '#1A2208' } : { borderColor: '#2A3442', color: '#9BA7B4' }}>
                      Q{i + 1}
                    </button>
                  ))}
                </div>
                {(() => {
                  const b = list[qi];
                  if (!b) return null;
                  const kind = b.kind ?? 'measured';
                  return (
                    <div className="mt-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <p className="flex-1 text-sm font-semibold">{b.question ?? b.label}</p>
                        {kind === 'measured' && b.relevance === 'close' && (
                          <span className="rounded-full px-2.5 py-0.5 text-xs" style={{ background: '#1C2531', color: '#9BA7B4' }}>Κοντινή αντιστοίχιση</span>
                        )}
                        {kind === 'measured' && b.status === 'ok' && (
                          <span className="rounded-full px-3 py-1 text-xs font-semibold"
                            style={b.type === 'measured' ? { background: '#0F2E24', color: '#2DD4A7' } : { background: '#332A10', color: '#F0B429' }}>
                            {b.type === 'measured' ? `ΜΕΤΡΗΜΕΝΟ · n=${b.n?.toLocaleString('el-GR')}` : `ΜΟΝΤΕΛΟ · ±${b.error_margin}`}
                          </span>
                        )}
                        {kind === 'web' && (
                          <span className="rounded-full px-3 py-1 text-xs font-semibold" style={{ background: '#10213A', color: '#8FBDFB' }}>
                            ΠΗΓΗ{b.year ? ` · ${b.year}` : ''}
                          </span>
                        )}
                        {kind === 'hypothesis' && (
                          <span className="rounded-full px-3 py-1 text-xs font-semibold" style={{ background: '#332A10', color: '#F0B429' }}>
                            ΥΠΟΘΕΣΗ · προς έλεγχο
                          </span>
                        )}
                      </div>
                      {kind === 'measured' && b.status === 'ok' && b.distribution && (
                        <div className="mt-4 flex flex-col gap-2">
                          <p className="text-xs" style={{ color: '#717D8A' }}>Κατανομή απαντήσεων στο κοινό σου</p>
                          {b.distribution.map((d: any) => (
                            <div key={d.value} className="flex items-center gap-3">
                              <span className="w-44 text-xs" style={{ color: '#C9CFD8' }}>{d.label}</span>
                              <div className="h-3.5 flex-1 rounded" style={{ background: '#0E1116' }}>
                                <div className="h-3.5 rounded" style={{ width: `${Math.min(100, d.pct)}%`, background: '#3E8EF7' }} />
                              </div>
                              <span className="w-12 text-right text-sm font-bold">{d.pct}%</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {kind === 'measured' && b.status === 'ok' && !b.distribution && (
                        <div className="mt-3 flex items-center gap-4">
                          <div className="h-4 flex-1 rounded" style={{ background: '#0E1116' }}>
                            <div className="h-4 rounded" style={{ width: `${Math.min(100, b.value)}%`, background: '#F0B429' }} />
                          </div>
                          <span className="text-lg font-bold">{b.value}%</span>
                        </div>
                      )}
                      {kind === 'measured' && b.status !== 'ok' && (
                        <p className="mt-3 text-sm" style={{ color: '#9BA7B4' }}>Λίγα δεδομένα για αυτή την ερώτηση σε τόσο στενό κοινό.</p>
                      )}
                      {kind === 'web' && (
                        <div className="mt-3">
                          {b.pct != null && (
                            <div className="flex items-center gap-4">
                              <div className="h-4 flex-1 rounded" style={{ background: '#0E1116' }}>
                                <div className="h-4 rounded" style={{ width: `${Math.min(100, b.pct)}%`, background: '#3E8EF7' }} />
                              </div>
                              <span className="text-lg font-bold">{b.pct}%</span>
                            </div>
                          )}
                          <p className="mt-2 text-sm" style={{ color: '#E8ECF1' }}>{b.stat_text}</p>
                          <a href={b.source_url} target="_blank" rel="noopener noreferrer"
                            className="mt-1 inline-block text-xs underline" style={{ color: '#8FBDFB' }}>
                            Πηγή: {b.source_title} ↗
                          </a>
                        </div>
                      )}
                      {kind === 'hypothesis' && (
                        <div className="mt-3">
                          {b.hypothesis && <p className="text-sm" style={{ color: '#E8ECF1' }}>{b.hypothesis}</p>}
                          <p className="mt-1 text-xs" style={{ color: '#9BA7B4' }}>
                            {b.note ?? 'Δεν υπάρχει μέτρηση ή δημοσιευμένη πηγή γι’ αυτό — είναι υπόθεση εργασίας για πραγματική έρευνα.'}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
              );
            })()}
            {cres.advice && (
              <div className="rounded-2xl border p-5" style={{ background: '#10213A', borderColor: '#3E8EF7' }}>
                <p className="text-xs font-bold tracking-wider" style={{ color: '#8FBDFB' }}>Ο ΣΥΜΒΟΥΛΟΣ ΠΡΟΤΕΙΝΕΙ</p>
                <p className="mt-2 text-sm" style={{ color: '#E8ECF1' }}>{cres.advice.text}</p>
                {cres.advice.action && (
                  <button onClick={() => run(cres.advice.action)}
                    className="mt-3 rounded-lg px-4 py-2 text-sm font-bold" style={{ background: NEON, color: '#141413' }}>
                    Να το τρέξω;
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {res && (
          <div className="flex flex-col gap-4">
            {res.ai && (
              <div className="rounded-2xl border p-5" style={{ background: '#10213A', borderColor: '#3E8EF7' }}>
                <p className="text-xs font-bold tracking-wider" style={{ color: '#8FBDFB' }}>Ο ΣΥΜΒΟΥΛΟΣ</p>
                <p className="mt-2 text-sm leading-relaxed" style={{ color: '#E8ECF1' }}>{res.ai.reply}</p>
                {res.ai.followups?.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {res.ai.followups.map((f: string, i: number) => (
                      <button key={i} onClick={() => setQuestion(question + ' — ' + f + ' ')}
                        className="rounded-full border px-4 py-1.5 text-left text-sm"
                        style={{ borderColor: NEON, color: NEON }}>
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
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
