import { NextRequest, NextResponse } from 'next/server';
import {
  designSurvey, runSurvey, adviseSurvey, personaStart, suggestAudience, personaChat, personaCandidates, personaCustom, personaPhoto, personaSurvey,
  brainErrors, webErrors, marginOfError, normRegion
} from '@/lib/hyperadar/survey';
import type { SurveyQ } from '@/lib/hyperadar/survey';
import { getCaller, spendCredit, publicCaller, trialProActive, PLANS, TESTER_VIEW_COOKIE } from '@/lib/hyperadar/credits';
import { reconcileUser } from '@/lib/hyperadar/polar';
import { buildMicrodata } from '@/lib/hyperadar/microdata';
import { groundSegments, type OptProf } from '@/lib/hyperadar/segground';
import { ROLE, PURPOSE, SOURCE, lbl } from '@/lib/hyperadar/labels';
import { withMeter, meterRows } from '@/lib/hyperadar/meter';
import { outlineQuestionnaire, parseBlocks, completeQuestionnaire, reviewQuestionnaire, deepStart, deepChunk, deepFinalize, DEEP_MAX_Q, DEEP_CREDITS, SIMPLE_MAX_Q, maxDeepQ } from '@/lib/hyperadar/deep';
import type { Rule } from '@/lib/hyperadar/importer';
import { normalizeYesNo } from '@/lib/hyperadar/scale';
import { saveQC } from '@/lib/hyperadar/qc';
import { cleanAudience, webExclude, cleanQ } from '@/lib/hyperadar/requestClean';
// HYPERADAR 2027 (Φάση 2) — ΟΛΑ πίσω από flags κλειστά από προεπιλογή (βλ. lib/hyperadar/engine2027.ts)
import { flags, serviceDb, entitlementsOf } from '@/lib/hyperadar/engine2027';
import { authorizeRun, authorizeAB, mainPlan, release as releaseHold } from '@/lib/hyperadar/ledger';
import { startStudy, completeStudy, failStudy } from '@/lib/hyperadar/studio';
import { authorizePersona, type PersonaAction } from '@/lib/hyperadar/personas';
import { capture as captureHold } from '@/lib/hyperadar/ledger';
import { persistCosts } from '@/lib/hyperadar/costlog';
import { countQuestions, searchBudget, limitsOf, RESEARCH_TYPES, type PlanDef, type ResearchType } from '@/lib/hyperadar/plans2027';
// η Persona ανήκει στο κοινό «Ποιοι απαντούν»
const briefAud = (body: any) => { const b = String(body?.brief ?? '').slice(0, 800); const a = String(body?.sample?.audience ?? '').trim().slice(0, 120); return a ? `${b}\nΚΟΙΝΟ-ΣΤΟΧΟΣ: ΜΟΝΟ ${a} — η Persona ΑΝΗΚΕΙ σε αυτή την ομάδα.` : b; };

// ---- Βαθιά έρευνα: αποθήκευση «job» (κοινά anchors) στο hyperadar_usage ----
const SB = () => ({ url: process.env.NEXT_PUBLIC_SUPABASE_URL || '', key: process.env.SUPABASE_SERVICE_ROLE_KEY || '' });
async function saveJob(userId: string, job: any): Promise<string | null> {
  const { url, key } = SB(); if (!url || !key) return null;
  const a = 'abcdefghijkmnpqrstuvwxyz23456789'; let id = 'j'; for (let i = 0; i < 15; i++) id += a[Math.floor(Math.random() * a.length)];
  const r = await fetch(`${url}/rest/v1/hyperadar_usage`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: userId, var: id, result_type: 'deep_job', question: JSON.stringify(job), model: 'deep' }) });
  return r.ok ? id : null;
}
async function loadJob(id: string, userId: string): Promise<any | null> {
  const { url, key } = SB(); if (!url || !key) return null;
  const clean = String(id ?? '').replace(/[^a-z0-9]/g, '').slice(0, 20);
  const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=question,user_id,created_at&result_type=eq.deep_job&var=eq.${clean}&limit=1`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
  const rows = r.ok ? await r.json() : [];
  const row = rows?.[0];
  if (!row || row.user_id !== userId) return null;
  if (Date.now() - new Date(row.created_at).getTime() > 3 * 3600 * 1000) return null;
  try { return JSON.parse(row.question); } catch { return null; }
}
const deepAllowed = (c: any) => ['pro', 'custom', 'admin'].includes(c.plan);
const DEEP_PAYWALL = 'Ερωτηματολόγια πάνω από 10 ερωτήσεις (έως 50 — Βαθιά έρευνα) περιλαμβάνονται στο Pro. Στο πακέτο σου τρέχουν έως 10: σβήσε όσες δεν χρειάζεσαι ή αναβάθμισε.';
const cleanRules = (x: any): Rule[] => (Array.isArray(x) ? x : []).slice(0, 20).map((r: any) => ({ from: Number(r?.from) || 0, to: Number(r?.to) || 0, type: r?.type, options: Array.isArray(r?.options) ? r.options.slice(0, 12).map((o: any) => String(o).slice(0, 40)) : undefined, raw: String(r?.raw ?? '').slice(0, 160) })).filter((r: Rule) => r.from > 0 && r.to >= r.from && ['single', 'multi', 'likert', 'binary', 'open', 'numeric', 'grid'].includes(r.type));

// Email στον διαχειριστή για κάθε νέα εγγραφή
async function notifyNewLead(r: any) {
  const key = process.env.RESEND_API_KEY;
  const to = (process.env.NORAYA_ADMIN_EMAILS || '').split(',').map((e) => e.trim()).filter(Boolean);
  if (!key || !to.length) return;
  const esc = (v: any) => String(v ?? '').replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' } as any)[c]);
  const line = (k: string, v: string) => `<tr><td style="color:#6B675F;padding:4px 12px 4px 0">${k}</td><td style="padding:4px 0"><b>${esc(v) || '—'}</b></td></tr>`;
  await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: process.env.HYPERADAR_FROM || 'Hyperadar <noreply@hyperadar.eu>', to,
      subject: `Νέα εγγραφή στο Hyperadar: ${r.name || r.email}${r.company ? ' · ' + r.company : ''}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#1F1E1B">
        <p style="font-size:14px;color:#6B675F">hyperadar · νέα εγγραφή</p>
        <table style="font-size:14px">${line('Όνομα', r.name)}${line('Email', r.email)}${line('Εταιρεία', r.company)}${line('Ιδιότητα', lbl(ROLE, r.role))}${line('Περιοχή', r.region)}${line('Γιατί', lbl(PURPOSE, r.purpose))}${line('Πώς μας βρήκε', lbl(SOURCE, r.source))}${line('Ενημερώσεις', r.consent_marketing ? 'Ναι' : 'Όχι')}</table>
        <p style="margin-top:18px"><a href="https://hyperadar.eu/simulator/admin" style="color:#1F1E1B">Όλες οι εγγραφές →</a></p></div>`
    })
  });
}

const TRIAL_COOKIE = 'hr_trial';
const SIGNUP_MSG = 'Κάνε εγγραφή σε 1 λεπτό και παίρνεις 4 δωρεάν έρευνες, έως 100 ερωτώμενοι η καθεμία — την πρώτη με όλα τα Pro. Χωρίς κάρτα, χωρίς χρέωση.';
const LOGIN = (msg: string) => NextResponse.json({ error: 'login', message: msg, login: '/simulator/signin?mode=up&next=/simulator' }, { status: 401 });
const PAYWALL = (msg: string) => NextResponse.json({ error: 'paywall', message: msg, upgrade: '/simulator/pricing' }, { status: 402 });

// ───── HYPERADAR 2027: χρέωση μέσω λογιστηρίου (HYPERADAR_LEDGER=1) ─────
// Δέσμευση ΠΡΙΝ την έρευνα → οριστική χρέωση ΜΟΝΟ μετά την επιτυχή ολοκλήρωση (μαζί με την αποθήκευση στο Studio)
// → αποτυχία = αποδέσμευση. Admin/λογαριασμοί δοκιμών μένουν όπως σήμερα. Με κλειστό flag: τίποτα από αυτά δεν τρέχει.
type Led = { ok: true; hold: string; study: string; plan: PlanDef; type: ResearchType | null } | { ok: false; msg: string };
const use2027 = (caller: any, anonymous: boolean) => flags.ledger() && !anonymous && Boolean(caller.user_id) && caller.plan !== 'admin' && !caller.tester;
async function authorize2027(caller: any, body: any, qs: any[], n: number, variants = 0): Promise<Led> {
  const db = serviceDb();
  const ents = await entitlementsOf(caller.user_id);
  const key = typeof body?.idempotency_key === 'string' && body.idempotency_key.length >= 8 ? `run:${caller.user_id}:${body.idempotency_key.slice(0, 80)}` : `run:${caller.user_id}:${crypto.randomUUID()}`;
  let a: { ok: true; hold_id: string; plan: PlanDef; check: { type: ResearchType | null } } | { ok: false; msg: string };
  if (variants >= 2) {
    // A/B: κάθε εκδοχή = χωριστή εκτέλεση (SPEC §21) — η δέσμευση A/B ΑΝΤΙΚΑΘΙΣΤΑ τη δέσμευση της απλής έρευνας
    const plan = mainPlan(ents);
    const type = plan?.types.find((t) => { const l = limitsOf(plan, t); return countQuestions(qs) <= l.max_q && n <= l.max_n; }) ?? null;
    if (!plan || !type) a = { ok: false, msg: 'Το πακέτο σου δεν καλύπτει αυτή τη σύγκριση εκδοχών.' };
    else { const ab = await authorizeAB(db, { account: caller.user_id, plan, variants, type, key: 'ab:' + key }); a = ab.ok ? { ok: true, hold_id: ab.hold_id, plan, check: { type } } : { ok: false, msg: ab.message ?? 'Δεν φτάνει το υπόλοιπο για τη σύγκριση.' }; }
  } else {
    const r = await authorizeRun(db, { account: caller.user_id, ents, questions: countQuestions(qs), n, key });
    a = r.ok ? { ok: true, hold_id: r.hold_id, plan: r.plan, check: { type: r.check.type } } : { ok: false, msg: r.check.message ?? 'Το πακέτο σου δεν καλύπτει αυτή την έρευνα.' };
  }
  if (!a.ok) return { ok: false, msg: a.msg };
  try {
    const study = await startStudy(db, { account: caller.user_id, user: caller.user_id, plan: a.plan, research_type: a.check.type, hold_id: a.hold_id, title: body?.title ?? null, brief: String(body?.brief ?? '').slice(0, 4000), goal: body?.goal ? String(body.goal).slice(0, 1000) : null, sample: body?.sample ?? null, questionnaire: qs, project_id: body?.project_id ?? null, folder_id: body?.folder_id ?? null });
    return { ok: true, hold: a.hold_id, study, plan: a.plan, type: a.check.type };
  } catch (e) { await releaseHold(db, a.hold_id, 'study_create_failed').catch(() => {}); throw e; }
}
// Στο Studio αποθηκεύεται ό,τι είδε ο πελάτης — ΧΩΡΙΣ πηγές και εσωτερικό έλεγχο ποιότητας (αυτά πάνε σε στήλη που ο πελάτης δεν βλέπει)
const clientView = (out: any) => { const { published_internal, qc_internal, ...rest } = out ?? {}; return rest; };
async function guard2027<T>(led: Led | null, fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) { if (led?.ok) await failStudy(serviceDb(), led.study, 'engine_error').catch(() => {}); throw e; }
}

// 2027 (flag): Personas χρεώνουν το ΚΟΙΝΟ μηνιαίο υπόλοιπο Advisor/Personas — δέσμευση → επιτυχία = χρέωση · αποτυχία = επιστροφή
async function persona2027(caller: any, anonymous: boolean, body: any, action: PersonaAction, questions?: number): Promise<{ ok: true; hold: string | null } | { ok: false; msg: string } | null> {
  if (!use2027(caller, anonymous)) return null;
  const plan = mainPlan(await entitlementsOf(caller.user_id));
  if (!plan) return { ok: false, msg: 'Δεν υπάρχει ενεργό πακέτο.' };
  const idem = typeof body?.client_id === 'string' && body.client_id.length >= 8 ? body.client_id.slice(0, 80) : crypto.randomUUID();
  const a = await authorizePersona(serviceDb(), { account: caller.user_id, user: caller.user_id, plan, action, key: `persona:${caller.user_id}:${action}:${idem}`, questions });
  return a.ok ? { ok: true, hold: a.hold_id } : { ok: false, msg: a.message };
}
const settlePersona = async (h: { ok: true; hold: string | null } | null, success: boolean) => {
  if (!h?.hold) return;
  await (success ? captureHold(serviceDb(), h.hold) : releaseHold(serviceDb(), h.hold, 'persona_failed')).catch(() => {});
};

export const runtime = 'nodejs';
export const maxDuration = 60;

// Hyperadar Survey API — μία διεύθυνση, τέσσερις πράξεις:
// design  → brief σε 10 στοχευμένες ερωτήσεις
// run     → δείγμα πραγματικών ερωτώμενων + απαντήσεις με δηλωμένη προέλευση
// advise  → ανάλυση σε βάθος + συστάσεις
// persona → συνθετικός ερωτώμενος (start/chat)

async function handle(req: NextRequest, body: any): Promise<NextResponse> {
  const action = String(body.action ?? '');
  const debug = Boolean(body.debug);
  const dbg = (out: any) => (debug ? { ...out, ai_debug: [...brainErrors, ...webErrors] } : out);

  // Ποιος ρωτάει; (πακέτο, πιστώσεις, δικαιώματα) — η μία αλήθεια είναι εδώ, όχι στο UI
  let caller = await getCaller();
  // Στο άνοιγμα του Studio: πληρωμές Polar που δεν ενεργοποιήθηκαν (π.χ. έκλεισε τη σελίδα) → ενεργοποίηση
  if (action === 'me' && caller.user_id && caller.plan !== 'admin') {
    try {
      const known = [...((caller as any).prepaid_orders ?? []), ...(caller.extra_orders ?? [])];
      if ((await reconcileUser(caller.user_id, known)) > 0) caller = await getCaller();
    } catch { /* το Polar δεν απαντά — δεν μπλοκάρουμε */ }
  }
  const me = publicCaller(caller);
  const trialUsed = req.cookies.get(TRIAL_COOKIE)?.value === '1';
  const anonymous = !caller.user_id;

  try {
    if (action === 'me') return NextResponse.json({ ok: true, me, trial_used: trialUsed });

    // Λογαριασμός δοκιμών: διακόπτης «Δες το σαν Starter / Pro»
    if (action === 'view') {
      if (!caller.tester) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
      const v = body.plan === 'starter' ? 'starter' : 'pro';
      const res = NextResponse.json({ ok: true, view: v });
      res.cookies.set(TESTER_VIEW_COOKIE, v, { httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 365, path: '/' });
      return res;
    }

    if (action === 'lead') {
      // Στοιχεία εγγραφής → hyperadar_leads (με ρητή συγκατάθεση για ενημερώσεις)
      const email = String(body.email ?? '').trim().toLowerCase().slice(0, 200);
      if (!email.includes('@')) return NextResponse.json({ error: 'bad_email' }, { status: 400 });
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!url || !key) return NextResponse.json({ ok: true, stored: false });
      const row = {
        email, name: String(body.name ?? '').slice(0, 120), company: String(body.company ?? '').slice(0, 120),
        role: String(body.role ?? '').slice(0, 60), region: String(body.region ?? '').slice(0, 80), purpose: String(body.purpose ?? '').slice(0, 60),
        source: String(body.source ?? '').slice(0, 80), consent_marketing: Boolean(body.consent), user_id: caller.user_id
      };
      // Νέα εγγραφή; (για ειδοποίηση του διαχειριστή μόνο την πρώτη φορά)
      let isNew = false;
      try {
        const ex = await fetch(`${url}/rest/v1/hyperadar_leads?select=email&email=eq.${encodeURIComponent(email)}&limit=1`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
        isNew = ex.ok && (await ex.json()).length === 0;
      } catch { /* */ }
      const rr = await fetch(`${url}/rest/v1/hyperadar_leads?on_conflict=email`, {
        method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(row)
      });
      if (rr.ok && isNew) notifyNewLead(row).catch(() => {});
      return NextResponse.json({ ok: true, stored: rr.ok });
    }

    // ===== Βαθιά έρευνα (Pro) =====
    if (action === 'import') {
      if (anonymous) return LOGIN(SIGNUP_MSG);
      // η ΑΝΑΓΝΩΣΗ είναι για όλους· το όριο (έως 10 / Pro έως 50) ελέγχεται στο τρέξιμο, με καθαρό μήνυμα
      const r: any = await outlineQuestionnaire(String(body.text ?? ''));
      if (r.error === 'too_short') return NextResponse.json({ error: 'too_short', message: 'Το κείμενο είναι πολύ μικρό — κάνε επικόλληση ολόκληρο το ερωτηματολόγιο.' }, { status: 400 });
      if (r.error) return NextResponse.json(dbg({ error: 'no_questions', message: 'Δεν βρήκα ερωτήσεις στο κείμενο — δοκίμασε ξανά ή κάνε επικόλληση μόνο το ερωτηματολόγιο.' }), { status: 422 });
      return NextResponse.json(dbg({ ok: true, ...r, max_q: deepAllowed(caller) || trialProActive(caller, 'run') ? DEEP_MAX_Q : SIMPLE_MAX_Q, simple_max_q: SIMPLE_MAX_Q, credits_needed: DEEP_CREDITS, me }));
    }

    if (action === 'import_parse') {
      if (anonymous) return LOGIN(SIGNUP_MSG);
      const blocks = (Array.isArray(body.blocks) ? body.blocks : []).slice(0, 4)
        .map((b: any) => ({ i: Number(b?.i) || 0, num: Number(b?.num) > 0 ? Number(b.num) : null, section: b?.section ? String(b.section).slice(0, 80) : null, text: String(b?.text ?? '').slice(0, 6000) }))
        .filter((b: any) => b.text);
      if (!blocks.length) return NextResponse.json({ error: 'empty' }, { status: 400 });
      const r = await parseBlocks(blocks, cleanRules(body.rules));
      return NextResponse.json(dbg({ ok: true, questions: r.questions, issues: r.issues }));
    }

    // «Ποιοι απαντούν»: πρόταση από την περιγραφή / το ερωτηματολόγιο
    if (action === 'audience') {
      if (anonymous) return LOGIN(SIGNUP_MSG);
      const qs = (Array.isArray(body.questions) ? body.questions : []).slice(0, 15).map((q: any) => ({ text: String(q?.text ?? '').slice(0, 200) }));
      const a = await suggestAudience(String(body.brief ?? ''), qs);
      return NextResponse.json({ ok: Boolean(a), audience: a });
    }

    // «Βελτίωσε με AI»: ΜΟΝΟ πληρωμένο Pro (όχι δωρεάν, όχι Starter, όχι η δωρεάν δοκιμαστική) — μόνο προτάσεις
    if (action === 'import_review') {
      if (anonymous) return LOGIN(SIGNUP_MSG);
      if (!['pro', 'custom', 'admin'].includes(caller.plan)) return PAYWALL('Η «Βελτίωση με AI» (προτάσεις ειδικού για το ερωτηματολόγιό σου) περιλαμβάνεται στο Pro.');
      const qs = (Array.isArray(body.questions) ? body.questions : []).slice(0, 50).map((q: any) => ({ text: String(q?.text ?? '').slice(0, 400), type: String(q?.type ?? ''), options: Array.isArray(q?.options) ? q.options.slice(0, 20).map(String) : [], rows: Array.isArray(q?.rows) ? q.rows.slice(0, 20).map(String) : undefined }));
      if (qs.length < 2) return NextResponse.json({ error: 'need_questions' }, { status: 400 });
      const sug = await reviewQuestionnaire(String(body.brief ?? ''), qs);
      return NextResponse.json(dbg({ ok: true, suggestions: sug }));
    }

    // «μισό» ερωτηματολόγιο: οι δικές σου ερωτήσεις μένουν ίδιες, προστίθενται ΜΟΝΟ όσες ζήτησες
    if (action === 'import_complete') {
      if (anonymous) return LOGIN(SIGNUP_MSG);
      const existing = (Array.isArray(body.existing) ? body.existing : []).slice(0, 50).map((q: any) => ({ text: String(q?.text ?? '').slice(0, 400), type: String(q?.type ?? ''), options: Array.isArray(q?.options) ? q.options.slice(0, 12).map(String) : [] }));
      const adds = (Array.isArray(body.adds) ? body.adds : []).slice(0, 5).map((x: any) => String(x).slice(0, 200)).filter(Boolean);
      if (!adds.length) return NextResponse.json({ ok: true, questions: [] });
      const qs = await completeQuestionnaire(String(body.brief ?? ''), existing, adds);
      return NextResponse.json(dbg({ ok: true, questions: qs }));
    }

    if (action === 'deep_start') {
      if (anonymous) return LOGIN(SIGNUP_MSG);
      const all = (Array.isArray(body.questions) ? body.questions : []).map(cleanQ).filter(Boolean).filter((q: any) => !q.screener) as SurveyQ[];
      // όχι σιωπηλό κόψιμο: πάνω από το όριο → καθαρό μήνυμα
      const maxQ = maxDeepQ(use2027(caller, anonymous) || caller.plan === 'admin'); // 2027: έως 100 (Strategic) — το αν επιτρέπεται στο πακέτο το κρίνει το authorize2027· admin: δοκιμές
      if (all.length > maxQ) return NextResponse.json({ error: 'too_many', message: `Το ερωτηματολόγιο έχει ${all.length} ερωτήσεις — τρέχουν έως ${maxQ}. Σβήσε όσες δεν χρειάζεσαι.` }, { status: 400 });
      const big = all.length > SIMPLE_MAX_Q;
      if (big && !deepAllowed(caller) && !trialProActive(caller, 'run')) return PAYWALL(DEEP_PAYWALL);
      const qs = all;
      if (qs.length < 3) return NextResponse.json({ error: 'need_questions' }, { status: 400 });
      const sample = cleanAudience({ ...(body.sample ?? { n: 1000 }) }, caller);
      sample.n = Math.min(Number(sample.n) || 1000, caller.features.max_n);
      const cost = big ? DEEP_CREDITS : 1;
      const led2027 = use2027(caller, anonymous) ? await authorize2027(caller, body, qs, sample.n) : null;
      if (led2027 && !led2027.ok) return PAYWALL(led2027.msg);
      if (!led2027 && caller.plan !== 'admin' && !caller.tester && caller.credits < cost) return PAYWALL(big ? `Η Βαθιά έρευνα χρειάζεται ${DEEP_CREDITS} πιστώσεις — σου έχουν μείνει ${caller.credits}.` : (caller.features.extras ? 'Οι έρευνες του μήνα τελείωσαν. Πάρε έξτρα έρευνες χωρίς να αλλάξεις πακέτο — ή αναβάθμισε.' : 'Οι πιστώσεις σου τελείωσαν. Αναβάθμισε το πακέτο σου για να συνεχίσεις.'));
      const left = led2027 ? null : await spendCredit(caller, { brief: String(body.brief ?? ''), n: sample.n }, cost);
      if (!led2027 && left === null) return PAYWALL('Οι πιστώσεις σου δεν φτάνουν για αυτή την έρευνα.');
      const brief = String(body.brief ?? '').slice(0, 800);
      const st = await guard2027(led2027, () => deepStart({ brief, goal: body.goal ? String(body.goal).slice(0, 300) : undefined, questions: qs, sample, qualifier: sample.audience ?? (body.qualifier ? String(body.qualifier).slice(0, 200) : null), web_exclude: webExclude(body, caller), no_library: caller.plan === 'admin' && Boolean(body.no_library), search_budget: led2027?.ok && led2027.type ? searchBudget(led2027.type) : undefined }));
      const job = { brief, goal: body.goal ? String(body.goal).slice(0, 300) : undefined, sample, published: st.published, facts: st.facts, context: qs.map((q) => q.text), groupLabels: st.ageGroups, exclude: webExclude(body, caller), lib_used: st.libUsed, no_library: caller.plan === 'admin' && Boolean(body.no_library), evidence: st.evidence, sample_block: st.sampleBlock, ...(led2027?.ok ? { led_study: led2027.study, led_plan: led2027.plan.id } : {}) };
      const id = await saveJob(caller.user_id!, job);
      if (!id) { if (led2027?.ok) await failStudy(serviceDb(), led2027.study, 'job_store_failed').catch(() => {}); return NextResponse.json({ error: 'store_failed', message: 'Κάτι πήγε στραβά — δοκίμασε ξανά.' }, { status: 500 }); }
      return NextResponse.json(dbg({ ok: true, job: id, sample: st.sampleBlock, age_groups: st.ageGroups, market_ctx: st.marketCard ?? null, ...(caller.plan === 'admin' && body.debug ? { anchors_internal: { published: st.published, facts: st.facts, ladder: st.ladder } } : {}), me: { ...me, credits: caller.plan === 'admin' || caller.tester ? null : left } }));
    }

    if (action === 'deep_chunk') {
      if (anonymous) return LOGIN(SIGNUP_MSG);
      const job = await loadJob(body.job, caller.user_id!);
      if (!job) return NextResponse.json({ error: 'job_expired', message: 'Η έρευνα έληξε — ξεκίνα την ξανά.' }, { status: 410 });
      const qs = (Array.isArray(body.questions) ? body.questions : []).slice(0, 8).map(cleanQ).filter(Boolean) as SurveyQ[];
      if (!qs.length || qs.some((q) => !job.context.includes(q.text))) return NextResponse.json({ error: 'bad_chunk' }, { status: 400 });
      // admin δοκιμές: άλλο μοντέλο εκτίμησης (μόνο λίστα επιτρεπτών)
      const estModel = caller.plan === 'admin' && ['gpt-4.1', 'gpt-4.1-mini'].includes(String(body.est_model)) ? String(body.est_model) : undefined;
      const out = await deepChunk(job, qs, { est_model: estModel });
      // αναλυτικά (ανά ηλικία/φύλο): μόνο όπου το πακέτο τα περιλαμβάνει
      if (!caller.features.analytics && !trialProActive(caller, 'after')) for (const r of out.results as any[]) { r.by_age = null; r.by_sex = null; }
      return NextResponse.json(dbg({ ok: true, results: out.results, ...(caller.plan === 'admin' && out.lib_snaps.length ? { lib_snaps: out.lib_snaps } : {}) }));
    }

    if (action === 'deep_finalize') {
      if (anonymous) return LOGIN(SIGNUP_MSG);
      const job = await loadJob(body.job, caller.user_id!);
      if (!job) return NextResponse.json({ error: 'job_expired', message: 'Η έρευνα έληξε — ξεκίνα την ξανά.' }, { status: 410 });
      const results = Array.isArray(body.results) ? body.results.slice(0, (job.led_study && flags.ledger()) || caller.plan === 'admin' ? maxDeepQ(true) : DEEP_MAX_Q) : [];
      const ic = body.import_check && typeof body.import_check === 'object' ? { expected: Number(body.import_check.expected) || 0, got: Number(body.import_check.got) || 0, missing: Array.isArray(body.import_check.missing) ? body.import_check.missing.slice(0, 50) : [], issues: Array.isArray(body.import_check.issues) ? body.import_check.issues.slice(0, 60).map((x: any) => ({ num: x?.num ?? null, kind: String(x?.kind ?? ''), note: String(x?.note ?? '').slice(0, 160) })) : [] } : null;
      const fin: any = await deepFinalize(results, job.groupLabels ?? [], (job.published ?? []).length, { brief: job.brief, n: job.sample?.n ?? null, sample: job.sample_block ?? job.sample, import_check: ic, budgetMs: 42000 });
      // σετ δοκιμών (admin): η αναφορά επιστρέφει στη σελίδα διαχείρισης, δεν μπαίνει στη λίστα των πραγματικών ερευνών
      const suite = caller.plan === 'admin' && Boolean(body.suite);
      if (fin.qc_internal && !suite) { fin.qc_internal.user = caller.email ?? null; await saveQC(caller.user_id ?? null, fin.qc_internal); }
      if (!caller.features.analytics && !trialProActive(caller, 'after')) { fin.funnel = null; fin.heatmap = null; fin.analytics_locked = true; for (const r of fin.results ?? []) { r.by_age = null; r.by_sex = null; } }
      if (job.led_study && flags.ledger()) { const { CATALOG } = await import('@/lib/hyperadar/plans2027'); const plan = (CATALOG as any)[job.led_plan]; if (plan) { const cs = await completeStudy(serviceDb(), { study: job.led_study, plan, results: clientView(fin), qc: fin.qc_internal ?? null }); fin.study_id = job.led_study; if (!cs?.ok) console.error('hyperadar2027 complete', cs); } }
      if (caller.plan !== 'admin') delete fin.qc_internal; // ο έλεγχος ποιότητας είναι εσωτερικός
      return NextResponse.json({ ok: true, ...fin });
    }

    if (action === 'design') {
      const brief = String(body.brief ?? '').slice(0, 800);
      if (!brief.trim()) return NextResponse.json({ error: 'empty_brief' }, { status: 400 });
      if (anonymous) return LOGIN(SIGNUP_MSG);
      if (!anonymous && caller.plan !== 'admin' && caller.credits < 1) return PAYWALL(caller.features.extras ? 'Οι έρευνες του μήνα τελείωσαν. Πάρε έξτρα έρευνες χωρίς να αλλάξεις πακέτο — ή αναβάθμισε.' : 'Οι πιστώσεις σου τελείωσαν. Αναβάθμισε το πακέτο σου για να συνεχίσεις.');
      // 2027 (flag): Quick Research = έως 5 ερωτήσεις· χωρίς flag ακριβώς όπως σήμερα
      const qMax = use2027(caller, anonymous) && body.research_type === 'quick' ? RESEARCH_TYPES.quick.max_q : undefined;
      const d = await designSurvey(brief, body.region ? String(body.region).slice(0, 80) : undefined, { max_q: qMax });
      if (!d) return NextResponse.json(dbg({ error: 'design_failed', message: 'Ο σχεδιαστής δεν απάντησε — δοκίμασε ξανά σε λίγο.' }), { status: 502 });
      return NextResponse.json(dbg({ ok: true, ...d, me }));
    }

    if (action === 'run') {
      const questions = (Array.isArray(body.questions) ? body.questions.slice(0, 12) : []).map((q: any) => (q && typeof q === 'object' ? normalizeYesNo(q) : q));
      if (questions.length < 3) return NextResponse.json({ error: 'need_questions' }, { status: 400 });
      if (anonymous) return LOGIN(SIGNUP_MSG);
      const sample = cleanAudience({ ...(body.sample ?? { n: 1000 }) }, caller);
      sample.n = Math.min(Number(sample.n) || 1000, caller.features.max_n); // όριο δείγματος ανά πακέτο
      // Σύγκριση εκδοχών (A/B): 2–4 εκδοχές, μόνο Pro (ή 1η δωρεάν έρευνα)
      const variants = (Array.isArray(body.variants) ? body.variants : [])
        .map((v: any) => ({ name: String(v?.name ?? '').trim().slice(0, 60), text: String(v?.text ?? '').trim().slice(0, 600) }))
        .filter((v: any) => v.name || v.text)
        .map((v: any, i: number) => ({ name: v.name || `Εκδοχή ${String.fromCharCode(65 + i)}`, text: v.text || v.name }))
        .slice(0, 4);
      if (variants.length === 1) return NextResponse.json({ error: 'ab_one', message: 'Για σύγκριση χρειάζονται τουλάχιστον 2 εκδοχές.' }, { status: 400 });
      if (variants.length >= 2 && !caller.features.ab && !trialProActive(caller, 'run'))
        return PAYWALL('Η σύγκριση εκδοχών (A/B) περιλαμβάνεται στο Pro — το ίδιο δείγμα αξιολογεί 2 έως 4 εκδοχές σου.');
      // Χρέωση ΠΡΙΝ το τρέξιμο (1 πίστωση)
      let creditsLeft: number | null = caller.credits;
      let led: Led | null = null;
      if (use2027(caller, anonymous)) {
        led = await authorize2027(caller, body, questions, sample.n, variants.length);
        if (!led.ok) return PAYWALL(led.msg);
        creditsLeft = null; // το νέο υπόλοιπο το δείχνει το Studio (Φάση 6)
      } else if (!anonymous) {
        creditsLeft = await spendCredit(caller, { brief: String(body.brief ?? ''), n: sample.n });
        if (creditsLeft === null) return PAYWALL(caller.features.extras ? 'Οι έρευνες του μήνα τελείωσαν. Πάρε έξτρα έρευνες χωρίς να αλλάξεις πακέτο — ή αναβάθμισε.' : 'Οι πιστώσεις σου τελείωσαν. Αναβάθμισε το πακέτο σου για να συνεχίσεις.');
      }
      const out: any = await guard2027(led, () => runSurvey({
        brief: String(body.brief ?? '').slice(0, 800),
        goal: body.goal ? String(body.goal) : undefined,
        questions,
        sample,
        category: body.category ?? null,
        category_label: body.category_label ? String(body.category_label).slice(0, 60) : null,
        competitors: Array.isArray(body.competitors) ? body.competitors.slice(0, 5).map(String) : [],
        attributes: Array.isArray(body.attributes) ? body.attributes.slice(0, 5).map(String) : [],
        variants: variants.length >= 2 ? variants : undefined,
        web_exclude: webExclude(body, caller),
        search_budget: led?.ok && led.type ? searchBudget(led.type) : undefined
      }));
      // Αναλυτικά διαγράμματα: μόνο όπου το πακέτο τα περιλαμβάνει (ή 1η δωρεάν έρευνα = Pro)
      const proTrial = trialProActive(caller, 'run');
      if (!caller.features.analytics && !proTrial) {
        out.analytics_locked = true;
        out.funnel = null; out.heatmap = null; out.bubbles = null; out.radar = null;
        for (const r of out.results) { r.by_age = null; r.by_sex = null; }
      }
      if (proTrial) out.trial_pro = true;
      if (out.qc_internal) { out.qc_internal.user = caller.email ?? null; await saveQC(caller.user_id ?? null, out.qc_internal); }
      if (led?.ok) { const cs = await completeStudy(serviceDb(), { study: led.study, plan: led.plan, results: clientView(out), qc: out.qc_internal ?? null }); out.study_id = led.study; if (!cs?.ok) console.error('hyperadar2027 complete', cs); }
      if (caller.plan !== 'admin') { delete out.published_internal; delete out.qc_internal; } // πηγές και έλεγχος ποιότητας μένουν εσωτερικά
      const res = NextResponse.json(dbg({ ok: true, ...out, me: { ...me, credits: caller.plan === 'admin' || caller.tester ? null : creditsLeft, trial_pro: proTrial, trial_next: false } }));
      if (anonymous) res.cookies.set(TRIAL_COOKIE, '1', { httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 365, path: '/' });
      return res;
    }

    if (action === 'advise') {
      if (anonymous) return LOGIN('Η συμβουλή σε βάθος είναι διαθέσιμη σε συνδεδεμένους χρήστες — συνδέσου και πάρε 4 δωρεάν έρευνες.');
      if (!caller.features.advise && !trialProActive(caller, 'after')) return PAYWALL('Η «Συμβουλή του Hyperadar» σε βάθος περιλαμβάνεται στο Pro — τη δοκίμασες δωρεάν στην πρώτη σου έρευνα.');
      const a = await adviseSurvey(String(body.brief ?? '').slice(0, 800), body.run ?? {});
      if (!a) return NextResponse.json(dbg({ error: 'advise_failed', message: 'Ο σύμβουλος δεν απάντησε — δοκίμασε ξανά.' }), { status: 502 });
      return NextResponse.json(dbg({ ok: true, ...a }));
    }

    if (action === 'persona_start') {
      if (anonymous) return LOGIN('Ο συνθετικός ερωτώμενος είναι διαθέσιμος σε συνδεδεμένους χρήστες — συνδέσου και πάρε 4 δωρεάν έρευνες.');
      if (!caller.features.persona) return PAYWALL('Ο συνθετικός ερωτώμενος περιλαμβάνεται από το Starter και πάνω.');
      const pc = await persona2027(caller, anonymous, body, 'create');          // 2027: δωρεάν, με μηνιαίο όριο νέων Personas
      if (pc && !pc.ok) return PAYWALL(pc.msg);
      const p = await personaStart({ brief: briefAud(body), sample: body.sample ?? { n: 1000 } });
      if (!p) return NextResponse.json(dbg({ error: 'persona_failed', message: 'Δεν βρέθηκε ερωτώμενος για αυτά τα φίλτρα.' }), { status: 404 });
      return NextResponse.json(dbg({ ok: true, ...p, persona_msgs: caller.features.persona_msgs }));
    }

    // Κάρτες επιλογής: 4 διαφορετικές Personas από το δείγμα
    if (action === 'persona_candidates') {
      if (anonymous) return LOGIN('Συνδέσου για να μιλήσεις με συνθετική Persona.');
      if (!caller.features.persona) return PAYWALL('Οι συνθετικές Personas περιλαμβάνονται από το Starter και πάνω.');
      const list = await personaCandidates({ brief: briefAud(body), sample: body.sample ?? { n: 1000 }, intent: Number(body.intent) });
      if (!list?.length) return NextResponse.json(dbg({ error: 'persona_failed', message: 'Δεν βρέθηκαν ερωτώμενοι για αυτά τα φίλτρα.' }), { status: 404 });
      const pro = caller.plan === 'pro' || caller.plan === 'custom' || caller.plan === 'admin' || trialProActive(caller, 'after');
      return NextResponse.json(dbg({ ok: true, candidates: list, multi: pro, persona_msgs: pro ? PLANS.pro.persona_msgs : caller.features.persona_msgs }));
    }

    // «Θέλω κάποιον συγκεκριμένο» — Pro
    if (action === 'persona_custom') {
      if (anonymous) return LOGIN('Συνδέσου για να μιλήσεις με συνθετική Persona.');
      const pro = caller.plan === 'pro' || caller.plan === 'custom' || caller.plan === 'admin' || trialProActive(caller, 'after');
      if (!pro) return PAYWALL('Στο Pro διαλέγεις ακριβώς με ποιον θα μιλήσεις: φύλο, ηλικία, πόλη, στάση.');
      const f = body.filters ?? {};
      const pc = await persona2027(caller, anonymous, body, 'create');
      if (pc && !pc.ok) return PAYWALL(pc.msg);
      const c = await personaCustom({ brief: briefAud(body), sample: body.sample ?? { n: 1000 },
        sex: [1, 2].includes(Number(f.sex)) ? Number(f.sex) : undefined, age: Number(f.age) || undefined,
        city: f.city ? String(f.city).slice(0, 60) : undefined, stance: f.stance });
      if (!c) return NextResponse.json(dbg({ error: 'persona_failed', message: 'Δεν βρέθηκε τέτοιος ερωτώμενος — άλλαξε λίγο τα χαρακτηριστικά.' }), { status: 404 });
      return NextResponse.json(dbg({ ok: true, candidate: c }));
    }

    // Ρεαλιστικό πορτρέτο της Persona (όριο ανά χρήστη/ημέρα)
    if (action === 'persona_photo') {
      if (anonymous) return LOGIN('Συνδέσου για να δεις τις Personas.');
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (url && key && caller.plan !== 'admin') {
        const since = new Date(Date.now() - 864e5).toISOString();
        const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=id&user_id=eq.${caller.user_id}&result_type=eq.photo&created_at=gte.${since}`, { headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'count=exact', Range: '0-0' }, cache: 'no-store' });
        const total = Number((r.headers.get('content-range') ?? '').split('/')[1] ?? 0);
        if (total >= 60) return NextResponse.json({ ok: false, error: 'photo_limit' }, { status: 429 });
      }
      const pp = await persona2027(caller, anonymous, body, 'photo');           // 2027: 3 μονάδες, χρέωση μόνο αν βγει η φωτογραφία
      if (pp && !pp.ok) return PAYWALL(pp.msg);
      const f = body.photo ?? {};
      const img = await personaPhoto({ sex: Number(f.sex), age: Number(f.age), origin: f.origin ?? null, city: f.city, occupation: f.occupation, look: f.look });
      if (url && key) fetch(`${url}/rest/v1/hyperadar_usage`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ user_id: caller.user_id, var: 'persona', result_type: 'photo', model: 'image' }) }).catch(() => {});
      await settlePersona(pp && pp.ok ? pp : null, Boolean(img));
      if (!img) return NextResponse.json(dbg({ ok: false, error: 'photo_failed' }), { status: 502 });
      return NextResponse.json({ ok: true, image: img });
    }

    // Συνθετικά δεδομένα ανά ερωτώμενο (CSV/SPSS, ομάδες, διασταυρώσεις) — Pro
    if (action === 'microdata') {
      if (anonymous) return LOGIN('Συνδέσου για να δεις την ανάλυση ανά ερωτώμενο.');
      const pro = caller.features.csv || trialProActive(caller, 'after');
      if (!pro) return PAYWALL('Η ανάλυση ανά ερωτώμενο (ομάδες, διασταυρώσεις, CSV για SPSS) περιλαμβάνεται στο Pro — τη δοκιμάζεις δωρεάν στην πρώτη σου έρευνα.');
      const results = (Array.isArray(body.results) ? body.results : []).slice(0, use2027(caller, anonymous) || caller.plan === 'admin' ? maxDeepQ(true) : 60); // Strategic: όλες οι 100
      if (!results.length) return NextResponse.json({ error: 'need_results' }, { status: 400 });
      const sample = { ...(body.sample ?? { n: 1000 }) };
      const n = Math.min(Number(sample.n) || 1000, caller.features.max_n || 1000, 5000);
      const m = await buildMicrodata({ brief: String(body.brief ?? '').slice(0, 800), results, sample, n });
      if (!m) return NextResponse.json({ error: 'micro_failed', message: 'Δεν στάθηκε δυνατό να φτιαχτούν δεδομένα ανά ερωτώμενο για αυτή την έρευνα.' }, { status: 422 });
      return NextResponse.json(dbg({ ok: true, ...m }));
    }

    // Γείωση ομάδων: δημοσιευμένο προφίλ (ηλικία/φύλο) ανά επιλογή — Ελλάδα ή χώρα με παρόμοιο προφίλ. Μόνο «σχήμα».
    if (action === 'segment_ground') {
      if (anonymous) return LOGIN('Συνδέσου για να δεις την ανάλυση.');
      if (!(caller.features.csv || trialProActive(caller, 'after'))) return PAYWALL('Οι ομάδες κοινού περιλαμβάνονται στο Pro.');
      const opts = (Array.isArray(body.options) ? body.options : []).slice(0, 12).map((o: any) => String(o).slice(0, 80));
      const pct = (Array.isArray(body.dist) ? body.dist : []).slice(0, 12).map((x: any) => Math.max(0, Number(x) || 0));
      if (opts.length < 2 || pct.length !== opts.length) return NextResponse.json({ error: 'bad_input' }, { status: 400 });
      const gr = await groundSegments(String(body.question ?? '').slice(0, 300), opts, String(body.brief ?? '').slice(0, 300), Boolean(body.fresh) && caller.plan === 'admin');
      // σχήμα → πολλαπλασιαστές ανά ηλικιακή ομάδα / φύλο για κάθε επιλογή, ΣΧΕΤΙΚΑ με τον μέσο όρο των επιλογών
      // (αν μόνο μία επιλογή έχει στοιχεία: σχετικά με τον ενήλικο πληθυσμό). Απόσβεση (ρίζα) + όρια 0,6–1,6: κρατάμε κατεύθυνση, όχι ακρότητες.
      const G = ['<25', '25–39', '40–54', '55+'];
      const POP = [10, 22, 27, 41];
      const SKEW: Record<string, number[]> = { younger: [1.35, 1.15, 0.92, 0.8], older: [0.8, 0.9, 1.08, 1.2], average: [1, 1, 1, 1] };
      const damp = (m: number) => Math.min(1.6, Math.max(0.6, Math.sqrt(Math.max(0, m))));
      const profs = opts.map((o: string) => gr.options[o] ?? null);
      const withAge = profs.filter((x: OptProf | null) => x?.age) as OptProf[];
      const baseA = withAge.length >= 2 ? G.map((_, g) => withAge.reduce((a, x) => a + x.age![g], 0) / withAge.length) : POP;
      // Μεταφορά «σχήματος» ανάλογα με την προέλευση: Ελλάδα → ολόκληρο · όμοιες χώρες/ΕΕ → μαλακωμένο ·
      // μεγάλες αγορές / κοντινή κατηγορία / γενική γνώση → ΜΟΝΟ κατεύθυνση (μικρό σταθερό μέγεθος)
      const STRENGTH: Record<string, number> = { gr: 1, similar: 0.7, eu: 0.55 };
      const shape = (m: number, lv: string) => {
        const st = STRENGTH[lv];
        if (st == null) return Math.abs(m - 1) < 0.05 ? 1 : m > 1 ? 1.1 : 0.9;
        return damp(Math.pow(Math.max(0.01, m), st));
      };
      const ageMul = profs.map((x: OptProf | null) => (x?.age ? x.age.map((a, g) => shape(a / Math.max(1, baseA[g]), x.level)) : x?.skew ? (x.level === 'gr' ? SKEW[x.skew] : SKEW[x.skew].map((v) => 1 + (v - 1) * 0.6)) : null));
      const withM = profs.filter((x: OptProf | null) => x?.male != null) as OptProf[];
      const baseM = withM.length >= 2 ? withM.reduce((a, x) => a + x.male!, 0) / withM.length : 50;
      const menMul = profs.map((x: OptProf | null) => (x?.male != null ? shape(x.male / baseM, x.level) : null));
      const womenMul = profs.map((x: OptProf | null) => (x?.male != null ? shape((100 - x.male) / Math.max(1, 100 - baseM), x.level) : null));
      const male = menMul;
      if (!ageMul.some(Boolean) && !male.some((m: number | null) => m != null)) return NextResponse.json(dbg({ ok: true, found: false, ...(caller.plan === 'admin' ? { trace: gr.trace } : {}) }));
      const by_age: Record<string, number[]> = {};
      G.forEach((g, gi) => { const v = pct.map((p: number, k: number) => p * (ageMul[k] ? ageMul[k]![gi] : 1)); const s = v.reduce((a: number, b: number) => a + b, 0) || 1; by_age[g] = v.map((x: number) => Math.round((x / s) * 1000) / 10); });
      const by_sex: Record<string, number[]> = {};
      [['Άνδρες', 1], ['Γυναίκες', 0]].forEach(([lab, isM]) => { const v = pct.map((p: number, k: number) => p * (menMul[k] != null ? (isM ? menMul[k]! : womenMul[k]!) : 1)); const s = v.reduce((a: number, b: number) => a + b, 0) || 1; by_sex[lab as string] = v.map((x: number) => Math.round((x / s) * 1000) / 10); });
      // basis: 'data' = στοιχεία αγοράς (της ίδιας επιλογής ή κοντινής κατηγορίας) · 'category' = μόνο γενική γνώση κατηγορίας
      const basis = profs.some((x: OptProf | null) => x && x.level !== 'model') ? 'data' : 'category';
      return NextResponse.json(dbg({ ok: true, found: true, basis, by_age, by_sex: male.some((m: number | null) => m != null) ? by_sex : null,
        ...(caller.plan === 'admin' ? { where: profs.map((x: OptProf | null, k: number) => `${opts[k]}: ${x ? x.level + ' ' + x.where : '—'}`).join(' · '), cached: gr.cached, calls: gr.calls, trace: gr.trace,
          sources: profs.map((x: OptProf | null) => x?.src ?? null) } : {}) }));
    }

    // Η Persona απαντά ολόκληρο το ερωτηματολόγιο (σύμφωνα με τα αποτελέσματα της έρευνας) + σύνοψη
    if (action === 'persona_survey') {
      if (anonymous) return LOGIN('Συνδέσου για να μιλήσεις με συνθετική Persona.');
      if (!caller.features.persona) return PAYWALL('Οι συνθετικές Personas περιλαμβάνονται από το Starter και πάνω.');
      const qs = (Array.isArray(body.questions) ? body.questions : []).slice(0, 50).map((q: any, i: number) => ({
        id: String(q?.id ?? 'q' + (i + 1)).slice(0, 12), text: String(q?.text ?? '').slice(0, 400), type: String(q?.type ?? 'single'),
        options: Array.isArray(q?.options) ? q.options.slice(0, 20).map(String) : [],
        distribution: Array.isArray(q?.distribution) ? q.distribution.slice(0, 20).map((d: any) => ({ label: String(d?.label ?? '').slice(0, 90), pct: Number(d?.pct) || 0 })) : null,
        by_age: q?.by_age && typeof q.by_age === 'object' ? q.by_age : null,
        grid: Array.isArray(q?.grid) ? q.grid.slice(0, 20) : null, numeric: q?.numeric ?? null, themes: Array.isArray(q?.themes) ? q.themes.slice(0, 12) : null,
        max_choices: Number(q?.max_choices) || null
      })).filter((q: any) => q.text);
      if (qs.length < 1) return NextResponse.json({ error: 'need_questions' }, { status: 400 });
      const ps = await persona2027(caller, anonymous, body, 'survey', qs.length);   // 2027: 2 μονάδες · έως 30 ερωτήσεις
      if (ps && !ps.ok) return PAYWALL(ps.msg);
      const st = ['positive', 'neutral', 'negative'].includes(body.stance) ? body.stance : 'neutral';
      const out = await personaSurvey({
        brief: String(body.brief ?? '').slice(0, 800), identity: body.identity ?? {},
        facts: Array.isArray(body.facts) ? body.facts.slice(0, 14).map(String) : [],
        stance: st, ageGroup: String(body.age_group ?? ''), seed: Number(body.seed) || 1, questions: qs,
        fixed: body.fixed && typeof body.fixed === 'object' ? Object.fromEntries(Object.entries(body.fixed).slice(0, 60).map(([k, v]) => [String(k).slice(0, 16), String(v).slice(0, 300)])) : undefined
      });
      await settlePersona(ps && ps.ok ? ps : null, Boolean(out));
      return NextResponse.json(dbg({ ok: true, ...out }));
    }

    if (action === 'persona_chat') {
      if (anonymous) return LOGIN('Συνδέσου για να μιλήσεις με τον συνθετικό ερωτώμενο.');
      const p27 = await persona2027(caller, anonymous, body, 'message');
      if (p27 && !p27.ok) return PAYWALL(p27.msg);
      const userMsgs = (Array.isArray(body.history) ? body.history : []).filter((m: any) => m?.role === 'user').length;
      const msgLimit = trialProActive(caller, 'after') ? PLANS.pro.persona_msgs : caller.features.persona_msgs;
      if (!p27 && userMsgs > msgLimit) return PAYWALL(`Το πακέτο σου επιτρέπει ${caller.features.persona_msgs} μηνύματα ανά συνθετικό ερωτώμενο. Στο Pro η κουβέντα είναι απεριόριστη.`);
      const reply = await personaChat({
        brief: String(body.brief ?? '').slice(0, 800),
        identity: body.identity ?? {},
        facts: Array.isArray(body.facts) ? body.facts.slice(0, 12).map(String) : [],
        history: Array.isArray(body.history) ? body.history.slice(-12).map((m: any) => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', content: String(m?.content ?? '').slice(0, 1500) })) : [],
        answers: Array.isArray(body.answers) ? body.answers.slice(0, 50).map((x: any) => ({ q: String(x?.q ?? '').slice(0, 300), a: String(x?.a ?? '').slice(0, 300), why: x?.why ? String(x.why).slice(0, 240) : undefined })) : undefined,
        summary: body.summary ? String(body.summary).slice(0, 700) : undefined
      });
      await settlePersona(p27 && p27.ok ? p27 : null, Boolean(reply));
      if (!reply) return NextResponse.json(dbg({ error: 'chat_failed', message: 'Ο ερωτώμενος δεν απάντησε — δοκίμασε ξανά.' }), { status: 502 });
      return NextResponse.json(dbg({ ok: true, reply }));
    }

    return NextResponse.json({ error: 'unknown_action' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json(dbg({ error: 'server_error', message: String(e?.message ?? e).slice(0, 300) }), { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  // Έλεγχοι: ?moe=1000 (περιθώριο σφάλματος) ή ?brief=...&n=700 (πλήρης δοκιμή design→run)
  const sp = req.nextUrl.searchParams;
  const moeN = Number(sp.get('moe'));
  if (moeN) return NextResponse.json({ n: moeN, margin_of_error: marginOfError(moeN) });
  const brief = sp.get('brief');
  if (brief) {
    const d = await designSurvey(brief.slice(0, 500), sp.get('region') ?? undefined);
    if (!d) return NextResponse.json({ error: 'design_failed', ai_debug: [...brainErrors, ...webErrors] }, { status: 502 });
    const run = await runSurvey({
      brief: brief.slice(0, 500),
      questions: d.questions as SurveyQ[],
      sample: { n: Number(sp.get('n')) || 700, region: sp.get('region') ?? undefined },
      category: d.category,
      competitors: d.competitors,
      attributes: d.attributes
    });
    return NextResponse.json({
      ok: true,
      design: { goal: d.goal, intent: d.intent, category: d.category, category_label: d.category_label, n_questions: d.questions.length },
      sample: run.sample,
      confidence: run.confidence,
      results: run.results.map((x: any) => ({
        q: x.text, kind: x.kind, label: x.source_label, stage: x.funnel_stage,
        dist: x.distribution ? x.distribution.map((dd: any) => `${dd.label} ${dd.pct}%`) : null,
        by_age: x.by_age ? Object.keys(x.by_age) : null, trend: x.trend ?? null
      })),
      funnel: run.funnel, heatmap: run.heatmap, bubbles: run.bubbles, radar: run.radar,
      competitors: d.competitors, attributes: d.attributes,
      ai_debug: sp.get('debug') ? [...brainErrors, ...webErrors] : undefined
    });
  }
  return NextResponse.json({ ok: true, service: 'hyperadar-survey' });
}

// Περιτύλιγμα: για τον διαχειριστή (debug) επισυνάπτει την κατανάλωση OpenAI της κλήσης
export async function POST(req: NextRequest) {
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }
  const m = withMeter(() => handle(req, body));
  const res = await m.result;
  if (flags.costlog()) {
    try {
      const rows = await meterRows(m.bucket);
      if (rows.length) {
        const who = await getCaller();
        let study: string | null = null; try { const j = await res.clone().json(); study = typeof j?.study_id === 'string' ? j.study_id : null; } catch { /* */ }
        await persistCosts(serviceDb(), rows, { op: String(body?.action ?? 'unknown').slice(0, 40), user_id: who.user_id, plan_id: who.tester ? 'tester' : who.plan, study_id: study, request_ok: res.ok });
      }
    } catch { /* η καταγραφή κόστους δεν ρίχνει ποτέ το αίτημα */ }
  }
  if (!body?.meter) return res;
  const caller = await getCaller();
  if (caller.plan !== 'admin') return res;
  try {
    const j = await res.clone().json();
    const out = NextResponse.json({ ...j, ai_usage: await meterRows(m.bucket) }, { status: res.status });
    res.cookies.getAll().forEach((c) => out.cookies.set(c));
    return out;
  } catch { return res; }
}
