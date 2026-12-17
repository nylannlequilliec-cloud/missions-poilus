#!/usr/bin/env bash
# Lance toute la suite : unitaires (relances), script Google simulé, e2e navigateur.
# Usage : bash fiches/tests/run-all.sh   (BASE_URL=http://localhost:8765/fiches/ par défaut)
set -e
cd "$(dirname "$0")/../.."
echo "== Relances (unitaires) =="; TZ=Europe/Paris node fiches/tests/relances.test.js | tail -1
echo "== Apps Script (simulé) =="; node fiches/tests/apps-script.test.js | tail -1
if [ -z "${BASE_URL:-}" ]; then
  python3 -m http.server 8765 >/dev/null 2>&1 & SRV=$!; trap 'kill $SRV 2>/dev/null || true' EXIT; sleep 1
fi
echo "== E2E navigateur ==";  node fiches/tests/e2e.test.js | tail -1
