// HYPERADAR 2027 — Αξιολόγηση μοντέλων (D-037). ΠΡΟΕΠΙΛΟΓΗ: μόνο καταγεγραμμένες απαντήσεις (καμία κλήση AI, κανένα κόστος).
// Χρήση: npx esbuild scripts/model-eval.ts --bundle --platform=node --outfile=/tmp/me.js && node /tmp/me.js <samples.json>
// Ζωντανή συλλογή απαντήσεων διαδόχου: ΜΟΝΟ με ξεχωριστή έγκριση προϋπολογισμού από τον ιδιοκτήτη (δεν υλοποιείται αυτόματα εδώ).
import fs from 'fs';
import { evaluate, type Sample } from '../lib/hyperadar/modelEval';
import { FUNCTIONS } from '../lib/hyperadar/models';
const file = process.argv[2];
if (!file) { console.log('Δώσε αρχείο καταγεγραμμένων απαντήσεων (JSON array από Sample).'); process.exit(0); }
const samples: Sample[] = JSON.parse(fs.readFileSync(file, 'utf8'));
const baseline = Object.fromEntries(FUNCTIONS.map((f) => [f.fn, (process.env[f.env] || f.def).split(',')[0]]));
const r = evaluate(samples, { baseline });
console.table(r.rows);
console.log(JSON.stringify(r.pick, null, 2));
