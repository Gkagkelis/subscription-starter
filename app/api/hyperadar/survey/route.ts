import { NextRequest, NextResponse } from 'next/server';
import {
  designSurvey, runSurvey, adviseSurvey, personaStart, personaChat,
  brainErrors, webErrors, marginOfError
} from '@/lib/hyperadar/survey';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Hyperadar Survey API — μία διεύθυνση, τέσσερις πράξεις:
// design  → brief σε 10 στοχευμένες ερωτήσεις
// run     → δείγμα πραγματικών ερωτώμενων + απαντήσεις με δηλωμένη προέλευση
// advise  → ανάλυση σε βάθος + συστάσεις
// persona → συνθετικός ερωτώμενος (start/chat)

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  const action = String(body.action ?? '');
  const debug = Boolean(body.debug);
  const dbg = (out: any) => (debug ? { ...out, ai_debug: [...brainErrors, ...webErrors] } : out);

  try {
    if (action === 'design') {
      const brief = String(body.brief ?? '').slice(0, 800);
      if (!brief.trim()) return NextResponse.json({ error: 'empty_brief' }, { status: 400 });
      const d = await designSurvey(brief, body.region ? String(body.region).slice(0, 80) : undefined);
      if (!d) return NextResponse.json(dbg({ error: 'design_failed', message: 'Ο σχεδιαστής δεν απάντησε — δοκίμασε ξανά σε λίγο.' }), { status: 502 });
      return NextResponse.json(dbg({ ok: true, ...d }));
    }

    if (action === 'run') {
      const questions = Array.isArray(body.questions) ? body.questions.slice(0, 12) : [];
      if (questions.length < 3) return NextResponse.json({ error: 'need_questions' }, { status: 400 });
      const out = await runSurvey({
        brief: String(body.brief ?? '').slice(0, 800),
        goal: body.goal ? String(body.goal) : undefined,
        questions,
        sample: body.sample ?? { n: 1000 },
        category: body.category ?? null
      });
      return NextResponse.json(dbg({ ok: true, ...out }));
    }

    if (action === 'advise') {
      const a = await adviseSurvey(String(body.brief ?? '').slice(0, 800), body.run ?? {});
      if (!a) return NextResponse.json(dbg({ error: 'advise_failed', message: 'Ο σύμβουλος δεν απάντησε — δοκίμασε ξανά.' }), { status: 502 });
      return NextResponse.json(dbg({ ok: true, ...a }));
    }

    if (action === 'persona_start') {
      const p = await personaStart({ brief: String(body.brief ?? '').slice(0, 800), sample: body.sample ?? { n: 1000 } });
      if (!p) return NextResponse.json(dbg({ error: 'persona_failed', message: 'Δεν βρέθηκε ερωτώμενος για αυτά τα φίλτρα.' }), { status: 404 });
      return NextResponse.json(dbg({ ok: true, ...p }));
    }

    if (action === 'persona_chat') {
      const reply = await personaChat({
        brief: String(body.brief ?? '').slice(0, 800),
        identity: body.identity ?? {},
        facts: Array.isArray(body.facts) ? body.facts.slice(0, 12).map(String) : [],
        history: Array.isArray(body.history) ? body.history.slice(-12) : []
      });
      if (!reply) return NextResponse.json(dbg({ error: 'chat_failed', message: 'Ο ερωτώμενος δεν απάντησε — δοκίμασε ξανά.' }), { status: 502 });
      return NextResponse.json(dbg({ ok: true, reply }));
    }

    return NextResponse.json({ error: 'unknown_action' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json(dbg({ error: 'server_error', message: String(e?.message ?? e).slice(0, 300) }), { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  // Γρήγορος έλεγχος: /api/hyperadar/survey?moe=1000
  const n = Number(req.nextUrl.searchParams.get('moe'));
  if (n) return NextResponse.json({ n, margin_of_error: marginOfError(n) });
  return NextResponse.json({ ok: true, service: 'hyperadar-survey' });
}
