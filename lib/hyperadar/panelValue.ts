// HYPERADAR 2027 — D-035 Α · Μέτρηση της προστιθέμενης αξίας της ιστορικής βάσης (74.503 προφίλ) έναντι γενικού LLM
// Σχέδιο (τυφλό): ίδιες ερωτήσεις, 3 «βραχίονες» — (α) Hyperadar πλήρες · (β) Hyperadar ΧΩΡΙΣ πάνελ · (γ) σκέτο γενικό LLM —
// σύγκριση με ΠΡΑΓΜΑΤΙΚΕΣ έρευνες που το σύστημα δεν είδε (admin «as_of» + «web_exclude»). Εδώ ΜΟΝΟ η βαθμολόγηση
// (καθαρός κώδικας)· η συλλογή απαντήσεων χρειάζεται εγκεκριμένο προϋπολογισμό. Το αποτέλεσμα δημοσιεύεται ΟΠΩΣ βγει.
export type Truth = { id: string; dist: number[] };                // πραγματική κατανομή (%)
export type Arm = 'full' | 'no_panel' | 'plain_llm';
export type Pred = { id: string; arm: Arm; dist: number[] };
const norm = (v: number[]) => { const s = v.reduce((a, b) => a + b, 0) || 1; return v.map((x) => (x / s) * 100); };
const mae = (a: number[], b: number[]) => a.reduce((s, x, i) => s + Math.abs(x - (b[i] ?? 0)), 0) / a.length;
const top = (v: number[]) => v.indexOf(Math.max(...v));
function spearman(a: number[], b: number[]) {
  const rk = (v: number[]) => { const o = v.map((x, i) => [x, i]).sort((p, q) => q[0] - p[0]); const r = new Array(v.length); o.forEach(([, i], k) => (r[i] = k)); return r; };
  const ra = rk(a), rb = rk(b), n = a.length; if (n < 2) return 1;
  return 1 - (6 * ra.reduce((s: number, x: number, i: number) => s + (x - rb[i]) ** 2, 0)) / (n * (n * n - 1));
}
export function panelValue(truth: Truth[], preds: Pred[]) {
  const arms: Arm[] = ['full', 'no_panel', 'plain_llm'];
  const by = Object.fromEntries(arms.map((arm) => {
    const rows = truth.map((t) => { const p = preds.find((x) => x.id === t.id && x.arm === arm); if (!p) return null; const T = norm(t.dist), P = norm(p.dist); return { mae: mae(T, P), top: top(T) === top(P) ? 1 : 0, rho: spearman(T, P) }; }).filter(Boolean) as { mae: number; top: number; rho: number }[];
    const avg = (k: 'mae' | 'top' | 'rho') => rows.length ? Math.round((rows.reduce((s, r) => s + r[k], 0) / rows.length) * 100) / 100 : null;
    return [arm, { n: rows.length, mae_points: avg('mae'), top_choice_hit: avg('top'), rank_corr: avg('rho') }];
  })) as Record<Arm, { n: number; mae_points: number | null; top_choice_hit: number | null; rank_corr: number | null }>;
  const gain = (x: Arm) => (by.full.mae_points != null && by[x].mae_points != null ? Math.round((by[x].mae_points! - by.full.mae_points!) * 100) / 100 : null);
  return { arms: by, panel_gain_points: gain('no_panel'), vs_plain_llm_points: gain('plain_llm'),
    reading: 'Θετικό «κέρδος» = λιγότερο σφάλμα (σε ποσοστιαίες μονάδες) με την ιστορική βάση. Μικρό δείγμα ερευνών → κατευθυντικό αποτέλεσμα.' };
}
