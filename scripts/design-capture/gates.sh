#!/usr/bin/env bash
# Runs the design gates on a capture made by run.sh: type checks, unit tests (with the contrast test), touch targets, control
# patterns, colour literals, layout shift and the style diff against the previous round. Writes <outdir>/gates.md.
# Usage: scripts/design-capture/gates.sh <outdir> [previous-round-dir]. Exits non-zero when a gate fails.
set -uo pipefail
out=$(realpath -m "${1:?usage: gates.sh <outdir> [prevdir]}")
prev=${2:+$(realpath -m "$2")}
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root" || exit 1
checks="$out/checks"
mkdir -p "$checks"

npx tsc -b > "$checks/tsc.log" 2>&1; tsc=$?
npx tsc -p e2e > "$checks/tsc-e2e.log" 2>&1; tsc_e2e=$?
VITE_SUPABASE_URL= VITE_SUPABASE_PUBLISHABLE_KEY= npx vitest run --reporter=default --reporter=json --outputFile.json="$checks/vitest.json" > "$checks/vitest.log" 2>&1; vitest=$?
printf '{"tsc":%d,"tscE2e":%d,"vitest":%d}\n' "$tsc" "$tsc_e2e" "$vitest" > "$checks/status.json"

node scripts/design-capture/gates.mjs "$out" "$checks" ${prev:+"$prev"}
