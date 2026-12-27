#!/usr/bin/env bash
# The e2e wipe on the plan timing harness's local copy of live, never on live: wipe.sql from the private repo run inside
# the copy's own container. The copy keeps auth users as <id>@stub.local, so the guard checks those addresses.
set -euo pipefail
PRIVATE="${MADPLAN_PRIVATE_REPO:-$HOME/code/oar_configs}"
sed -e "s/'e2e-1@madplan.test', 'e2e-2@madplan.test'/'df809132-6257-46c4-b51b-a25897ed1a6e@stub.local', 'a38f9621-1377-46aa-a9e7-d077c80c7a70@stub.local'/" "$PRIVATE/scripts/meal-plans/e2e/wipe.sql" \
  | docker exec -i madplan_perf_db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q
