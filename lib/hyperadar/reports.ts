// HYPERADAR 2027 — Φάση 4 · Εταιρικές αναφορές (Business/Enterprise): Executive report & White-label
// Από τα ΑΠΟΘΗΚΕΥΜΕΝΑ αποτελέσματα + Insights (καμία νέα κλήση AI). Εκτυπώσιμο HTML (→ PDF από τον browser).
// White-label: το λογότυπο/όνομα του πελάτη αντικαθιστά το Hyperadar, ΑΛΛΑ η σήμανση «προσομοίωση», η μεθοδολογία,
// οι πηγές και οι περιορισμοί ΔΕΝ αφαιρούνται ποτέ (SPEC: πάντα σήμανση προσομοίωσης).
const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
const pct = (v: any) => (typeof v === 'number' ? `${String(v).replace('.', ',')}%` : '');
export const SIMULATION_NOTICE = 'Συνθετική έρευνα (προσομοίωση) βασισμένη σε ιστορικά δεδομένα ερευνών, επίσημα στατιστικά και μοντέλο εκτίμησης — δεν είναι μέτρηση με πραγματικούς ερωτώμενους.';

export type ReportOpts = { kind: 'executive' | 'white_label'; brand?: { name?: string | null; logo_url?: string | null; color?: string | null } | null; now?: string };
export function buildReport(study: { title?: string | null; brief?: string | null; results: any; insights?: any; completed_at?: string | null }, o: ReportOpts): string {
  const R = study.results ?? {}; const rs: any[] = R.results ?? [];
  const brand = o.kind === 'white_label' && o.brand?.name ? o.brand : { name: 'Hyperadar', logo_url: null, color: '#141413' };
  const color = /^#[0-9a-f]{6}$/i.test(String(brand.color ?? '')) ? brand.color : '#141413';
  const logo = brand.logo_url && /^https:\/\/[^\s"']+$/.test(brand.logo_url) ? `<img src="${esc(brand.logo_url)}" alt="" style="height:36px">` : `<b>${esc(brand.name)}</b>`;
  const ins = study.insights ?? null;
  const lines = (x: any): string[] => (Array.isArray(x) ? x.map((c: any) => (typeof c === 'string' ? c : c?.text ?? c?.t ?? '')).filter(Boolean) : []);
  const summary = [...lines(ins?.answer ? [ins.answer] : []), ...lines(ins?.findings)].slice(0, 6);
  const kpis = rs.map((r, i) => ({ q: `Q${i + 1}`, text: r?.text, kind: r?.kind, k: r?.kpi })).filter((x) => x.k && x.kind !== 'hypothesis').slice(0, 12);
  const src = R.sources ?? null;
  const conf = R.confidence_label ? `Επίπεδο τεκμηρίωσης: <b>${esc(R.confidence_label)}</b>` : '';
  return `<!DOCTYPE html><html lang="el"><head><meta charset="utf-8"><title>${esc(study.title ?? 'Έρευνα')}</title>
<style>body{font-family:Arial,sans-serif;color:#1F1E1B;max-width:820px;margin:32px auto;padding:0 24px;line-height:1.5}h1{font-size:26px;margin:18px 0 4px}h2{font-size:17px;border-bottom:2px solid ${color};padding-bottom:4px;margin-top:28px}
.note{background:#F4F1EA;border-left:4px solid ${color};padding:10px 14px;font-size:13px}table{width:100%;border-collapse:collapse;font-size:13px}td,th{border-bottom:1px solid #E8E3D9;padding:6px 4px;text-align:left;vertical-align:top}.muted{color:#6B675F;font-size:12px}@media print{.noprint{display:none}}</style></head><body>
<header style="display:flex;justify-content:space-between;align-items:center">${logo}<span class="muted">${o.kind === 'executive' ? 'Executive report' : 'Αναφορά'} · ${esc((study.completed_at ?? o.now ?? new Date().toISOString()).slice(0, 10))}</span></header>
<h1>${esc(study.title ?? 'Έρευνα')}</h1><p class="muted">${esc(String(study.brief ?? '').slice(0, 400))}</p>
<p class="note">⚠ ${esc(SIMULATION_NOTICE)} ${conf}</p>
${summary.length ? `<h2>Σύνοψη για τη διοίκηση</h2><ul>${summary.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
<h2>Βασικοί αριθμοί</h2><table><tr><th>Ερώτηση</th><th>Δείκτης</th><th>Τιμή</th><th>Προέλευση</th></tr>
${kpis.map((x) => `<tr><td>${x.q}. ${esc(x.text)}</td><td>${esc(x.k.label)}${x.k.note ? ` — ${esc(x.k.note)}` : ''}</td><td><b>${pct(x.k.value) || esc(x.k.value)}</b></td><td>${x.kind === 'measured' ? 'Μετρημένο' : 'Εκτίμηση'}</td></tr>`).join('')}</table>
<h2>Μεθοδολογία, πηγές και περιορισμοί</h2>
<p>${R.single_source?.from === 'microdata' ? `Όλοι οι αριθμοί υπολογίζονται από τα ίδια ${esc(R.single_source.n)} συνθετικά προφίλ της έρευνας (χωρίς στάθμιση).` : 'Χωρίς στάθμιση.'}</p>
${src ? `${(src.named ?? []).map((n: any) => `<p class="muted"><b>${esc(n.org)}</b> — ${esc(n.title)}${n.year ? ` (${esc(n.year)})` : ''} · <a href="${esc(n.url)}">${esc(n.dataset)}</a> · ${esc(n.role_label)}${n.notice ? ` · ${esc(n.notice)}` : ''}</p>`).join('')}
${(src.categories ?? []).map((c: any) => `<p class="muted">${esc(c.label)}: ${esc(c.questions.join(', '))}</p>`).join('')}` : ''}
<p class="muted">Οι ερωτήσεις χωρίς επαρκή στοιχεία εμφανίζονται ως υποθέσεις χωρίς αριθμούς. Τα αποτελέσματα είναι κατευθυντικά και συνιστάται επιβεβαίωση με πραγματική έρευνα πεδίου πριν από σημαντικές αποφάσεις.</p>
${o.kind === 'white_label' ? '<p class="muted">Παράχθηκε με την τεχνολογία προσομοίωσης έρευνας Hyperadar.</p>' : ''}
<p class="noprint muted">Για PDF: Εκτύπωση → Αποθήκευση ως PDF.</p></body></html>`;
}
