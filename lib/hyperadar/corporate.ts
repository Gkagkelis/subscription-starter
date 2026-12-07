// HYPERADAR 2027 — Φάση 4 · Εταιρικά δεδομένα & εταιρική μνήμη (Business/Enterprise · SPEC §28)
// Εισαγωγή: μόνο κείμενο/CSV/Markdown/JSON (το πρωτότυπο ΔΕΝ αποθηκεύεται) · όρια μεγέθους (ΠΡΟΤΑΣΗ — βλ. CORPORATE_LIMITS_PROPOSAL)
// · αφαίρεση γραμμών που μοιάζουν με «εντολές προς AI» (prompt injection) ΠΡΙΝ αποθηκευτούν · κάθε χρήση σημειώνεται «μη επαληθευμένα».
import { createHash } from 'node:crypto';
import { INJECTION } from './intelligence';
import type { Db } from './ledger';

// ΠΡΟΤΑΣΗ προς τον ιδιοκτήτη (D-036: «προτάσεις πριν οριστικοποιηθούν») — ρυθμίζεται από hyperadar_settings 'corporate_limits'
// 4 MB/αρχείο: το Vercel δέχεται έως 4,5 MB ανά αίτημα· μεγαλύτερα αρχεία θα χρειαστούν απευθείας ανέβασμα σε Storage (επόμενο βήμα)
// ΕΓΚΡΙΘΗΚΑΝ (ιδιοκτήτης 7/12, D-041): 4 MB/αρχείο · 50 αρχεία/χώρο · 100 MB συνολικά — ρυθμίζονται από hyperadar_settings 'corporate_limits'
export const CORPORATE_LIMITS = { max_file_mb: 4, max_files: 50, max_total_mb: 100, kinds: ['text', 'csv', 'markdown', 'json', 'pdf', 'docx', 'xlsx'] as const, status: 'approved' };
export const CORPORATE_LIMITS_PROPOSAL = CORPORATE_LIMITS;   // συμβατότητα με Φάση 4
export type CorpKind = 'text' | 'csv' | 'markdown' | 'json' | 'pdf' | 'docx' | 'xlsx';
export const CHUNK_CHARS = 1500;

export function kindOf(name: string, mime?: string | null): CorpKind | null {
  const n = name.toLowerCase();
  if (n.endsWith('.csv') || mime === 'text/csv') return 'csv';
  if (n.endsWith('.md')) return 'markdown';
  if (n.endsWith('.json') || mime === 'application/json') return 'json';
  if (n.endsWith('.txt') || mime === 'text/plain') return 'text';
  if (n.endsWith('.pdf')) return 'pdf';
  if (n.endsWith('.docx')) return 'docx';
  if (n.endsWith('.xlsx')) return 'xlsx';
  return null;                                     // .doc/.xls (παλιά), .docm/.xlsm (μακροεντολές), εικόνες: όχι
}
// Καθαρισμός + κομμάτια: αφαιρεί χαρακτήρες ελέγχου, γραμμές-εντολές προς AI, κρατά έως ~CHUNK_CHARS ανά κομμάτι
export function prepare(text: string): { chunks: string[]; flagged: number; lines: number } {
  const clean = String(text ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
  let flagged = 0; const kept: string[] = [];
  for (const l of lines) { if (INJECTION.test(l)) { flagged++; continue; } kept.push(l.slice(0, 2000)); }
  const chunks: string[] = []; let cur = '';
  for (const l of kept) { if (cur && cur.length + l.length + 1 > CHUNK_CHARS) { chunks.push(cur); cur = ''; } cur = cur ? cur + '\n' + l : l; }
  if (cur) chunks.push(cur);
  return { chunks: chunks.slice(0, 2000), flagged, lines: lines.length };
}
const OFFICE: CorpKind[] = ['pdf', 'docx', 'xlsx'];
export async function addDocument(db: Db, o: { ws: string; by: string; name: string; text: string; bytes: number; mime?: string | null; limits?: Partial<typeof CORPORATE_LIMITS>; extracted?: boolean }) {
  const L = { ...CORPORATE_LIMITS, ...(o.limits ?? {}) };
  const kind = kindOf(o.name, o.mime);
  // PDF/Word/Excel ΜΟΝΟ μέσω addFile (εξαγωγή στον server) — ποτέ «κείμενο» που ισχυρίζεται ότι είναι PDF
  if (!kind || (OFFICE.includes(kind) && !o.extracted)) return { ok: false, error: 'kind_not_supported' };
  if (o.bytes <= 0 || o.bytes > L.max_file_mb * 1048576) return { ok: false, error: 'file_too_large', limit_mb: L.max_file_mb };
  const p = prepare(o.text);
  if (!p.chunks.length) return { ok: false, error: 'empty' };
  const sha = createHash('sha256').update(o.text).digest('hex');
  return db.fn<any>('hyperadar_corporate_add', { p_ws: o.ws, p_by: o.by, p_name: o.name.slice(0, 160), p_kind: kind, p_bytes: o.bytes, p_sha: sha, p_chunks: p.chunks, p_flagged: p.flagged, p_max_files: L.max_files, p_max_total_bytes: L.max_total_mb * 1048576 });
}
// PDF / Word / Excel: εξαγωγή κειμένου στον server → ίδια ροή (το πρωτότυπο δεν κρατιέται). Έλεγχος μεγέθους ΠΡΙΝ την ανάγνωση.
export async function addFile(db: Db, o: { ws: string; by: string; name: string; buf: Buffer; mime?: string | null; limits?: Partial<typeof CORPORATE_LIMITS> }) {
  const L = { ...CORPORATE_LIMITS, ...(o.limits ?? {}) };
  if (o.buf.length <= 0 || o.buf.length > L.max_file_mb * 1048576) return { ok: false, error: 'file_too_large', limit_mb: L.max_file_mb };
  const kind = kindOf(o.name, o.mime);
  if (!kind) return { ok: false, error: 'kind_not_supported' };
  let text: string;
  if (kind === 'pdf' || kind === 'docx' || kind === 'xlsx') {
    const { extractOffice } = await import('./officeText');
    const x = await extractOffice(o.name, o.buf);
    if (!x.ok) return { ok: false, error: x.error };
    text = x.text;
  } else text = o.buf.toString('utf8');
  return addDocument(db, { ws: o.ws, by: o.by, name: o.name, text, bytes: o.buf.length, mime: o.mime, limits: o.limits, extracted: kind === 'pdf' || kind === 'docx' || kind === 'xlsx' });
}
// Εταιρική μνήμη → κομμάτια για το Strategic Intelligence (ίδιο σχήμα με την «corporate» είσοδο της Φάσης 3)
export async function memoryFor(db: Db, o: { ws: string; user: string; query: string; limit?: number }) {
  const r = await db.fn<any>('hyperadar_memory_search', { p_ws: o.ws, p_user: o.user, p_query: o.query, p_limit: o.limit ?? 6 });
  if (!r?.ok) return { ok: false as const, error: r?.error ?? 'error' };
  const corporate = (r.docs ?? []).map((x: any) => ({ name: `${x.name} (απόσπασμα ${x.idx})`, text: String(x.text) }));
  return { ok: true as const, corporate, studies: (r.studies ?? []).map((s: any) => s.study as string), raw: r };
}
export const CORP_ERR: Record<string, string> = {
  kind_not_supported: 'Δεκτά αρχεία: PDF, Word (.docx), Excel (.xlsx), .txt, .csv, .md, .json. Αρχεία με μακροεντολές δεν γίνονται δεκτά.', unreadable: 'Το αρχείο δεν διαβάστηκε (κατεστραμμένο ή με κωδικό).', macros: 'Αρχεία με μακροεντολές δεν γίνονται δεκτά.', too_large: 'Το αρχείο είναι πολύ μεγάλο μετά την αποσυμπίεση.', too_many_pages: 'Το PDF έχει πάνω από 300 σελίδες.', file_too_large: 'Το αρχείο είναι μεγαλύτερο από το όριο.',
  too_many_files: 'Συμπληρώθηκε ο μέγιστος αριθμός αρχείων του χώρου.', storage_full: 'Συμπληρώθηκε ο χώρος εταιρικών δεδομένων.', empty: 'Το αρχείο δεν έχει αναγνώσιμο κείμενο (π.χ. σαρωμένο PDF χωρίς κείμενο).', forbidden: 'Μόνο ο κάτοχος ή διαχειριστής ανεβάζει εταιρικά δεδομένα.'
};
