// HYPERADAR 2027 — Φάση 4 · Εταιρικά δεδομένα & εταιρική μνήμη (Business/Enterprise · SPEC §28)
// Εισαγωγή: μόνο κείμενο/CSV/Markdown/JSON (το πρωτότυπο ΔΕΝ αποθηκεύεται) · όρια μεγέθους (ΠΡΟΤΑΣΗ — βλ. CORPORATE_LIMITS_PROPOSAL)
// · αφαίρεση γραμμών που μοιάζουν με «εντολές προς AI» (prompt injection) ΠΡΙΝ αποθηκευτούν · κάθε χρήση σημειώνεται «μη επαληθευμένα».
import { createHash } from 'node:crypto';
import { INJECTION } from './intelligence';
import type { Db } from './ledger';

// ΠΡΟΤΑΣΗ προς τον ιδιοκτήτη (D-036: «προτάσεις πριν οριστικοποιηθούν») — ρυθμίζεται από hyperadar_settings 'corporate_limits'
// 4 MB/αρχείο: το Vercel δέχεται έως 4,5 MB ανά αίτημα· μεγαλύτερα αρχεία θα χρειαστούν απευθείας ανέβασμα σε Storage (επόμενο βήμα)
export const CORPORATE_LIMITS_PROPOSAL = { max_file_mb: 4, max_files: 50, max_total_mb: 100, kinds: ['text', 'csv', 'markdown', 'json'] as const, status: 'proposal' };
export type CorpKind = 'text' | 'csv' | 'markdown' | 'json';
export const CHUNK_CHARS = 1500;

export function kindOf(name: string, mime?: string | null): CorpKind | null {
  const n = name.toLowerCase();
  if (n.endsWith('.csv') || mime === 'text/csv') return 'csv';
  if (n.endsWith('.md')) return 'markdown';
  if (n.endsWith('.json') || mime === 'application/json') return 'json';
  if (n.endsWith('.txt') || mime === 'text/plain') return 'text';
  return null;                                     // PDF/Word/Excel: επόμενο βήμα (εξαγωγή κειμένου στον server)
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
export async function addDocument(db: Db, o: { ws: string; by: string; name: string; text: string; bytes: number; mime?: string | null; limits?: Partial<typeof CORPORATE_LIMITS_PROPOSAL> }) {
  const L = { ...CORPORATE_LIMITS_PROPOSAL, ...(o.limits ?? {}) };
  const kind = kindOf(o.name, o.mime);
  if (!kind) return { ok: false, error: 'kind_not_supported' };
  if (o.bytes <= 0 || o.bytes > L.max_file_mb * 1048576) return { ok: false, error: 'file_too_large', limit_mb: L.max_file_mb };
  const p = prepare(o.text);
  if (!p.chunks.length) return { ok: false, error: 'empty' };
  const sha = createHash('sha256').update(o.text).digest('hex');
  return db.fn<any>('hyperadar_corporate_add', { p_ws: o.ws, p_by: o.by, p_name: o.name.slice(0, 160), p_kind: kind, p_bytes: o.bytes, p_sha: sha, p_chunks: p.chunks, p_flagged: p.flagged, p_max_files: L.max_files, p_max_total_bytes: L.max_total_mb * 1048576 });
}
// Εταιρική μνήμη → κομμάτια για το Strategic Intelligence (ίδιο σχήμα με την «corporate» είσοδο της Φάσης 3)
export async function memoryFor(db: Db, o: { ws: string; user: string; query: string; limit?: number }) {
  const r = await db.fn<any>('hyperadar_memory_search', { p_ws: o.ws, p_user: o.user, p_query: o.query, p_limit: o.limit ?? 6 });
  if (!r?.ok) return { ok: false as const, error: r?.error ?? 'error' };
  const corporate = (r.docs ?? []).map((x: any) => ({ name: `${x.name} (απόσπασμα ${x.idx})`, text: String(x.text) }));
  return { ok: true as const, corporate, studies: (r.studies ?? []).map((s: any) => s.study as string), raw: r };
}
export const CORP_ERR: Record<string, string> = {
  kind_not_supported: 'Δεκτά αρχεία: .txt, .csv, .md, .json (PDF/Word/Excel σε επόμενο βήμα).', file_too_large: 'Το αρχείο είναι μεγαλύτερο από το όριο.',
  too_many_files: 'Συμπληρώθηκε ο μέγιστος αριθμός αρχείων του χώρου.', storage_full: 'Συμπληρώθηκε ο χώρος εταιρικών δεδομένων.', empty: 'Το αρχείο δεν έχει κείμενο.', forbidden: 'Μόνο ο κάτοχος ή διαχειριστής ανεβάζει εταιρικά δεδομένα.'
};
