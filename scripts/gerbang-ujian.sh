#!/usr/bin/env bash
# Offline gate: typecheck + unit tests + wallet guard mutants. No network, no secrets.
set -euo pipefail
cd "$(dirname "$0")/.."
# Git hooks export GIT_* variables that point at the real repository; tests must never see them.
while IFS= read -r v; do unset "$v"; done < <(env | grep -o '^GIT_[A-Z_]*' || true)
npx tsc --noEmit
npx vitest run --reporter=dot
# Each wallet guard line removed in a copy must turn a test red.
bash scripts/check-wallet-guards.sh
