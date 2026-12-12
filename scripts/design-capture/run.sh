#!/usr/bin/env bash
# Shoots every screen (phone and desktop, light and dark) and the key flows (phone, light and dark) on the mocked backend,
# then builds contact sheets and index.md and runs gates.sh. Usage: scripts/design-capture/run.sh <outdir> [previous-round-dir]
set -uo pipefail
out=$(realpath -m "${1:?usage: run.sh <outdir>}")
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root" || exit 1

rm -rf "$out/screens" "$out/flows" "$out/sheets" "$out/measure" "$out/checks" "$out/index.md" "$out/gates.md" "$out/gates-style-diff.md"
mkdir -p "$out"
printf '{"branch":"%s","commit":"%s","subject":%s,"date":"%s"}\n' \
  "$(git rev-parse --abbrev-ref HEAD)" "$(git rev-parse --short HEAD)" \
  "$(git log -1 --format=%s | node -e 'process.stdout.write(JSON.stringify(require("fs").readFileSync(0,"utf8").trim()))')" \
  "$(date -Iseconds)" > "$out/meta.json"

DESIGN_OUT="$out" npx playwright test -c scripts/design-capture/playwright.config.ts
status=$?
node scripts/design-capture/sheets.mjs "$out" || exit 1
[ "$status" -eq 0 ] || echo "Some captures failed; index.md lists what is missing." >&2
scripts/design-capture/gates.sh "$out" ${2:+"$2"}
gates=$?
[ "$status" -eq 0 ] && exit "$gates"
exit "$status"
