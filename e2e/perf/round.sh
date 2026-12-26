#!/usr/bin/env bash
# One timing round of Ny madplan through the app, then the summary tables.
#
#   e2e/perf/round.sh local     private local copy of live (restore it first: local-db.sh restore LIVE_HEAD)
#   e2e/perf/round.sh live      the deployed app as e2e-1: 10 runs, one per minute, each plan discarded afterwards
#
# Env: PERF_RUNS (5), PERF_PROFILES (none,fast4g), PERF_DAYS (7), PERF_CPU_SLOWDOWN (1),
#      PERF_DIR (/home/oar/madplan-handoff/perf), PERF_ROUND (timestamp),
#      PERF_NOTE (what happened on the database shortly before: backup, view refresh, idle),
#      PERF_THINK_MS (0, time in the sheet before the tap), PERF_SERVER_DELAY (JSON, see proxy.mjs),
#      PERF_FIXED_DRAW (directory: plan_candidates answers replayed and a fixed seed, so builds can be compared dish by dish).
set -euo pipefail
cd "$(dirname "$0")/../.."
TARGET="${1:?local or live}"
PERF_DIR="${PERF_DIR:-/home/oar/madplan-handoff/perf}"
export PERF_TARGET="$TARGET" PERF_OUT="$PERF_DIR/runs" PERF_ROUND="${PERF_ROUND:-$(date -u +%Y%m%d-%H%M)}"
mkdir -p "$PERF_OUT" "$PERF_DIR/rounds"
if [[ "$TARGET" == local ]]; then e2e/perf/local-db.sh up; fi
npx playwright test -c e2e/perf/perf.config.ts
node e2e/perf/summarize.ts "$PERF_OUT" "$PERF_ROUND-$TARGET" > "$PERF_DIR/rounds/$PERF_ROUND-$TARGET.md"
echo "Summary: $PERF_DIR/rounds/$PERF_ROUND-$TARGET.md"
