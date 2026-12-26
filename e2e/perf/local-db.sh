#!/usr/bin/env bash
# A private local copy of live for the plan timing harness: its own Postgres and PostgREST containers, apart from the
# Supabase CLI stack, so a cold restart never touches anything else.
#
#   local-db.sh restore HEAD [DUMP]   newest /home/oar/backups/madplan/*.dump by default; HEAD is the live alembic head
#   local-db.sh up                    start both containers if stopped
#   local-db.sh cold                  restart Postgres and PostgREST, drop the OS page cache, wait until ready
#   local-db.sh down                  remove both containers
#
# Migrations to reach HEAD come from ALEMBIC_DIR (a checkout or `git archive` of the private repo holding alembic.ini).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${PERF_STATE_DIR:-$HERE/../../e2e-output/perf}"
STACK=supabase_db_madplan
DB=madplan_perf_db
REST=madplan_perf_rest
NET=madplan_perf
DB_PORT=54420
REST_PORT=54430
ADMIN_PORT=54431
PRIVATE="${MADPLAN_PRIVATE_REPO:-$HOME/code/oar_configs}"
ALEMBIC_DIR="${ALEMBIC_DIR:-$PRIVATE}"
PY="${PERF_PYTHON:-$PRIVATE/.venv/bin/python}"
SECRET_FILE="$OUT/jwt-secret"

image() { docker inspect "$1" --format '{{.Config.Image}}'; }
sql() { docker exec -i $DB psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -qAt "$@"; }

wait_db() {
  for _ in $(seq 1 120); do
    if docker exec $DB pg_isready -U postgres -h localhost -q 2>/dev/null && sql -c "select 1" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  echo "Postgres did not come up" >&2
  exit 1
}

wait_rest() {
  for _ in $(seq 1 120); do
    if curl -sf "http://127.0.0.1:$ADMIN_PORT/ready" >/dev/null; then return 0; fi
    sleep 0.5
  done
  echo "PostgREST did not come ready" >&2
  exit 1
}

start_rest() {
  docker rm -f $REST >/dev/null 2>&1 || true
  docker run -d --name $REST --network $NET \
    -e PGRST_DB_URI="postgresql://authenticator:postgres@$DB:5432/postgres" \
    -e PGRST_DB_SCHEMAS=public,graphql_public \
    -e PGRST_DB_EXTRA_SEARCH_PATH=public,extensions \
    -e PGRST_DB_MAX_ROWS=1000 \
    -e PGRST_DB_ANON_ROLE=anon \
    -e PGRST_JWT_SECRET="$(cat "$SECRET_FILE")" \
    -e PGRST_ADMIN_SERVER_PORT=3001 \
    -p 127.0.0.1:$REST_PORT:3000 -p 127.0.0.1:$ADMIN_PORT:3001 \
    "$(image supabase_rest_madplan)" >/dev/null
  wait_rest
}

drop_page_cache() {
  if docker run --rm --privileged "$(image $DB)" sh -c 'sync && echo 3 > /proc/sys/vm/drop_caches' >/dev/null 2>&1; then
    echo "page cache dropped"
  else
    echo "page cache NOT dropped (no privileged container)" >&2
  fi
}

restore() {
  local head="$1" dump="${2:-$(ls -t /home/oar/backups/madplan/*.dump | head -1)}"
  mkdir -p "$OUT"
  [[ -s "$SECRET_FILE" ]] || (umask 077 && openssl rand -hex 32 >"$SECRET_FILE")
  docker network inspect $NET >/dev/null 2>&1 || docker network create $NET >/dev/null
  docker rm -f $REST $DB >/dev/null 2>&1 || true
  docker volume rm -f ${DB}_data >/dev/null 2>&1 || true
  docker run -d --name $DB --network $NET --shm-size=1g -e POSTGRES_PASSWORD=postgres \
    -v ${DB}_data:/var/lib/postgresql/data -p 127.0.0.1:$DB_PORT:5432 "$(image $STACK)" >/dev/null
  sleep 3
  wait_db
  sql -c "alter user postgres with password 'postgres'" -c "alter user authenticator with password 'postgres'"

  docker exec $STACK pg_dump -U supabase_admin -d postgres --schema-only --clean --if-exists \
    --exclude-schema=public --exclude-schema=_realtime --exclude-schema=supabase_functions \
    | docker exec -i $DB psql -U supabase_admin -d postgres -q >/dev/null 2>&1 || true

  docker cp "$dump" $DB:/tmp/live.dump
  docker exec $DB pg_restore -U supabase_admin -d postgres --section=pre-data --schema=public /tmp/live.dump
  docker exec $DB pg_restore -U supabase_admin -d postgres --section=data --schema=public /tmp/live.dump
  local stub
  stub="$(docker exec $DB sh -c "pg_restore -f - --section=post-data /tmp/live.dump" \
    | grep -B1 'REFERENCES auth.users' | grep -oE 'ONLY public\.[a-z_]+|FOREIGN KEY \([a-z_]+\)' | paste - - \
    | sed -E 's/ONLY public\.([a-z_]+)\tFOREIGN KEY \(([a-z_]+)\)/select \2 from public.\1 where \2 is not null/' \
    | paste -sd'|' | sed 's/|/ union /g')"
  sql -c "insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
          select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', id || '@stub.local', now(), now()
          from ($stub) s(id) on conflict do nothing"
  docker exec $DB pg_restore -U supabase_admin -d postgres --section=post-data --schema=public /tmp/live.dump
  docker exec $DB rm -f /tmp/live.dump

  local at
  at="$(sql -c "select version_num from alembic_version")"
  echo "dump head $at, live head $head"
  if [[ "$at" != "$head" ]]; then
    local url="postgresql://postgres:postgres@127.0.0.1:$DB_PORT/postgres"
    if (cd "$ALEMBIC_DIR" && "$PY" -m alembic history -r "$at:$head" 2>/dev/null | grep -q "$head"); then
      (cd "$ALEMBIC_DIR" && DATABASE_URL="$url" "$PY" -m alembic upgrade "$head" 2>&1 | tail -5)
    else
      (cd "$ALEMBIC_DIR" && DATABASE_URL="$url" "$PY" -m alembic downgrade "$head" 2>&1 | tail -5)
    fi
    at="$(sql -c "select version_num from alembic_version")"
    [[ "$at" == "$head" ]] || { echo "database is at $at, not $head" >&2; exit 1; }
  fi

  sql -c "alter role authenticated set statement_timeout = '8s'" \
      -c "alter role anon set statement_timeout = '3s'" \
      -c "alter role authenticator set statement_timeout = '8s'" \
      -c "alter role authenticator set lock_timeout = '8s'"
  docker exec $DB psql -U supabase_admin -d postgres -q -c "vacuum analyze" 2>/dev/null
  start_rest
  sql -c "select 'head', version_num from alembic_version" -c "select 'recipes', count(*) from recipes"
}

case "${1:-}" in
  restore) shift; restore "$@" ;;
  up)
    docker start $DB >/dev/null && wait_db
    docker start $REST >/dev/null && wait_rest ;;
  cold)
    docker stop $REST >/dev/null
    docker stop $DB >/dev/null
    drop_page_cache
    docker start $DB >/dev/null && wait_db
    docker start $REST >/dev/null && wait_rest ;;
  down) docker rm -f $REST $DB >/dev/null; docker volume rm -f ${DB}_data >/dev/null ;;
  *) sed -n '2,10p' "$0"; exit 2 ;;
esac
