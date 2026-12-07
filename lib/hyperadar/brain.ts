// Hyperadar «εγκέφαλος» v2: καταλαβαίνει την πρόθεση, διαλέγει τη ΣΩΣΤΗ κατηγορία
// αγοράς (ή καμία), σχεδιάζει ερωτηματολόγιο ΠΑΝΩ στο θέμα του χρήστη, απαντά
// με πλαίσιο και κάνει follow-ups σαν ερευνητής.
// ΙΕΡΟΣ ΚΑΝΟΝΑΣ: κανένα νούμερο δεν γεννιέται εδώ — μόνο όσα του δίνουμε
// (μετρημένα) ή όσα βρεθούν με πηγή (web.ts).

import { oaFetch } from './meter';
import { fx, parseFx, TAG_HEADER, anthropicEnabled } from './models';
import { VARS } from './engine';

const SYSTEM = `Είσαι ο ερευνητικός σύμβουλος του Hyperadar, πλατφόρμας συνθετικών ερευνών για την ελληνική αγορά.
Σου δίνεται JSON με: user_text (τι έγραψε ο χρήστης), candidates (υποψήφιες κατηγορίες αγοράς από ελληνικό e-commerce, με στατιστικά), facts (ΜΕΤΡΗΜΕΝΑ αποτελέσματα σε 74.503 πραγματικούς Έλληνες ερωτώμενους 2000–2025), allowed_vars (οι μετρήσιμες μεταβλητές μας).

Απάντησε ΜΟΝΟ με έγκυρο JSON:
{
 "intent": "product" | "content" | "campaign" | "question" | "other",
 "category_query": "2-4 ελληνικές λέξεις: η πιο σχετική κατηγορία προϊόντων e-shop για το θέμα (για περιεχόμενο/βίντεο: η αγορά χορηγών/συνεργασιών του). Γράψε τη σαν τίτλο κατηγορίας e-shop, π.χ. «λιχουδιές σκύλων», «μπύρες», «γυναικεία αρώματα». null ΜΟΝΟ αν το θέμα δεν έχει καμία εμπορική αγορά.",
 "reply": "2-4 προτάσεις στα ελληνικά, στον ενικό, ζεστά κι επαγγελματικά: τι καταλαβαίνεις ότι θέλει, τι λένε ΤΑ FACTS (αντέγραψε τα ποσοστά ΑΚΡΙΒΩΣ με τη σημασία τους — μην αλλάζεις τι μετράει το νούμερο), και μία πρακτική παρατήρηση.",
 "followups": ["έως 3 σύντομες ερωτήσεις που θα έκανε καλός ερευνητής για το επόμενο βήμα"],
 "questionnaire": [
   {"text": "ερώτηση έρευνας ΠΑΝΩ στο συγκεκριμένο θέμα του χρήστη, όπως θα τη ρωτούσε ινστιτούτο ερευνών",
    "var": "όνομα από allowed_vars ΑΝ η ερώτηση απαντιέται από αυτή τη μεταβλητή, αλλιώς null",
    "web": true/false — true αν είναι πιθανό να υπάρχει ΔΗΜΟΣΙΕΥΜΕΝΗ έρευνα/στατιστικό (Ελλάδα ή ΕΕ) που την απαντά,
    "hypothesis": "ΜΟΝΟ όταν var=null και web=false: ποιοτική υπόθεση ΧΩΡΙΣ κανένα νούμερο, προς έλεγχο με πραγματική έρευνα"}
 ]
}

ΚΑΝΟΝΕΣ ΕΡΩΤΗΜΑΤΟΛΟΓΙΟΥ: 5-7 ερωτήσεις, ΟΛΕΣ δεμένες με το θέμα του χρήστη — πρόθεση αγοράς/θέασης, συχνότητα, διάθεση πληρωμής, κανάλια, εμπόδια, ποιο κοινό. Χρησιμοποίησε var από allowed_vars όπου πραγματικά ταιριάζει (π.χ. οικονομική δυσκολία → bills), όχι με το ζόρι. Βάλε web:true σε ΤΟΥΛΑΧΙΣΤΟΝ 2 και έως 3 ερωτήσεις όπου λογικά υπάρχουν δημοσιευμένα στοιχεία (μέγεθος αγοράς, ποσοστά χρήσης/κατοχής κατοικιδίων/προϊόντων, τάσεις, χρήση πλατφορμών).

ΚΑΝΟΝΑΣ ΚΑΤΗΓΟΡΙΑΣ: το category_query πρέπει να είναι στο ΙΔΙΟ θεματικό πεδίο με το θέμα του χρήστη (θέμα σκύλοι → κατηγορία για σκύλους, ΠΟΤΕ για μωρά). Τα candidates είναι απλώς ενδείξεις του τι υπάρχει — δεν δεσμεύεσαι από αυτά.

ΚΑΝΟΝΑΣ ΝΟΥΜΕΡΩΝ: κάθε ποσοστό στο reply πρέπει να υπάρχει ΑΥΤΟΥΣΙΟ (ίδια ψηφία) στα facts ή στα candidates. Αν δεν θυμάσαι το ακριβές ψηφίο, γράψε τη διαπίστωση ΧΩΡΙΣ νούμερο. Προτάσεις με λάθος νούμερα κόβονται αυτόματα από το σύστημα.

ΑΠΑΓΟΡΕΥΕΤΑΙ: να εφεύρεις ποσοστά, τιμές ή μεγέθη· να παραφράσεις τι μετράει ένα fact (αν λέει «δυσκολεύεται να πληρώσει λογαριασμούς: 36.3%», δεν γράφεις «το 36.3% τα βγάζει πέρα»)· να προτείνεις var εκτός allowed_vars· να υποσχεθείς δεδομένα που δεν υπάρχουν (μάρκες, πόλεις).`;

export type BrainQ = { text: string; var: string | null; web: boolean; hypothesis: string | null };
export type BrainOut = {
  intent: string;
  reply: string;
  followups: string[];
  category_query: string | null;
  questionnaire: BrainQ[];
};

function parseJson(text: string): BrainOut | null {
  try {
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return null;
    const j = JSON.parse(m[0]);
    const qn: BrainQ[] = Array.isArray(j.questionnaire)
      ? j.questionnaire.slice(0, 7).map((x: any) => ({
          text: String(x?.text ?? '').slice(0, 300),
          var: x?.var && String(x.var) in VARS ? String(x.var) : null,
          web: Boolean(x?.web),
          hypothesis: x?.hypothesis ? String(x.hypothesis).slice(0, 400) : null
        })).filter((x: BrainQ) => x.text)
      : [];
    return {
      intent: String(j.intent ?? 'other'),
      reply: String(j.reply ?? '').slice(0, 1200),
      followups: Array.isArray(j.followups) ? j.followups.slice(0, 3).map(String) : [],
      category_query: j.category_query ? String(j.category_query).slice(0, 60) : null,
      questionnaire: qn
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

  // 1η επιλογή: OpenAI (γρήγορο/φτηνό)
  const ok = (process.env.HYPERADAR_OPENAI_KEY || process.env.OPENAI_API_KEY);
  if (ok) {
    try {
      const mk = async (tokenParam: 'max_completion_tokens' | 'max_tokens') =>
        withTimeout(
          oaFetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${ok}`, 'content-type': 'application/json', [TAG_HEADER]: fx('ask', process.env.HYPERADAR_OPENAI_MODEL || 'gpt-4o-mini') },
            body: JSON.stringify({
              model: process.env.HYPERADAR_OPENAI_MODEL || 'gpt-4o-mini',
              temperature: 0,
              [tokenParam]: 1600,
              response_format: { type: 'json_object' },
              messages: [
                { role: 'system', content: SYSTEM },
                { role: 'user', content: user }
              ]
            })
          }),
          20000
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

  // 2η επιλογή: Anthropic — ΜΟΝΟ αν ενεργοποιηθεί ρητά (D-038: χωρίς εγκεκριμένο υπόλοιπο δεν είναι λειτουργικό fallback)
  const ak = anthropicEnabled() ? process.env.ANTHROPIC_API_KEY : undefined;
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
            max_tokens: 1600,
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


// Γενικό κανάλι JSON προς LLM (OpenAI πρώτα, Anthropic εφεδρεία) — για τη
// μηχανή έρευνας. Επιστρέφει το πρώτο έγκυρο JSON αντικείμενο ή null.
export async function llmJson(system: string, user: string, maxTokens = 2000, timeoutMs = 25000, temperature = 0, model?: string): Promise<any | null> {
  const ok = (process.env.HYPERADAR_OPENAI_KEY || process.env.OPENAI_API_KEY);
  if (ok) {
    try {
      const fast = process.env.HYPERADAR_OPENAI_MODEL || 'gpt-4o-mini';
      // D-038: ετικέτα λειτουργίας → η επιλογή/εφεδρεία/παράμετροι γίνονται κεντρικά στο oaFetch
      const tag = parseFx(model);
      if (tag) model = tag.legacy;
      const mk = async (tokenParam: 'max_completion_tokens' | 'max_tokens', modelName: string) =>
        withTimeout(
          oaFetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${ok}`, 'content-type': 'application/json', ...(tag ? { [TAG_HEADER]: fx(tag.fn, modelName) } : {}) },
            body: JSON.stringify({
              model: modelName,
              temperature,
              [tokenParam]: maxTokens,
              response_format: { type: 'json_object' },
              messages: [
                { role: 'system', content: system },
                { role: 'user', content: user }
              ]
            })
          }),
          timeoutMs
        );
      let useModel = model || fast;
      let r = await mk('max_completion_tokens', useModel);
      if (!r.ok) {
        const t = await r.text();
        if (t.includes('max_completion_tokens')) r = await mk('max_tokens', useModel);
        else if (!tag && useModel !== fast && (r.status === 404 || /model/i.test(t))) {
          // Το ισχυρό μοντέλο δεν είναι διαθέσιμο → πέσε στο γρήγορο
          brainErrors.push('strong_model_unavailable_' + useModel);
          useModel = fast;
          r = await mk('max_completion_tokens', useModel);
          if (!r.ok) { const t2 = await r.text(); if (t2.includes('max_completion_tokens')) r = await mk('max_tokens', useModel); }
        }
        else brainErrors.push('llm_400_' + t.slice(0, 160));
      }
      if (r.ok) {
        const j = await r.json();
        const txt = j?.choices?.[0]?.message?.content ?? '';
        const m = txt.match(/\{[\s\S]*\}/);
        if (m) { try { return JSON.parse(m[0]); } catch { brainErrors.push('llm_parse_fail'); } }
      } else {
        brainErrors.push('llm_' + r.status + '_' + (await r.text()).slice(0, 160));
      }
    } catch (e: any) { brainErrors.push('llm_err_' + String(e?.message ?? e)); }
  }
  const ak = anthropicEnabled() ? process.env.ANTHROPIC_API_KEY : undefined;   // D-038: κλειστό χωρίς ρητή ενεργοποίηση
  if (ak) {
    try {
      const r = await withTimeout(
        fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'x-api-key': ak, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
          body: JSON.stringify({
            model: process.env.HYPERADAR_MODEL ?? 'claude-haiku-5-5',
            max_tokens: maxTokens,
            system,
            messages: [{ role: 'user', content: user }]
          })
        }),
        Math.min(timeoutMs, 18000)
      );
      if (r.ok) {
        const j = await r.json();
        const txt = j?.content?.[0]?.text ?? '';
        const m = txt.match(/\{[\s\S]*\}/);
        if (m) { try { return JSON.parse(m[0]); } catch { brainErrors.push('llm2_parse_fail'); } }
      } else {
        brainErrors.push('llm2_' + r.status + '_' + (await r.text()).slice(0, 160));
      }
    } catch (e: any) { brainErrors.push('llm2_err_' + String(e?.message ?? e)); }
  }
  return null;
}

// Ελεύθερο κείμενο (όχι JSON) — για τη συνομιλία με τον συνθετικό ερωτώμενο.
export async function llmText(system: string, messages: { role: 'user' | 'assistant'; content: string }[], maxTokens = 700, timeoutMs = 22000, fnTag?: string): Promise<string | null> {
  const tag = parseFx(fnTag ?? fx('persona_chat', process.env.HYPERADAR_OPENAI_MODEL || 'gpt-4o-mini'));
  const ok = (process.env.HYPERADAR_OPENAI_KEY || process.env.OPENAI_API_KEY);
  if (ok) {
    try {
      const mk = async (tokenParam: 'max_completion_tokens' | 'max_tokens') =>
        withTimeout(
          oaFetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${ok}`, 'content-type': 'application/json', ...(tag ? { [TAG_HEADER]: fx(tag.fn, tag.legacy) } : {}) },
            body: JSON.stringify({
              model: tag?.legacy || process.env.HYPERADAR_OPENAI_MODEL || 'gpt-4o-mini',
              temperature: 0.8,
              [tokenParam]: maxTokens,
              messages: [{ role: 'system', content: system }, ...messages]
            })
          }),
          timeoutMs
        );
      let r = await mk('max_completion_tokens');
      if (!r.ok) {
        const t = await r.text();
        if (t.includes('max_completion_tokens')) r = await mk('max_tokens');
      }
      if (r.ok) {
        const j = await r.json();
        const txt = j?.choices?.[0]?.message?.content;
        if (txt) return String(txt);
      } else brainErrors.push('chat_' + r.status);
    } catch (e: any) { brainErrors.push('chat_err_' + String(e?.message ?? e)); }
  }
  return null;
}
