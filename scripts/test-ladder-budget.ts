// HYPERADAR 2027 (D-015) — όριο ΝΕΩΝ αναζητήσεων στη σκάλα αναζήτησης. ΚΑΜΙΑ πραγματική κλήση: το δίκτυο είναι ψεύτικο.
// Τρέξιμο: npx esbuild scripts/test-ladder-budget.ts --bundle --platform=node --outfile=/tmp/tlb.js && node /tmp/tlb.js
process.env.HYPERADAR_OPENAI_KEY = 'test-only-not-a-key';
process.env.NEXT_PUBLIC_SUPABASE_URL = ''; process.env.SUPABASE_SERVICE_ROLE_KEY = '';
let openai = 0;
(globalThis as any).fetch = async (url: string) => {
  if (String(url).includes('api.openai.com')) { openai++; return new Response(JSON.stringify({ output_text: 'κανένα στοιχείο' }), { status: 200 }); }
  return new Response('[]', { status: 200 });
};
import { ladderFor } from '../lib/hyperadar/ladder';
let pass = 0, fail = 0;
const T = (n: string, c: boolean, d = '') => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
// κάθε σενάριο με ΔΙΚΕΣ του ερωτήσεις (αλλιώς η μνήμη αναζητήσεων —σωστά— απαντά χωρίς νέα αναζήτηση)
const mk = (tag: string) => Array.from({ length: 10 }, (_, i) => ({ id: 'q' + i, text: `Ερώτηση ${i} για ${tag}`, options: ['Ναι', 'Όχι'], type: 'single' }));
(async () => {
  openai = 0; await ladderFor({ brief: 'καφές', questions: mk('καφέ'), covered: [], max: 10, budgetMs: 60000 });
  const free = openai;
  openai = 0; const r = await ladderFor({ brief: 'τσάι', questions: mk('τσάι'), covered: [], max: 10, budgetMs: 60000, newSearches: 4 });
  T('W2 χωρίς όριο: ίδια συμπεριφορά με πριν (έως 2 προσπάθειες × 10 ερωτήσεις)', free === 20, `κλήσεις=${free}`);
  T('W3 με όριο 4 (Plus): το πολύ 4 νέες αναζητήσεις — οι υπόλοιπες ερωτήσεις σημειώνονται «όριο», δεν κόβονται', openai === 4 && r.trace.filter((t) => t.includes('όριο αναζητήσεων')).length >= 6, `κλήσεις=${openai}`);
  openai = 0; await ladderFor({ brief: 'κακάο', questions: mk('κακάο'), covered: ['q0', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7'], max: 10, budgetMs: 60000, newSearches: 4 });
  T('W4 ερωτήσεις που καλύπτει η βιβλιοθήκη δεν καταναλώνουν όριο (2 ακάλυπτες → 2–4 κλήσεις)', openai <= 4 && openai >= 2, `κλήσεις=${openai}`);
  openai = 0; const again = await ladderFor({ brief: 'τσάι', questions: mk('τσάι'), covered: [], max: 10, budgetMs: 60000, newSearches: 4 });
  T('W5 ίδιες ερωτήσεις ξανά → όσες ψάχτηκαν απαντούν από μνήμη (0 κόστος), οι υπόλοιπες ψάχνονται τώρα — πάλι έως 4', openai === 4 && again.trace.filter((t) => t.includes('μνήμη')).length >= 4, `κλήσεις=${openai}`);
  console.log(`\n${fail ? 'ΑΠΟΤΥΧΙΕΣ' : 'ΟΛΑ ΣΩΣΤΑ'} — ${pass}/${pass + fail}`); if (fail) process.exit(1);
})();
