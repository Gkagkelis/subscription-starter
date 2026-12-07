'use client';

import { useEffect, useState } from 'react';
import { ROLE, PURPOSE, SOURCE, lbl } from '@/lib/hyperadar/labels';
import { SUITE, IMPORT_CASE, type Expect } from '@/lib/hyperadar/qcsuite';
import { codeBlocks, checkBlock } from '@/lib/hyperadar/importer';

// Σετ δοκιμών: ίδια ροή με τον πελάτη (έναρξη → κομμάτια → ολοκλήρωση με έλεγχο ποιότητας)
async function sapi(body: any) { const r = await fetch('/api/hyperadar/survey', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return r.json(); }
async function runCase(c: (typeof SUITE)[number]) {
  const st = await sapi({ action: 'deep_start', brief: c.brief, questions: c.questions, sample: c.sample });
  if (!st.ok) throw new Error(st.message || st.error || 'deep_start');
  const chunks: any[][] = []; for (let i = 0; i < c.questions.length; i += 5) chunks.push(c.questions.slice(i, i + 5));
  const by: Record<string, any> = {};
  await Promise.all(chunks.map(async (ch) => { for (let a = 0; a < 2; a++) { const d = await sapi({ action: 'deep_chunk', job: st.job, questions: ch }).catch(() => ({})); if (d.ok) { d.results.forEach((r: any) => { by[r.id] = r; }); break; } } }));
  const results = c.questions.map((q) => by[q.id] ?? { ...q, kind: 'hypothesis' });
  const fin = await sapi({ action: 'deep_finalize', job: st.job, results, suite: true });
  const res = fin.ok && Array.isArray(fin.results) ? fin.results : results;
  return { res, qc: fin.qc_internal ?? null };
}
function importExpects(): Expect[] {
  const cb = codeBlocks(IMPORT_CASE.text);
  if (!cb) return [{ name: 'Εισαγωγή: βρέθηκαν οι ερωτήσεις', ok: false, detail: 'καμία αρίθμηση' }];
  const qs = cb.blocks.map((b) => checkBlock(b, [], []).questions[0]);
  const out: Expect[] = [{ name: 'Εισαγωγή: 3 ερωτήσεις, με τη σειρά', ok: qs.length === 3, detail: `${qs.length}` }];
  IMPORT_CASE.expect.forEach((want, k) => { const got: string[] = qs[k]?.options ?? []; out.push({ name: `Εισαγωγή Q${k + 1}: επιλογές χωρίς οδηγίες/στοιχεία δείγματος`, ok: got.length === want.length && want.every((o, j) => o === got[j]), detail: got.join(' | ').slice(0, 200) }); });
  return out;
}

// Hyperadar — σελίδα διαχειριστή (μόνο για admin emails): στήσιμο πινάκων πιστώσεων + προϊόντων Stripe
const NEON = '#D9F21C';
const INK = '#1F1E1B';
const MUT = '#6B675F';
const LINE = '#E8E3D9';

export default function HyperadarAdmin() {
  const [diag, setDiag] = useState<any>(null);
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [act, setAct] = useState({ email: '', plan: 'pro', months: '3' });
  const [testerEmail, setTesterEmail] = useState('');
  const [leads, setLeads] = useState<any[] | null>(null);
  const [lib, setLib] = useState<any>(null);
  const [qc, setQc] = useState<any>(null);
  const [suiteRun, setSuiteRun] = useState<{ busy: boolean; step: string; cases: { name: string; expects: Expect[]; score?: any; evidence?: any; checks?: any[] }[] } | null>(null);
  const loadQc = async () => { try { const r = await fetch('/api/hyperadar/admin?action=qc', { cache: 'no-store' }); const d = await r.json(); if (d.ok) setQc(d); } catch { /* */ } };
  const runSuite = async () => {
    const cases: { name: string; expects: Expect[]; score?: any; evidence?: any; checks?: any[] }[] = [{ name: 'Εισαγωγή ερωτηματολογίου (κώδικας)', expects: importExpects() }];
    setSuiteRun({ busy: true, step: 'εισαγωγή', cases: [...cases] });
    for (const c of SUITE) {
      setSuiteRun({ busy: true, step: c.name, cases: [...cases] });
      try { const { res, qc: q } = await runCase(c); cases.push({ name: c.name, expects: c.check(res, q), score: q?.score, evidence: q?.evidence, checks: q?.checks }); }
      catch (e: any) { cases.push({ name: c.name, expects: [{ name: 'Η έρευνα έτρεξε', ok: false, detail: String(e?.message ?? e) }] }); }
    }
    const all = cases.flatMap((c) => c.expects);
    const summary = { at: new Date().toISOString(), passed: all.filter((x) => x.ok).length, total: all.length, cases };
    setSuiteRun({ busy: false, step: '', cases });
    await fetch('/api/hyperadar/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'qc_suite_save', summary }) }).catch(() => {});
    loadQc();
  };
  const loadLib = async (extra = '') => {
    try { const r = await fetch(`/api/hyperadar/admin?action=${extra ? 'library_set' + extra : 'library'}`, { cache: 'no-store' }); const d = await r.json(); if (d.ok) setLib(d); } catch { /* */ }
  };
  const loadLeads = async () => {
    try { const r = await fetch('/api/hyperadar/admin?action=leads', { cache: 'no-store' }); const d = await r.json(); if (d.ok) setLeads(d.rows); } catch { /* */ }
  };
  const csv = () => {
    if (!leads) return;
    const cols = ['created_at', 'name', 'email', 'company', 'role', 'region', 'purpose', 'source', 'consent_marketing', 'plan', 'credits', 'runs'];
    const val = (r: any, c: string) => c === 'role' ? lbl(ROLE, r.role) : c === 'purpose' ? lbl(PURPOSE, r.purpose) : c === 'source' ? lbl(SOURCE, r.source) : c === 'consent_marketing' ? (r.consent_marketing ? 'Ναι' : 'Όχι') : (r[c] ?? '');
    const body = [cols.join(';'), ...leads.map((r) => cols.map((c) => `"${String(val(r, c)).replace(/"/g, '""')}"`).join(';'))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + body], { type: 'text/csv;charset=utf-8' }));
    a.download = `hyperadar-εγγραφές-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  const call = async (action: string, extra = '') => {
    setBusy(action);
    try {
      const r = await fetch(`/api/hyperadar/admin?action=${action}${extra}`, { cache: 'no-store' });
      const d = await r.json();
      if (action === 'diag') setDiag(d);
      setLog((l) => [`${action}: ${JSON.stringify(d)}`, ...l]);
      if (action !== 'diag') await call('diag');
    } catch (e: any) {
      setLog((l) => [`${action}: σφάλμα ${String(e?.message ?? e)}`, ...l]);
    }
    setBusy('');
  };

  useEffect(() => { call('diag'); loadLeads(); loadLib(); loadQc(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const notAdmin = diag && diag.error === 'not_found';

  return (
    <main className="min-h-screen px-6 py-10" style={{ background: '#FAF7F2', color: INK }}>
      <div className="mx-auto max-w-5xl">
        <h1 className="text-2xl font-semibold" style={{ fontFamily: 'Literata, Georgia, serif' }}>Hyperadar — Διαχείριση</h1>
        <p className="mt-1 text-sm" style={{ color: MUT }}>Μία φορά, από τον διαχειριστή. Τρέχει με τα κλειδιά που έχει ήδη ο server — δεν χρειάζεται να επικολλήσεις τίποτα.</p>

        {notAdmin && (
          <div className="mt-6 rounded-2xl px-5 py-4 text-sm" style={{ background: '#141413', color: '#fff' }}>
            Πρέπει να είσαι συνδεδεμένος με λογαριασμό διαχειριστή. <a href="/simulator/signin?next=/simulator/admin" className="font-bold underline" style={{ color: NEON }}>Σύνδεση →</a>
          </div>
        )}

        {diag && !notAdmin && (
          <div className="mt-6 rounded-2xl border bg-white p-5 text-sm" style={{ borderColor: LINE }}>
            <p><b>Βάση εφαρμογής:</b> {diag.supabase_ref ?? '—'} · <b>Postgres:</b> {diag.postgres_ref ?? '—'} · {diag.same_database ? '✅ ίδια βάση' : '⚠️ διαφορετική βάση — δεν θα τρέξει migration'}</p>
            <p className="mt-1"><b>Πίνακες πιστώσεων:</b> {diag.tables_exist === true ? '✅ υπάρχουν' : diag.tables_exist === false ? '❌ δεν υπάρχουν' : '—'}</p>
            <p className="mt-1"><b>Stripe:</b> {diag.stripe_mode === 'live' ? 'ζωντανό (live)' : 'δοκιμαστικό (test)'}</p>
            <p className="mt-1"><b>Polar:</b> {diag.polar === 'production' ? '🟢 ζωντανό (πραγματικές πληρωμές)' : diag.polar === 'sandbox' ? 'δοκιμαστικό (sandbox)' : '❌ δεν έχει μπει το POLAR_ACCESS_TOKEN'}{diag.polar !== 'not_configured' && ' · αυτόματη ενεργοποίηση ✅'}</p>
            <p className="mt-1"><b>OpenAI:</b> {diag.openai === 'own' ? '🟢 δικό του κλειδί Hyperadar (HYPERADAR_OPENAI_KEY)' : diag.openai === 'shared' ? 'κοινό κλειδί με το Noraya (OPENAI_API_KEY)' : '❌ δεν υπάρχει κλειδί'}</p>
          </div>
        )}

        {!notAdmin && (
          <div className="mt-5 flex flex-wrap gap-3">
            <button onClick={() => call('migrate')} disabled={!!busy || !diag?.same_database}
              className="rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50" style={{ background: '#141413', color: NEON }}>
              {busy === 'migrate' ? 'Στήνω πίνακες…' : '1. Στήσε τους πίνακες πιστώσεων'}
            </button>
            <button onClick={() => call('stripe')} disabled={!!busy}
              className="rounded-xl border px-5 py-3 text-sm font-bold disabled:opacity-50" style={{ borderColor: '#141413', background: '#fff', color: INK }}>
              {busy === 'stripe' ? 'Φτιάχνω προϊόντα…' : '2. Φτιάξε τα προϊόντα Stripe (Starter 99€ · Pro 290€)'}
            </button>
            <button onClick={() => call('polar')} disabled={!!busy || diag?.polar === 'not_configured'}
              className="rounded-xl border px-5 py-3 text-sm font-bold disabled:opacity-50" style={{ borderColor: '#141413', background: '#fff', color: INK }}>
              {busy === 'polar' ? 'Φτιάχνω πακέτα…' : '3. Φτιάξε τα πακέτα στο Polar (1/3/6/12 μήνες)'}
            </button>
            <button onClick={() => call('diag')} disabled={!!busy} className="text-sm underline" style={{ color: MUT }}>↻ Έλεγχος</button>
          </div>
        )}

        {!notAdmin && leads && (() => {
          const today = new Date().toISOString().slice(0, 10);
          const week = Date.now() - 7 * 864e5;
          const d = (x: string) => new Date(x).toLocaleString('el-GR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
          return (
            <div className="mt-8 rounded-2xl border bg-white p-5 text-sm" style={{ borderColor: LINE }}>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-semibold" style={{ fontFamily: 'Literata, Georgia, serif' }}>Εγγραφές</h2>
                <span className="rounded-full px-2.5 py-0.5 text-xs font-bold" style={{ background: NEON }}>{leads.length} σύνολο</span>
                <span className="text-xs" style={{ color: MUT }}>σήμερα {leads.filter((l) => String(l.created_at).slice(0, 10) === today).length} · 7 μέρες {leads.filter((l) => new Date(l.created_at).getTime() > week).length} · θέλουν ενημερώσεις {leads.filter((l) => l.consent_marketing).length}</span>
                <span className="ml-auto flex gap-3">
                  <button onClick={loadLeads} className="text-xs underline" style={{ color: MUT }}>↻ Ανανέωση</button>
                  <button onClick={csv} className="rounded-lg px-3 py-1.5 text-xs font-bold" style={{ background: '#141413', color: NEON }}>Λήψη Excel (CSV)</button>
                </span>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-xs">
                  <thead style={{ color: MUT }}>
                    <tr>{['Ημερομηνία', 'Όνομα', 'Email', 'Εταιρεία', 'Ιδιότητα', 'Περιοχή', 'Γιατί', 'Πώς μας βρήκε', 'Ενημ.', 'Πακέτο', 'Έρευνες'].map((h) => <th key={h} className="border-b py-2 pr-3 font-semibold" style={{ borderColor: LINE }}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {leads.map((l) => (
                      <tr key={l.email} className="border-b" style={{ borderColor: LINE }}>
                        <td className="py-2 pr-3 whitespace-nowrap">{d(l.created_at)}</td>
                        <td className="py-2 pr-3">{l.name || '—'}</td>
                        <td className="py-2 pr-3"><a className="underline" href={`mailto:${l.email}`}>{l.email}</a></td>
                        <td className="py-2 pr-3">{l.company || '—'}</td>
                        <td className="py-2 pr-3">{lbl(ROLE, l.role)}</td>
                        <td className="py-2 pr-3">{l.region || '—'}</td>
                        <td className="py-2 pr-3">{lbl(PURPOSE, l.purpose)}</td>
                        <td className="py-2 pr-3">{lbl(SOURCE, l.source)}</td>
                        <td className="py-2 pr-3">{l.consent_marketing ? '✓' : '—'}</td>
                        <td className="py-2 pr-3">{l.plan}</td>
                        <td className="py-2 pr-3">{l.runs}</td>
                      </tr>
                    ))}
                    {!leads.length && <tr><td colSpan={11} className="py-6 text-center" style={{ color: MUT }}>Καμία εγγραφή ακόμη.</td></tr>}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-[11px]" style={{ color: MUT }}>Για κάθε νέα εγγραφή σού έρχεται και email. Χρησιμοποίησε για ενημερώσεις/προσφορές μόνο όσους έχουν ✓ στη στήλη «Ενημ.».</p>
            </div>
          );
        })()}

        {!notAdmin && diag && (
          <div className="mt-8 rounded-2xl border bg-white p-5 text-sm" style={{ borderColor: LINE }}>
            <h2 className="text-lg font-semibold" style={{ fontFamily: 'Literata, Georgia, serif' }}>Ενεργοποίηση πελάτη (χειροκίνητα)</h2>
            <p className="mt-1 text-xs" style={{ color: MUT }}>Για πληρωμή με έμβασμα ή Custom. Ο πελάτης πρέπει να έχει κάνει εγγραφή με αυτό το email. Αν έχει ήδη ενεργό πακέτο, οι μήνες προστίθενται στο τέλος.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input value={act.email} onChange={(e) => setAct({ ...act, email: e.target.value })} placeholder="email πελάτη"
                className="min-w-[220px] flex-1 rounded-lg border px-3 py-2" style={{ borderColor: LINE }} />
              <select value={act.plan} onChange={(e) => setAct({ ...act, plan: e.target.value })} className="rounded-lg border px-3 py-2" style={{ borderColor: LINE }}>
                <option value="starter">Starter</option><option value="pro">Pro</option><option value="custom">Custom</option>
              </select>
              <select value={act.months} onChange={(e) => setAct({ ...act, months: e.target.value })} className="rounded-lg border px-3 py-2" style={{ borderColor: LINE }}>
                {['1', '3', '6', '12'].map((m) => <option key={m} value={m}>{m} {m === '1' ? 'μήνας' : 'μήνες'}</option>)}
              </select>
              <button disabled={!!busy || !act.email.includes('@')}
                onClick={() => call('activate', `&email=${encodeURIComponent(act.email)}&plan=${act.plan}&months=${act.months}`)}
                className="rounded-xl px-4 py-2 font-bold disabled:opacity-50" style={{ background: '#141413', color: NEON }}>
                {busy === 'activate' ? '…' : 'Ενεργοποίηση'}
              </button>
            </div>
          </div>
        )}

        {!notAdmin && diag && (
          <div className="mt-6 rounded-2xl border bg-white p-5 text-sm" style={{ borderColor: LINE }}>
            <h2 className="text-lg font-semibold" style={{ fontFamily: 'Literata, Georgia, serif' }}>Λογαριασμός δοκιμών (συνεργάτες)</h2>
            <p className="mt-1 text-xs" style={{ color: MUT }}>Απεριόριστες έρευνες και διακόπτης «Starter ⇄ Pro» πάνω δεξιά στο Studio — βλέπει ακριβώς ό,τι ο πελάτης κάθε πακέτου. Αν δεν έχει λογαριασμό, φτιάχνεται τώρα· μπαίνει από το hyperadar.eu → Σύνδεση με τον 6ψήφιο κωδικό που έρχεται στο email του.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input value={testerEmail} onChange={(e) => setTesterEmail(e.target.value)} placeholder="email συνεργάτη"
                className="min-w-[220px] flex-1 rounded-lg border px-3 py-2" style={{ borderColor: LINE }} />
              <button disabled={!!busy || !testerEmail.includes('@')}
                onClick={() => call('tester', `&email=${encodeURIComponent(testerEmail.trim())}`)}
                className="rounded-xl px-4 py-2 font-bold disabled:opacity-50" style={{ background: '#141413', color: NEON }}>
                {busy === 'tester' ? '…' : 'Δώσε πρόσβαση δοκιμών'}
              </button>
              <button disabled={!!busy || !testerEmail.includes('@')}
                onClick={() => call('tester_off', `&email=${encodeURIComponent(testerEmail.trim())}`)}
                className="rounded-xl border px-4 py-2 font-bold disabled:opacity-50" style={{ borderColor: LINE, color: MUT }}>
                Αφαίρεση
              </button>
            </div>
          </div>
        )}

        {!notAdmin && qc && (() => {
          const week = Date.now() - 7 * 864e5;
          const recent = qc.runs.filter((r: any) => new Date(r.at).getTime() > week);
          const d = (x: string) => new Date(x).toLocaleString('el-GR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
          const sevC: Record<string, string> = { error: '#B3261E', warn: '#9A6700', info: MUT };
          return (
            <div className="mt-8 rounded-2xl border bg-white p-5 text-sm" style={{ borderColor: LINE }}>
              <div className="flex flex-wrap items-baseline gap-3">
                <h2 className="text-lg font-semibold" style={{ fontFamily: 'Literata, Georgia, serif' }}>Έλεγχος ποιότητας</h2>
                <span className="rounded-full px-2.5 py-0.5 text-xs font-bold" style={{ background: NEON }}>{recent.length} έρευνες σε 7 μέρες</span>
                <span className="text-xs" style={{ color: MUT }}>με αδιόρθωτο σφάλμα {recent.filter((r: any) => r.score?.errors > 0).length} · υπερβολές μοντέλου {recent.reduce((a: number, r: any) => a + (r.score?.model_gaps ?? 0), 0)} (διορθώθηκαν ήπια) · ανθρώπινες ασυνέπειες {recent.reduce((a: number, r: any) => a + (r.score?.human_gaps ?? 0), 0)} (έμειναν)</span>
                <button onClick={loadQc} className="ml-auto text-xs underline" style={{ color: MUT }}>↻ Ανανέωση</button>
              </div>
              <p className="mt-1 text-xs" style={{ color: MUT }}>Τρέχει αυτόματα σε ΚΑΘΕ έρευνα: μαθηματικά (αθροίσματα, διάμεσοι, ομάδες ↔ σύνολο, «Κανένα», όριο επιλογών), εισαγωγή ερωτηματολογίου, συνέπεια ανάμεσα σε ερωτήσεις, τεκμηρίωση. Ο πελάτης βλέπει μόνο τα διορθωμένα αποτελέσματα.</p>

              <div className="mt-4 rounded-xl p-4" style={{ background: '#FAF7F2' }}>
                <div className="flex flex-wrap items-center gap-3">
                  <b>Σετ δοκιμών</b>
                  <span className="text-xs" style={{ color: MUT }}>{SUITE.length} σταθερές έρευνες + εισαγωγή · τρέξε το μετά από κάθε αλλαγή (≈2–3 λεπτά, λίγα λεπτά του ευρώ)</span>
                  <button disabled={suiteRun?.busy} onClick={runSuite} className="ml-auto rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-60" style={{ background: '#141413', color: NEON }}>{suiteRun?.busy ? `Τρέχει: ${suiteRun.step.slice(0, 40)}…` : 'Τρέξε το σετ δοκιμών'}</button>
                </div>
                {suiteRun && suiteRun.cases.map((c) => (
                  <div key={c.name} className="mt-3">
                    <p className="text-xs font-bold">{c.name}{c.evidence ? <span className="font-normal" style={{ color: MUT }}> · τεκμηρίωση: τεκμηριωμένο {c.evidence.direct} · έμμεσο {c.evidence.indirect} · κατευθυντικό {c.evidence.none}</span> : null}</p>
                    <ul className="mt-1 space-y-0.5 text-xs">{c.expects.map((x, i) => <li key={i} style={{ color: x.ok ? '#2E7D32' : '#B3261E' }}>{x.ok ? '✓' : '✗'} {x.name} <span style={{ color: MUT }}>— {x.detail}</span></li>)}</ul>
                    {c.checks && c.checks.length > 0 && <details className="mt-1"><summary className="cursor-pointer text-[11px]" style={{ color: MUT }}>Έλεγχοι συνέπειας ({c.checks.length})</summary><ul className="mt-1 space-y-0.5 text-[11px]">{c.checks.map((k: any, i: number) => <li key={i}><b>{k.verdict === 'model' ? 'υπερβολή μοντέλου' : k.verdict === 'human' ? 'ανθρώπινη' : 'εντάξει'}</b> {k.a}↔{k.b}: {k.note}{k.fix ? ` → ${k.fix.id} ${k.fix.from}%→${k.fix.to}%` : ''}</li>)}</ul></details>}
                  </div>
                ))}
                {qc.suite?.length > 0 && <p className="mt-3 text-[11px]" style={{ color: MUT }}>Ιστορικό: {qc.suite.slice(0, 8).map((x: any) => `${d(x.at)} ${x.passed}/${x.total}`).join(' · ')}</p>}
              </div>

              <ul className="mt-4 space-y-2">
                {qc.runs.slice(0, 40).map((r: any) => (
                  <li key={r.id} className="rounded-xl border p-3 text-xs" style={{ borderColor: r.score?.errors ? '#E9B8B3' : LINE }}>
                    <details>
                      <summary className="cursor-pointer">
                        <span style={{ color: MUT }}>{d(r.at)} · {r.user ?? '—'} · {r.kind === 'deep' ? 'έτοιμο ερωτηματολόγιο' : 'σχεδιασμός'} · {r.questions} ερωτ. · n={r.n ?? '—'}</span>
                        {' '}<b>{String(r.brief ?? '').slice(0, 90)}</b>
                        {' '}<span style={{ color: r.score?.errors ? '#B3261E' : '#2E7D32' }}>{r.score?.errors ? `✗ ${r.score.errors} σφάλμα` : '✓'}</span>
                        <span style={{ color: MUT }}> · διορθώθηκαν {r.score?.fixed ?? 0} · προσοχή {r.score?.warns ?? 0} · τεκμ/έμμ/κατ {r.evidence?.direct ?? 0}/{r.evidence?.indirect ?? 0}/{r.evidence?.none ?? 0}{r.evidence?.measured ? ` · μετρημένα ${r.evidence.measured}` : ''}</span>
                      </summary>
                      <ul className="mt-2 space-y-0.5">
                        {(r.items ?? []).map((x: any, i: number) => <li key={i} style={{ color: sevC[x.sev] }}>{x.fixed ? '🔧' : x.sev === 'error' ? '✗' : x.sev === 'warn' ? '!' : '·'} {x.q ? <b>{x.q} </b> : null}{x.msg}</li>)}
                        {!(r.items ?? []).length && <li style={{ color: '#2E7D32' }}>Κανένα εύρημα.</li>}
                      </ul>
                      {(r.checks ?? []).length > 0 && <ul className="mt-2 space-y-0.5" style={{ color: MUT }}>{r.checks.map((k: any, i: number) => <li key={i}><b>{k.verdict === 'model' ? 'υπερβολή μοντέλου' : k.verdict === 'human' ? 'ανθρώπινη ασυνέπεια' : 'συνεπές'}</b> {k.a}↔{k.b}: {k.note}{k.fix ? ` → ${k.fix.id}: ${k.fix.from}% → ${k.fix.to}%` : ''}</li>)}</ul>}
                    </details>
                  </li>
                ))}
                {!qc.runs.length && <li className="text-xs" style={{ color: MUT }}>Δεν υπάρχουν ακόμα αναφορές — εμφανίζονται μετά την επόμενη έρευνα.</li>}
              </ul>
            </div>
          );
        })()}

        {!notAdmin && lib && (
          <div className="mt-6 rounded-2xl border bg-white p-5 text-sm" style={{ borderColor: LINE }}>
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="text-lg font-semibold" style={{ fontFamily: 'Literata, Georgia, serif' }}>Βιβλιοθήκη ευρημάτων</h2>
              <span className="rounded-full px-2.5 py-0.5 text-xs font-bold" style={{ background: NEON }}>{lib.counts.seed} νούμερα · {lib.counts.studies} έρευνες</span>
              <span className="text-xs" style={{ color: MUT }}>σε ισχύ (όχι ληγμένα) {lib.counts.seed_fresh} · από το ίντερνετ: εγκεκριμένα {lib.counts.web_ok} · περιμένουν έλεγχο {lib.counts.web_review} · απορριφθέντα {lib.counts.rejected}</span>
            </div>
            <p className="mt-1 text-xs" style={{ color: MUT }}>Δημοσιευμένα νούμερα ελληνικών ερευνών. Το εργαλείο τα χρησιμοποιεί ως πλαίσιο και «κουμπώνει» σε αυτά μόνο όταν η ερώτηση και το κοινό είναι ακριβώς ίδια. Ο πελάτης δεν βλέπει ποτέ πηγή. Εδώ βλέπεις μόνο ό,τι χρειάζεται απόφαση.</p>
            <details className="mt-3"><summary className="cursor-pointer text-xs font-bold">Έρευνες στη βιβλιοθήκη ({lib.studies.length})</summary>
              <ul className="mt-2 space-y-1 text-xs" style={{ color: MUT }}>
                {lib.studies.map((x: any) => <li key={x.study}>{x.date} · {x.src} · {x.base || 'όλοι οι ενήλικες'}{x.sample === 'online' ? ' · online δείγμα' : ''} · {x.n} ερωτήσεις ({x.fresh} σε ισχύ)</li>)}
              </ul>
            </details>
            <h3 className="mt-4 text-sm font-semibold">Περιμένουν έλεγχο ({lib.review.length})</h3>
            {lib.review.length === 0 && <p className="text-xs" style={{ color: MUT }}>Τίποτα — ό,τι βρέθηκε πέρασε τους αυτόματους ελέγχους ή δεν υπάρχει ακόμα.</p>}
            <ul className="mt-2 space-y-2">
              {lib.review.map((f: any) => (
                <li key={f.id} className="rounded-xl border p-3 text-xs" style={{ borderColor: LINE }}>
                  <div>{f.q}</div>
                  <div className="mt-1" style={{ color: MUT }}>{f.date} · {f.src || '—'} {f.url ? <a href={f.url} target="_blank" rel="noreferrer" className="underline">πηγή</a> : null}</div>
                  <div className="mt-2 flex gap-2">
                    <button onClick={() => loadLib(`&id=${encodeURIComponent(f.id)}&status=ok`)} className="rounded-lg px-3 py-1 font-bold" style={{ background: '#141413', color: NEON }}>Έγκρινε</button>
                    <button onClick={() => loadLib(`&id=${encodeURIComponent(f.id)}&status=rejected`)} className="rounded-lg border px-3 py-1 font-bold" style={{ borderColor: LINE, color: MUT }}>Απόρριψε</button>
                  </div>
                </li>
              ))}
            </ul>
            {lib.conflicts.length > 0 && (<>
              <h3 className="mt-4 text-sm font-semibold">Διαφωνίες (διαφορά πάνω από 10 μονάδες)</h3>
              <ul className="mt-2 space-y-2">
                {lib.conflicts.map((c: any, i: number) => (
                  <li key={i} className="rounded-xl border p-3 text-xs" style={{ borderColor: LINE }}>
                    {[c.a, c.b].map((f: any) => (
                      <div key={f.id} className="flex items-start justify-between gap-2 py-1">
                        <span>{f.q} <span style={{ color: MUT }}>({f.date} · {f.src || '—'})</span></span>
                        <button onClick={() => loadLib(`&id=${encodeURIComponent(f.id)}&status=rejected`)} className="shrink-0 rounded-lg border px-2 py-0.5" style={{ borderColor: LINE, color: MUT }}>Απόρριψε</button>
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
            </>)}
            <h3 className="mt-4 text-sm font-semibold">Τελευταία κουμπώματα ({lib.snaps.reduce((a: number, s: any) => a + (s.logs?.length ?? 0), 0)})</h3>
            {lib.snaps.length === 0 && <p className="text-xs" style={{ color: MUT }}>Κανένα ακόμα.</p>}
            <ul className="mt-2 space-y-1 text-xs">
              {lib.snaps.flatMap((s: any) => (s.logs ?? []).map((l: any, i: number) => (
                <li key={s.at + i}><span style={{ color: MUT }}>{String(s.at).slice(0, 16).replace('T', ' ')}</span> · «{l.question}» ← {l.src} ({l.date}): {l.changes.map((c: any) => `${c.option} ${c.from}→${c.to}`).join(', ')}</li>
              )))}
            </ul>
          </div>
        )}

        {log.length > 0 && (
          <pre className="mt-6 max-h-80 overflow-auto rounded-2xl border bg-white p-4 text-[11px]" style={{ borderColor: LINE, color: MUT }}>{log.join('\n\n')}</pre>
        )}
      </div>
    </main>
  );
}
