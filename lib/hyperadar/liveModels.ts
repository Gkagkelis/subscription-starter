// HYPERADAR (live) — Μετάβαση στα νέα μοντέλα OpenAI πριν την απόσυρση της 14/1/2027 (D-038 · σχέδιο μετάβασης live)
// ΚΛΕΙΣΤΟ από προεπιλογή: με HYPERADAR_LIVE_MODELS_2027 ≠ 1 ΚΑΜΙΑ αλλαγή — κάθε κλήση φεύγει ακριβώς όπως σήμερα.
// Με =1: ΚΑΘΕ κλήση OpenAI του Hyperadar (περνούν ΟΛΕΣ από το meter.oaFetch — και όσες έχουν «καρφωμένο» μοντέλο στον κώδικα)
//   1) αλλάζει μοντέλο με τον πίνακα LIVE_MAP (ή HYPERADAR_LIVE_MODEL_MAP σε JSON)
//   2) προσαρμόζει τις παραμέτρους για GPT-6: reasoning effort · temperature ΜΟΝΟ με effort none · περιθώριο tokens για το reasoning
// Επαναφορά: HYPERADAR_LIVE_MODELS_2027=0 (άμεσα, χωρίς νέο κώδικα — ισχύει μόνο όσο τα παλιά μοντέλα δεν έχουν αποσυρθεί).
// Πίνακας από την αξιολόγηση 8/12/2026 (QA_TEST_MATRIX §15): εκτιμήσεις/γρήγορα → luna · σχεδιασμός/QC/«Συμβουλή»/Personas → sol.
type Effort = 'none' | 'low' | 'medium';
export const LIVE_MAP: Record<string, { to: string; effort: Effort }> = {
  'gpt-4o-mini': { to: 'gpt-6-luna', effort: 'none' },
  'gpt-4.1-mini': { to: 'gpt-6-luna', effort: 'low' },     // εκτιμήσεις: 3 σετ αναφοράς πάνελ — luna low 7,2 μον. vs σήμερα 15,6
  'gpt-4.1': { to: 'gpt-6.2-sol', effort: 'low' },
  'gpt-4o': { to: 'gpt-6.2-sol', effort: 'low' }
};
const NO_NONE = ['gpt-6.2-sol', 'gpt-6.2-astra'];
const HEAD: Record<Effort, number> = { none: 0, low: 1500, medium: 4000 };
export const liveModelsOn = () => process.env.HYPERADAR_LIVE_MODELS_2027 === '1';
function table(): Record<string, { to: string; effort: Effort }> {
  try { const j = JSON.parse(process.env.HYPERADAR_LIVE_MODEL_MAP || '{}'); const t = { ...LIVE_MAP };
    for (const [k, v] of Object.entries(j)) if (v && typeof (v as any).to === 'string' && ['none', 'low', 'medium'].includes((v as any).effort)) t[k] = v as any;
    return t; } catch { return LIVE_MAP; }
}
// Επιστρέφει το νέο σώμα (ή το ίδιο αν δεν αφορά). Δεν αγγίζει εικόνες.
export function liveAdapt(url: string, body: string | undefined): string | undefined {
  if (!liveModelsOn() || typeof body !== 'string' || /\/images\//.test(url)) return body;
  let b: any; try { b = JSON.parse(body); } catch { return body; }
  const m = table()[b?.model]; if (!m) return body;
  const eff: Effort = m.effort === 'none' && NO_NONE.includes(m.to) ? 'low' : m.effort;
  const resp = /\/responses/.test(url);
  const ask = Number(b.max_completion_tokens ?? b.max_tokens ?? b.max_output_tokens ?? 0);
  b.model = m.to; delete b.max_tokens; delete b.top_p;
  if (eff !== 'none') delete b.temperature;
  if (resp) { b.reasoning = { effort: eff }; if (ask) b.max_output_tokens = ask + HEAD[eff]; delete b.max_completion_tokens; }
  else { b.reasoning_effort = eff; if (ask) b.max_completion_tokens = ask + HEAD[eff]; }
  return JSON.stringify(b);
}
