// HYPERADAR 2027 — «Είμαστε στο ζωντανό site;» (Final Release Preparation, 8/12/2026)
// ΕΥΡΗΜΑ: το hyperadar.eu ΔΕΝ είναι Vercel «production». Είναι domain του branch gsrl-build, άρα τρέχει με VERCEL_ENV=preview.
// Γι' αυτό ο έλεγχος VERCEL_ENV === 'production' ΔΕΝ αρκεί για να κλείσει ενδεικτικά δεδομένα, πάγκους αξιολόγησης ή σελίδες χωρίς flag.
// Ζωντανό = οποιοδήποτε από: Vercel production · branch του live (gsrl-build, main) · ρητό HYPERADAR_LIVE=1 · host hyperadar.eu.
// Αποτυγχάνει προς την ΑΣΦΑΛΗ πλευρά: αν υπάρχει αμφιβολία για το host, αρκεί ένα από τα υπόλοιπα.
export const LIVE_BRANCHES = ['gsrl-build', 'main'];

export function isLiveHost(host?: string | null): boolean {
  const h = (host || '').toLowerCase().split(':')[0];
  return h === 'hyperadar.eu' || h.endsWith('.hyperadar.eu');
}

export function isLive(host?: string | null): boolean {
  if (process.env.VERCEL_ENV === 'production') return true;
  if (process.env.HYPERADAR_LIVE === '1') return true;
  if (LIVE_BRANCHES.includes(process.env.VERCEL_GIT_COMMIT_REF || '')) return true;
  return isLiveHost(host);
}
