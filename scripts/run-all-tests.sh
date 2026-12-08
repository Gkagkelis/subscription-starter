#!/usr/bin/env bash
# Όλα τα τεστ κώδικα του Hyperadar (χωρίς καμία κλήση AI / χρέωση / σύνδεση με τη live βάση). Τρέξιμο: bash scripts/run-all-tests.sh
set -e
cd "$(dirname "$0")/.."
for t in test-importer test-qc test-plans2027 test-engine-scale test-ladder-budget test-intelligence test-queue test-semantic test-models test-office test-pricing-view test-release; do
  echo "──────── $t"
  npx -y esbuild@0.20.2 "scripts/$t.ts" --bundle --platform=node --outfile="/tmp/$t.js" --log-level=error
  node "/tmp/$t.js" | tail -4
done
# Φάση 2: Credit Engine / Studio / μεταφορά δικαιωμάτων / κόστος AI — σε ΑΠΟΜΟΝΩΜΕΝΗ τοπική Postgres 17.6
echo "──────── test-phase2 (τοπική Postgres)"
bash scripts/pg/start-local-pg.sh
npx -y esbuild@0.20.2 scripts/pg/test-phase2.ts --bundle --platform=node --external:pg-native --outfile=/tmp/test-phase2.js --log-level=error
node /tmp/test-phase2.js | tail -3
# Φάση 3: Intelligence στη βάση (αποθήκευση, κλείδωμα, όρια μηνυμάτων, αναλύσεις, RLS) — ψεύτικο μοντέλο, καμία κλήση AI
echo "──────── test-phase3 (τοπική Postgres)"
npx -y esbuild@0.20.2 scripts/pg/test-phase3.ts --bundle --platform=node --external:pg-native --outfile=/tmp/test-phase3.js --log-level=error
node /tmp/test-phase3.js | tail -3
# Φάση 4: ουρά ερευνών + χώροι εργασίας στη βάση (ψεύτικες μηχανές, καμία κλήση AI)
echo "──────── test-phase4 (τοπική Postgres)"
npx -y esbuild@0.20.2 scripts/pg/test-phase4.ts --bundle --platform=node --external:pg-native --outfile=/tmp/test-phase4.js --log-level=error
node /tmp/test-phase4.js | tail -3
# Φάση 5: Billing (webhooks Polar → Credit Engine) + Model Management (008) στη βάση — καμία πληρωμή, καμία κλήση AI
echo "──────── test-phase5 (τοπική Postgres)"
npx -y esbuild@0.20.2 scripts/pg/test-phase5.ts --bundle --platform=node --external:pg-native --outfile=/tmp/test-phase5.js --log-level=error
node /tmp/test-phase5.js | tail -3
# Πρόβα βάσης για το λανσάρισμα: migrations 002→012 με τη σειρά, μεταφορά δικαιωμάτων, ΠΛΗΡΗΣ αναίρεση → σχήμα/δεδομένα ίδια
echo "──────── test-release-db (τοπική Postgres)"
npx -y esbuild@0.20.2 scripts/pg/test-release-db.ts --bundle --platform=node --external:pg-native --outfile=/tmp/test-release-db.js --log-level=error
node /tmp/test-release-db.js | tail -3
