// HYPERADAR 2027 — Εξαγωγή ΚΕΙΜΕΝΟΥ από PDF / Word (.docx) / Excel (.xlsx) για τα εταιρικά δεδομένα (απόφαση ιδιοκτήτη 7/12)
// • Μόνο στον server · το πρωτότυπο αρχείο ΔΕΝ αποθηκεύεται (μένει μόνο το καθαρό κείμενο σε κομμάτια, όπως στα .txt/.csv)
// • Word/Excel: τα αρχεία είναι ZIP με XML → ανάγνωση χωρίς εξωτερικές βιβλιοθήκες (zlib του Node)
// • PDF: unpdf (pdf.js για serverless) · σαρωμένα PDF (εικόνες) δεν έχουν κείμενο → «empty» (χωρίς OCR)
// • Προστασία: όριο αποσυμπιεσμένου μεγέθους (zip bomb), όριο φύλλων/γραμμών, όχι μακροεντολές (.docm/.xlsm απορρίπτονται)
import { inflateRawSync } from 'node:zlib';

const MAX_UNZIPPED = 40 * 1048576;      // 40 MB συνολικά αποσυμπιεσμένα
const MAX_ENTRY = 25 * 1048576;

type Entry = { name: string; method: number; csize: number; usize: number; offset: number };
export function zipEntries(buf: Buffer): Entry[] {
  // End of central directory (μέσα στα τελευταία 64 KB)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not_zip');
  const n = buf.readUInt16LE(eocd + 10), cdOff = buf.readUInt32LE(eocd + 16);
  const out: Entry[] = []; let p = cdOff;
  for (let k = 0; k < n && k < 5000; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad_zip');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), offset = buf.readUInt32LE(p + 42);
    out.push({ name: buf.toString('utf8', p + 46, p + 46 + nl), method, csize, usize, offset });
    p += 46 + nl + xl + cl;
  }
  return out;
}
export function zipRead(buf: Buffer, e: Entry): string {
  if (e.usize > MAX_ENTRY) throw new Error('too_large');
  const h = e.offset;
  if (buf.readUInt32LE(h) !== 0x04034b50) throw new Error('bad_zip');
  const start = h + 30 + buf.readUInt16LE(h + 26) + buf.readUInt16LE(h + 28);
  const data = buf.subarray(start, start + e.csize);
  const raw = e.method === 0 ? data : e.method === 8 ? inflateRawSync(data, { maxOutputLength: MAX_ENTRY }) : null;
  if (!raw) throw new Error('unsupported_compression');
  return raw.toString('utf8');
}
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');

export function docxText(buf: Buffer): string {
  const es = zipEntries(buf);
  if (es.reduce((a, e) => a + e.usize, 0) > MAX_UNZIPPED) throw new Error('too_large');
  if (es.some((e) => /vbaProject\.bin$/i.test(e.name))) throw new Error('macros');
  const parts = es.filter((e) => /^word\/(document|header\d*|footer\d*|footnotes)\.xml$/.test(e.name)).sort((a, b) => (a.name === 'word/document.xml' ? -1 : b.name === 'word/document.xml' ? 1 : 0));
  const out: string[] = [];
  for (const e of parts) {
    const xml = zipRead(buf, e);
    for (const p of xml.split(/<\/w:p>/)) {
      const t = Array.from(p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>/g)).map((m) => (m[1] != null ? unesc(m[1]) : '\t')).join('');
      if (t.trim()) out.push(t);
    }
  }
  return out.join('\n');
}
export function xlsxText(buf: Buffer, o: { maxRows?: number; maxSheets?: number } = {}): string {
  const es = zipEntries(buf);
  if (es.reduce((a, e) => a + e.usize, 0) > MAX_UNZIPPED) throw new Error('too_large');
  if (es.some((e) => /vbaProject\.bin$/i.test(e.name))) throw new Error('macros');
  const get = (n: string) => { const e = es.find((x) => x.name === n); return e ? zipRead(buf, e) : ''; };
  const shared = Array.from(get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)).map((m) => Array.from(m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)).map((x) => unesc(x[1])).join(''));
  const wb = get('xl/workbook.xml');
  const names = Array.from(wb.matchAll(/<sheet\b[^>]*name="([^"]*)"/g)).map((m) => unesc(m[1]));
  const sheets = es.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name)).sort((a, b) => Number(a.name.match(/\d+/)![0]) - Number(b.name.match(/\d+/)![0])).slice(0, o.maxSheets ?? 10);
  const col = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  const out: string[] = [];
  sheets.forEach((s, si) => {
    out.push(`# ${names[si] ?? 'Φύλλο ' + (si + 1)}`);
    const xml = zipRead(buf, s); let rows = 0;
    for (const r of Array.from(xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g))) {
      if (++rows > (o.maxRows ?? 2000)) { out.push('… (περικοπή)'); break; }
      const cells: string[] = [];
      for (const c of Array.from(r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g))) {
        const attrs = c[1]; const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1]; const t = /t="(\w+)"/.exec(attrs)?.[1];
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? '')?.[1]; const is = /<is>[\s\S]*?<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/.exec(c[2] ?? '')?.[1];
        const val = t === 's' ? shared[Number(v)] ?? '' : t === 'inlineStr' ? unesc(is ?? '') : v != null ? unesc(v) : '';
        const i = ref ? col(ref) : cells.length; while (cells.length < i) cells.push(''); cells[i] = val.includes(',') || val.includes('"') ? `"${val.replace(/"/g, '""')}"` : val;
      }
      if (cells.some((x) => x !== '')) out.push(cells.join(','));
    }
  });
  return out.join('\n');
}
export async function pdfText(buf: Buffer): Promise<string> {
  // @ts-ignore — ESM πακέτο· οι τύποι του δεν λύνονται με το moduleResolution του έργου
  const { extractText, getDocumentProxy }: any = await import('unpdf');
  const doc = await getDocumentProxy(new Uint8Array(buf));
  if (doc.numPages > 300) throw new Error('too_many_pages');
  const { text } = await extractText(doc, { mergePages: true });
  return String(text ?? '');
}
export type OfficeKind = 'pdf' | 'docx' | 'xlsx';
export function officeKind(name: string): OfficeKind | null {
  const n = name.toLowerCase();
  return n.endsWith('.pdf') ? 'pdf' : n.endsWith('.docx') ? 'docx' : n.endsWith('.xlsx') ? 'xlsx' : null;
}
export async function extractOffice(name: string, buf: Buffer): Promise<{ ok: true; kind: OfficeKind; text: string } | { ok: false; error: string }> {
  const k = officeKind(name);
  if (!k) return { ok: false, error: /\.(docm|xlsm|doc|xls|ppt|pptx)$/i.test(name) ? 'kind_not_supported' : 'kind_not_supported' };
  try {
    const text = k === 'pdf' ? await pdfText(buf) : k === 'docx' ? docxText(buf) : xlsxText(buf);
    return text.trim() ? { ok: true, kind: k, text } : { ok: false, error: 'empty' };
  } catch (e: any) { return { ok: false, error: ['macros', 'too_large', 'too_many_pages'].includes(e?.message) ? e.message : 'unreadable' }; }
}
