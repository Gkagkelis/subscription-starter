// Hyperadar «εγκέφαλος»: το LLM καταλαβαίνει την πρόθεση, απαντά με πλαίσιο,
// ρωτάει το σωστό επόμενο, και προτείνει ΜΟΝΟ υπαρκτές μεταβλητές.
// ΙΕΡΟΣ ΚΑΝΟΝΑΣ: κανένα νούμερο δεν γεννιέται εδώ — μόνο όσα του δίνουμε.

import { VARS } from './engine';

const SYSTEM = `Είσαι ο ερευνητικός σύμβουλος του Hyperadar, πλατφόρμας συνθετικών ερευνών για την ελληνική αγορά.
Σου δίνεται JSON με: το κείμενο του χρήστη, τι εντόπισε το σύστημα (κατηγορία αγοράς, στατιστικά, αποτελέσματα ερωτήσεων σε 74.503 πραγματικούς Έλληνες ερωτώμενους), και τη λίστα ΔΙΑΘΕΣΙΜΩΝ μεταβλητών.

Απάντησε ΜΟΝΟ με έγκυρο JSON:
{
 "intent": "product" | "content" | "campaign" | "question" | "other",
 "reply": "2-4 προτάσεις στα ελληνικά, στον ενικό, ζεστά και επαγγελματικά: τι καταλαβαίνεις ότι θέλει, τι του λένε ΤΑ ΝΟΥΜΕΡΑ ΠΟΥ ΣΟΥ ΔΟΘΗΚΑΝ (ανάφερέ τα ακριβώς όπως δόθηκαν), και μία πρακτική παρατήρηση.",
 "followups": ["έως 3 σύντομες ερωτήσεις προς τον χρήστη που θα έκανε ένας καλός ερευνητής για να τον βοηθήσει στο επόμενο βήμα"],
 "extra_vars": ["έως 2 ονόματα ΜΟΝΟ από τη λίστα allowed_vars που αξίζει να μετρηθούν ακόμα"]
}

ΑΠΑΓΟΡΕΥΕΤΑΙ: να εφεύρεις ποσοστά, τιμές ή μεγέθη που δεν σου δόθηκαν· να προτείνεις μεταβλητή εκτός allowed_vars· να υπόσχεσαι δεδομένα που δεν υπάρχουν (π.χ. μάρκες, πόλεις). Αν η ιδέα είναι περιεχόμενο/βίντεο, πες καθαρά ότι η κατηγορία αγοράς που βρέθηκε είναι η ΣΧΕΤΙΚΗ εμπορική αγορά της νίκης (χορηγοί/συνεργασίες), όχι "το προϊόν του".`;

export type BrainOut = {
  intent: string;
  reply: string;
  followups: string[];
  extra_vars: string[];
};

function parseJson(text: string): BrainOut | null {
  try {
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return null;
    const j = JSON.parse(m[0]);
    return {
      intent: String(j.intent ?? 'other'),
      reply: String(j.reply ?? '').slice(0, 1200),
      followups: Array.isArray(j.followups) ? j.followups.slice(0, 3).map(String) : [],
      extra_vars: Array.isArray(j.extra_vars)
        ? j.extra_vars.map(String).filter((v: string) => v in VARS).slice(0, 2)
        : []
    };
  } catch {
    return null;
  }
}

async function withTimeout(p: Promise<Response>, ms: number): Promise<Response> {
  return (await Promise.race([
    p,
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error('llm_timeout')), ms))
  ])) as Response;
}

export const brainErrors: string[] = [];
export async function brain(payload: object): Promise<BrainOut | null> {
  brainErrors.length = 0;
  const user = JSON.stringify({
    ...payload,
    allowed_vars: Object.fromEntries(Object.entries(VARS).map(([k, v]) => [k, v.label]))
  });

  // 1η επιλογή: OpenAI (γρήγορο)
  const ok = process.env.OPENAI_API_KEY;
  if (ok) {
    try {
      const mk = async (tokenParam: 'max_completion_tokens' | 'max_tokens') =>
        withTimeout(
          fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${ok}`, 'content-type': 'application/json' },
            body: JSON.stringify({
              model: process.env.HYPERADAR_OPENAI_MODEL || 'gpt-4o-mini',
              [tokenParam]: 1200,
              response_format: { type: 'json_object' },
              messages: [
                { role: 'system', content: SYSTEM },
                { role: 'user', content: user }
              ]
            })
          }),
          22000
        );
      let r = await mk('max_completion_tokens');
      if (!r.ok) {
        const t = await r.text();
        if (t.includes('max_completion_tokens')) r = await mk('max_tokens');
        else brainErrors.push('openai_400a_' + t.slice(0, 200));
      }
      if (r.ok) {
        const j = await r.json();
        const out = parseJson(j?.choices?.[0]?.message?.content ?? '');
        if (out) return out;
        brainErrors.push('openai_parse_fail');
      } else {
        brainErrors.push('openai_' + r.status + '_' + (await r.text()).slice(0, 200));
      }
    } catch (e: any) { brainErrors.push('openai_err_' + String(e?.message ?? e)); }
  }

  // 2η επιλογή: Anthropic
  const ak = process.env.ANTHROPIC_API_KEY;
  if (ak) {
    try {
      const r = await withTimeout(
        fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': ak,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json'
          },
          body: JSON.stringify({
            model: process.env.HYPERADAR_MODEL ?? 'claude-haiku-5-5',
            max_tokens: 700,
            system: SYSTEM,
            messages: [{ role: 'user', content: user }]
          })
        }),
        14000
      );
      if (r.ok) {
        const j = await r.json();
        const out = parseJson(j?.content?.[0]?.text ?? '');
        if (out) return out;
        brainErrors.push('anthropic_parse_fail');
      } else {
        brainErrors.push('anthropic_' + r.status + '_' + (await r.text()).slice(0, 200));
      }
    } catch (e: any) { brainErrors.push('anthropic_err_' + String(e?.message ?? e)); }
  }

  if (!ak && !ok) brainErrors.push('no_keys_in_env');
  return null; // χωρίς εγκέφαλο, το σύστημα συνεχίζει ντετερμινιστικά
}
