#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
node --check "$SCRIPT_DIR/set-admin-role.mjs"
node -e "const fs=require('fs'); for (const p of process.argv.slice(1)) JSON.parse(fs.readFileSync(p,'utf8')); console.log('JSON files: OK')" \
  "$PROJECT_DIR/package.json" \
  "$PROJECT_DIR/rules-tests/package.json" \
  "$PROJECT_DIR/rules-tests/firebase.json" \
  "$PROJECT_DIR/firestore/firestore.indexes.phase10.json"
echo "JavaScript syntax: OK"
