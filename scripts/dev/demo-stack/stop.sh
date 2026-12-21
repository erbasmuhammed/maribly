#!/usr/bin/env bash
# Stops the local demo stack started by start.sh and removes its throw-away data directory.
set -uo pipefail
WORK="${1:-/tmp/maribly-demo}"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/16/bin 2>/dev/null || true)}"
RUN=(); [ "$(id -u)" = 0 ] && RUN=(runuser -u postgres --)
for p in gateway postgrest auth; do [ -f "$WORK/$p.pid" ] && kill "$(cat "$WORK/$p.pid")" 2>/dev/null; done
"${RUN[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -m fast stop >/dev/null 2>&1
rm -rf -- "${WORK:?}/data" "${WORK:?}"/*.pid
echo "Demo stack stopped."
