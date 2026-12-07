#!/usr/bin/env bash
# Όλα τα τεστ κώδικα του Hyperadar (χωρίς καμία κλήση AI / χρέωση). Τρέξιμο: bash scripts/run-all-tests.sh
set -e
cd "$(dirname "$0")/.."
for t in test-importer test-qc test-plans2027 test-engine-scale; do
  echo "──────── $t"
  npx -y esbuild@0.20.2 "scripts/$t.ts" --bundle --platform=node --outfile="/tmp/$t.js" --log-level=error
  node "/tmp/$t.js" | tail -4
done
