#!/usr/bin/env bash
# Wallet guard mutants: removes each tagged guard line (`// guard:<tag>` in src/ and scripts/), one at a time, in a
# copy of the tracked files, and requires a failing test for each. A guard whose removal leaves the tests green is
# not tested. The copy never holds a .env, and the tests run with SAMPAN_XO_KERING=1, so no wallet phrase is read.
#
# Tags: guard:live and guard:dry (src/wallet-guard.ts), guard:env-dry (src/env.ts), guard:call (each script).
# Which tests: src/wallet-guard.ts -> "wallet guard unit", src/env.ts -> "env file layer",
# scripts/<name>.ts -> "<name> script guards" (describe names in tests/wallet-guard.test.ts).
# The copy holds tracked files only: a new test file counts once it is added to git.
set -euo pipefail
cd "$(dirname "$0")/.."
repo=$(pwd)
while IFS= read -r v; do unset "$v"; done < <(env | grep -o '^GIT_[A-Z_]*' || true)
export SAMPAN_XO_KERING=1
unset SAMPAN_XO_HIDUP

[ -d node_modules ] || { echo "check-wallet-guards: run npm ci first" >&2; exit 1; }
tag_pattern='// guard:[a-z-]+$'
mapfile -t sites < <(git ls-files -- 'src/*.ts' 'scripts/*.ts' | xargs grep -nE "$tag_pattern" | cut -d: -f1,2)
[ "${#sites[@]}" -gt 0 ] || { echo "check-wallet-guards: no tagged guard lines found" >&2; exit 1; }

describe_for() {
  case "$1" in
    src/wallet-guard.ts) echo 'wallet guard unit' ;;
    src/env.ts) echo 'env file layer' ;;
    scripts/*.ts) echo "$(basename "$1" .ts) script guards" ;;
    *) echo "check-wallet-guards: no tests mapped for $1" >&2; return 1 ;;
  esac
}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
red=0
total=0
for site in "${sites[@]}"; do
  file=${site%%:*}
  line=${site#*:}
  tag=$(sed -n "${line}p" "$file" | grep -oE 'guard:[a-z-]+$')
  pattern=$(describe_for "$file")
  total=$((total + 1))
  copy="$work/m$total"
  mkdir "$copy"
  git ls-files -z | tar --null -T - -cf - | tar -xf - -C "$copy"
  if [ -e "$copy/.env" ]; then echo "check-wallet-guards: refusing, .env is in the copy" >&2; exit 1; fi
  ln -s "$repo/node_modules" "$copy/node_modules"
  before=$(wc -l < "$copy/$file")
  sed -i "${line}d" "$copy/$file"
  after=$(wc -l < "$copy/$file")
  if [ "$after" -ne $((before - 1)) ]; then
    echo "check-wallet-guards: could not remove $file:$line" >&2; exit 1
  fi
  if [ "$(grep -cE "$tag_pattern" "$copy/$file" || true)" -ne $(($(grep -cE "$tag_pattern" "$file") - 1)) ]; then
    echo "check-wallet-guards: tag count did not drop by one in $file" >&2; exit 1
  fi
  report="$work/m$total.json"
  (cd "$copy" && npx vitest run tests/wallet-guard.test.ts tests/swap-network.test.ts -t "^$pattern" \
    --reporter=json --outputFile="$report" > "$work/m$total.log" 2>&1) || true
  failed=$(node -e 'try { const r = require(process.argv[1]); console.log(r.numFailedTests ?? 0) } catch { console.log(0) }' "$report")
  if [ "$failed" -gt 0 ]; then
    echo "mutant $tag $file:$line: red ($failed failed)"
    red=$((red + 1))
  else
    echo "mutant $tag $file:$line: GREEN, no test fails without this guard"
    tail -n 20 "$work/m$total.log" >&2
  fi
  rm -rf "$copy"
done
echo "guard mutants: $red red of $total"
[ "$red" -eq "$total" ]
