#!/usr/bin/env bash
# Local demo stack for documentation screenshots and manual testing, entirely on 127.0.0.1:
#   PostgreSQL 16 (throw-away cluster) + Supabase Auth (GoTrue) + PostgREST + scripts/dev/demo-stack/gateway.ts
# All migrations in db/migrations are applied; pg_cron and pg_net are replaced by stubs, as in scripts/dev/test-migrations.sh.
# A JWT secret and the anon / service-role keys are generated at start-up and written only to $WORK/demo.env.
#
#   POSTGREST_BIN=/path/postgrest GOTRUE_BIN=/path/auth scripts/dev/demo-stack/start.sh [work dir]
#   (official release binaries: PostgREST v12.2.3 linux-static-x64, supabase/auth v2.169.0 x86)
# Then: set -a; . $WORK/demo.env; set +a; bun scripts/dev/demo-stack/seed-demo.ts; bun run dev
# Stop: scripts/dev/demo-stack/stop.sh [work dir]
set -euo pipefail
cd "$(dirname "$0")/../../.."
WORK="${1:-/tmp/maribly-demo}"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/16/bin 2>/dev/null || true)}"
: "${POSTGREST_BIN:?set POSTGREST_BIN}" "${GOTRUE_BIN:?set GOTRUE_BIN}"
[ -x "$PGBIN/initdb" ] || { echo "PostgreSQL 16 server binaries not found (set PGBIN)"; exit 2; }
PGPORT=54329; REST_PORT=54330; AUTH_PORT=54331; GW_PORT=54321
RUN=(); [ "$(id -u)" = 0 ] && RUN=(runuser -u postgres --)
mkdir -p "$WORK"; chmod 777 "$WORK"
[ -e "$WORK/data" ] && { echo "$WORK/data exists; run stop.sh first or choose another directory"; exit 2; }

"${RUN[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres --auth=trust -E UTF8 >/dev/null
"${RUN[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PGPORT -k $WORK -c listen_addresses=127.0.0.1" -l "$WORK/pg.log" -w start >/dev/null
export PGOPTIONS="-c client_min_messages=warning"
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$PGPORT" -U postgres)
"${PSQL[@]}" -c "create database maribly" postgres
DB=("${PSQL[@]}" -d maribly)
# Supabase-like roles and schemas (the hosted platform creates these).
"${DB[@]}" <<'SQL'
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator login noinherit;
grant anon, authenticated, service_role to authenticator;
create role supabase_auth_admin login noinherit createrole;
create schema auth authorization supabase_auth_admin;
grant usage on schema auth to anon, authenticated, service_role;
alter role supabase_auth_admin set search_path = auth;
create schema extensions;
create extension pgcrypto with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;
alter database maribly set search_path = public, extensions;
create schema cron; create schema net;
create table cron.jobs (name text primary key, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.jobs values (n, s, c) on conflict (name) do update set schedule = excluded.schedule, command = excluded.command; select 1::bigint $$;
create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.jobs where name = n; select true $$;
create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$ select 1::bigint $$;
SQL

# Keys: random JWT secret; anon and service-role tokens signed with it (HS256). Local test values only.
SECRET="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
sign() { bun -e '
  const [secret, role] = process.argv.slice(1);
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h = b({ alg: "HS256", typ: "JWT" }), p = b({ iss: "supabase-demo", role, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 30 * 86400 });
  const s = require("node:crypto").createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url");
  console.log(`${h}.${p}.${s}`);' "$SECRET" "$1"; }
ANON="$(sign anon)"; SERVICE="$(sign service_role)"

# Supabase Auth: runs its own migrations into schema auth on start.
( cd "$(dirname "$GOTRUE_BIN")" && env GOTRUE_DB_DRIVER=postgres \
  DATABASE_URL="postgres://supabase_auth_admin@127.0.0.1:$PGPORT/maribly?sslmode=disable" GOTRUE_DB_NAMESPACE=auth \
  GOTRUE_API_HOST=127.0.0.1 PORT=$AUTH_PORT API_EXTERNAL_URL="http://127.0.0.1:$GW_PORT/auth/v1" GOTRUE_SITE_URL="http://localhost:8080" \
  GOTRUE_JWT_SECRET="$SECRET" GOTRUE_JWT_EXP=86400 GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_ADMIN_ROLES=service_role \
  GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_DISABLE_SIGNUP=false GOTRUE_LOG_LEVEL=warn \
  nohup "$GOTRUE_BIN" >"$WORK/auth.log" 2>&1 & echo $! >"$WORK/auth.pid" )
for i in $(seq 1 60); do curl -sf "http://127.0.0.1:$AUTH_PORT/health" >/dev/null && break; sleep 0.5; done
curl -sf "http://127.0.0.1:$AUTH_PORT/health" >/dev/null || { echo "auth did not start"; tail -20 "$WORK/auth.log"; exit 1; }

# Application schema.
for f in db/migrations/*.sql; do
  echo "apply $f"
  # pg_cron/pg_net are platform extensions; the stubs above provide the functions the migrations call.
  sed -E '/create extension if not exists (pg_net|pg_cron)/d' "$f" | "${DB[@]}" -f -
done
"${DB[@]}" -c "notify pgrst, 'reload schema'"

cat >"$WORK/postgrest.conf" <<EOF
db-uri = "postgres://authenticator@127.0.0.1:$PGPORT/maribly"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SECRET"
server-host = "127.0.0.1"
server-port = $REST_PORT
EOF
nohup "$POSTGREST_BIN" "$WORK/postgrest.conf" >"$WORK/postgrest.log" 2>&1 & echo $! >"$WORK/postgrest.pid"
GATEWAY_PORT=$GW_PORT POSTGREST_URL="http://127.0.0.1:$REST_PORT" GOTRUE_URL="http://127.0.0.1:$AUTH_PORT" nohup bun scripts/dev/demo-stack/gateway.ts >"$WORK/gateway.log" 2>&1 & echo $! >"$WORK/gateway.pid"
for i in $(seq 1 60); do curl -sf -H "apikey: $ANON" "http://127.0.0.1:$GW_PORT/rest/v1/" >/dev/null && break; sleep 0.5; done

umask 077
cat >"$WORK/demo.env" <<EOF
SUPABASE_URL=http://127.0.0.1:$GW_PORT
SUPABASE_PUBLISHABLE_KEY=$ANON
SUPABASE_SERVICE_ROLE_KEY=$SERVICE
VITE_SUPABASE_URL=http://127.0.0.1:$GW_PORT
VITE_SUPABASE_PUBLISHABLE_KEY=$ANON
DEMO_MODE=true
KB_PINNED=true
KB_AUTO_SYNC=false
EOF
echo "Demo stack running: gateway http://127.0.0.1:$GW_PORT; environment in $WORK/demo.env (local test keys)."
