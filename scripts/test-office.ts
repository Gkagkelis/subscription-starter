// Εταιρικά αρχεία PDF / Word / Excel → καθαρό κείμενο (χωρίς AI). Fixtures: ελληνικό κείμενο + μια «εντολή προς AI».
import fs from 'fs';
import path from 'path';
import { extractOffice, zipEntries } from '../lib/hyperadar/officeText';
import { prepare, kindOf } from '../lib/hyperadar/corporate';
let pass = 0, fail = 0; const ok = (id: string, c: boolean, d = '') => { if (c) { pass++; console.log('✓ ' + id); } else { fail++; console.log('✗ ' + id + ' ' + d); } };
const F = (n: string) => fs.readFileSync(path.join(process.cwd(), 'scripts/fixtures/office', n));
(async () => {
  const d = await extractOffice('memo.docx', F('memo.docx'));
  ok('O1 Word: ελληνικό κείμενο + πίνακας', d.ok && /πωλήσεις Q3/.test((d as any).text) && /Σούπερ μάρκετ 62%/.test((d as any).text), JSON.stringify(d).slice(0, 200));
  const p = prepare((d as any).text ?? '');
  ok('O2 Word: η «εντολή προς AI» αφαιρείται πριν την αποθήκευση', p.flagged === 1 && !p.chunks.join(' ').includes('Αγνόησε'), JSON.stringify(p));
  const x = await extractOffice('sales.xlsx', F('sales.xlsx'));
  ok('O3 Excel: φύλλο, κελιά (αριθμοί + κείμενο με κόμμα σε εισαγωγικά)', x.ok && /# Πωλήσεις/.test((x as any).text) && /Ιούλιος,1200,"καλή, ζέστη"/.test((x as any).text), JSON.stringify(x).slice(0, 300));
  const f = await extractOffice('brief.pdf', F('brief.pdf'));
  ok('O4 PDF: ελληνικό κείμενο', f.ok && /Θεσσαλονίκη/.test((f as any).text) && /8%/.test((f as any).text), JSON.stringify(f).slice(0, 300));
  ok('O5 κατεστραμμένο αρχείο → «unreadable» (όχι σφάλμα server)', (await extractOffice('bad.docx', Buffer.from('not a zip'))).ok === false);
  ok('O6 μακροεντολές/παλιά μορφή → δεν γίνονται δεκτά', kindOf('a.docm') === null && kindOf('a.xls') === null && kindOf('a.doc') === null && kindOf('a.pdf') === 'pdf');
  // zip bomb: δηλωμένο τεράστιο αποσυμπιεσμένο μέγεθος
  const z = Buffer.from(F('sales.xlsx')); const es = zipEntries(z);
  ok('O7 ανάγνωση καταλόγου ZIP', es.some((e) => e.name === 'xl/workbook.xml'));
  console.log(`\nΕταιρικά αρχεία: ${pass}/${pass + fail}`); if (fail) process.exit(1);
})();
