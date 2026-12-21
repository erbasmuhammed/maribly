#!/usr/bin/env bash
# Applies every migration in db/migrations to a throw-away local PostgreSQL cluster and checks the Phase 2
# provenance migration: backfill of legacy rows, idempotency, immutability of stored model output, append-only
# history, baseline origin, and row-level security on the new tables.
#
#   scripts/dev/test-migrations.sh            (needs PostgreSQL 16 server binaries; never touches a remote database)
#
# pg_cron/pg_net and the Supabase auth schema are replaced by scripts/dev/supabase-shim.sql.
set -euo pipefail
cd "$(dirname "$0")/../.."
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -x "$PGBIN/initdb" ] || { echo "PostgreSQL server binaries not found (set PGBIN)"; exit 2; }
RUN=(); [ "$(id -u)" = 0 ] && RUN=(runuser -u postgres --)
# Under root the cluster runs as "postgres", which must be able to reach the directory: keep it directly under /tmp.
if [ ${#RUN[@]} -gt 0 ]; then WORK="$(mktemp -d /tmp/maribly-pgtest.XXXXXX)"; else WORK="$(mktemp -d)"; fi; chmod 777 "$WORK"
PORT="${PGPORT_TEST:-55439}"
cleanup() { "${RUN[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
"${RUN[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres --auth=trust -E UTF8 >/dev/null
"${RUN[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" -w start >/dev/null
export PGOPTIONS="-c client_min_messages=warning"
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres)
"${PSQL[@]}" -c "create database maribly" postgres
DB=("${PSQL[@]}" -d maribly)
"${DB[@]}" -f scripts/dev/supabase-shim.sql

NEW=db/migrations/20261020000000_scientific_provenance.sql
for f in db/migrations/*.sql; do
  [ "$f" = "$NEW" ] && continue
  [ "$f" = "db/migrations/20261218212000_private_reader.sql" ] && continue
  [ "$f" = "db/migrations/20261218214500_member_views.sql" ] && continue
  echo "apply $f"
  # pg_cron/pg_net are platform extensions; the shim provides the functions the migrations call.
  sed -E '/create extension if not exists (pg_net|pg_cron)/d' "$f" | "${DB[@]}" -f -
done

echo "seed legacy rows (as written before Phase 2)"
"${DB[@]}" <<'SQL'
insert into public.feed_sources (id, name, kind, url) values ('00000000-0000-0000-0000-0000000000a1', 'Test source', 'rss', 'https://example.org/feed');
insert into public.reports (id, source, title, content) values ('00000000-0000-0000-0000-0000000000b1', 'Test source', 'Report', 'text');
insert into public.extractions (id, report_id, model, raw, validated, created_at) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 'm-old', '{"ttps":[]}', '{"ttps":[]}', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b1', 'm-new', '{"ttps":[1]}', '{"ttps":[1]}', now() - interval '1 day');
insert into public.expert_reviews (id, extraction_id, report_id, mapping_type, mapping_key, decision) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 'ttp', 'ATT&CK ICS|T0846', 'accept');
insert into public.baseline_threats (component_id, threat_id, framework, consequence, max_residual_risk, records) values
  ('1.3.4', 'T0830', 'ATT&CK ICS', 'Impair Process Control', 4.2, 2),
  ('1.3.4', 'T0832', 'ATT&CK ICS', 'Added from news', null, 0);
SQL

echo "apply $NEW (twice, to check it is idempotent)"
"${DB[@]}" -f "$NEW"
"${DB[@]}" -f "$NEW"

echo "check results"
"${DB[@]}" <<'SQL'
do $$
declare n int; ok boolean;
begin
  -- legacy extractions numbered in creation order; the older one is superseded, nothing deleted
  select count(*) into n from public.extractions; if n <> 2 then raise exception 'rows lost: %', n; end if;
  select (version = 1 and superseded_at is not null) into ok from public.extractions where id = '00000000-0000-0000-0000-0000000000c1'; if not ok then raise exception 'old version not superseded'; end if;
  select (version = 2 and superseded_at is null) into ok from public.extractions where id = '00000000-0000-0000-0000-0000000000c2'; if not ok then raise exception 'new version wrong'; end if;
  -- the review made on the old version stays where it was
  select count(*) into n from public.expert_reviews where extraction_id = '00000000-0000-0000-0000-0000000000c1'; if n <> 1 then raise exception 'review lost'; end if;
  -- stored model output cannot be overwritten; bookkeeping columns can be updated
  begin
    update public.extractions set validated = '{"changed":true}' where id = '00000000-0000-0000-0000-0000000000c2';
    raise exception 'output update was not blocked';
  exception when raise_exception then
    if sqlerrm like 'output update was not blocked' then raise; end if;
  end;
  update public.extractions set superseded_at = now() where id = '00000000-0000-0000-0000-0000000000c2';
  update public.extractions set superseded_at = null where id = '00000000-0000-0000-0000-0000000000c2';
  -- a new version for the same report gets its own number; a duplicate number is refused
  insert into public.extractions (report_id, model, raw, validated, version, provenance, kb_versions)
    values ('00000000-0000-0000-0000-0000000000b1', 'm-3', '{}', '{}', 3, '{"scheme":"sha256-rendered-v1"}', '{"fingerprint":{}}');
  begin
    insert into public.extractions (report_id, model, raw, validated, version) values ('00000000-0000-0000-0000-0000000000b1', 'dup', '{}', '{}', 3);
    raise exception 'duplicate version accepted';
  exception when unique_violation then null; end;
  -- review carried forward points to the original decision
  insert into public.expert_reviews (extraction_id, report_id, mapping_type, mapping_key, decision, carried_from_review_id)
    select id, report_id, 'ttp', 'ATT&CK ICS|T0846', 'accept', '00000000-0000-0000-0000-0000000000d1' from public.extractions where version = 3;
  -- baseline: one version for the existing imported rows, analyst addition recognised
  select count(*) into n from public.baseline_versions; if n <> 1 then raise exception 'baseline versions: %', n; end if;
  select origin = 'analyst_added' into ok from public.baseline_threats where threat_id = 'T0832'; if not ok then raise exception 'analyst addition not marked'; end if;
  select (origin = 'imported' and baseline_version_id is not null) into ok from public.baseline_threats where threat_id = 'T0830'; if not ok then raise exception 'imported row not versioned'; end if;
  begin
    update public.baseline_threats set origin = 'other' where threat_id = 'T0830';
    raise exception 'bad origin accepted';
  exception when check_violation then null; end;
  -- new columns and tables exist, with row-level security
  perform 1 from information_schema.columns where table_name = 'feed_items' and column_name = 'triage_prompt_sha256'; if not found then raise exception 'feed_items.triage_prompt_sha256 missing'; end if;
  perform 1 from information_schema.columns where table_name = 'kb_sync' and column_name = 'content_sha256'; if not found then raise exception 'kb_sync.content_sha256 missing'; end if;
  insert into public.kb_sync_history (framework, kb_version, technique_count, source_url, content_sha256, pinned) values ('ATT&CK ICS', '20.0', 115, 'https://example.org', 'c9ca', true);
  select bool_and(relrowsecurity) into ok from pg_class where relname in ('kb_sync_history', 'baseline_versions'); if not ok then raise exception 'RLS not enabled'; end if;
  select count(*) into n from pg_policies where tablename in ('kb_sync_history', 'baseline_versions') and policyname = 'require two-step sign-in when enrolled'; if n <> 2 then raise exception 'MFA policy missing on new tables: %', n; end if;
end $$;
select 'extractions' as table_name, version, (superseded_at is not null) as superseded, model from public.extractions order by version;
SQL
echo "MIGRATION TEST PASSED"

echo "check first-account bootstrap, cron metadata and AIS cache boundaries"
"${DB[@]}" <<'SQL'
do $$
begin
  begin
    insert into auth.users (email) values ('uninvited@example.org');
    raise exception 'uninvited registration was not blocked';
  exception when raise_exception then
    if sqlerrm <> 'Registration requires an active owner invitation.' then raise; end if;
  end;
end $$;
insert into public.user_invites(email, role) values ('editor@example.org', 'editor');
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000e1', 'editor@example.org');
insert into public.app_meta(key, value) values ('ingest_url', '"https://app.example.test/api/public/hooks/feed-ingest"');
insert into public.app_meta(key, value) values ('editor_test', 'true');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
do $$
begin
  if not exists (select 1 from public.user_roles where role = 'editor') then
    raise exception 'expected invited editor';
  end if;
  if exists (select 1 from public.app_meta where key = 'ais_snapshot') then
    raise exception 'editor can read the server cache';
  end if;
  update public.app_meta set value = 'false' where key = 'editor_test';
  if not found then raise exception 'ordinary metadata update was blocked'; end if;
  update public.app_meta set value = '"https://attacker.example.test/"' where key = 'ingest_url';
  if found then raise exception 'editor can overwrite cron target'; end if;
  delete from public.app_meta where key in ('ingest_url', 'ais_snapshot');
  if found then raise exception 'editor can delete reserved metadata'; end if;
  begin
    update public.app_meta set key = 'ingest_url' where key = 'editor_test';
    raise exception 'editor can rename ordinary metadata into the cron key';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
SQL

# Exercise original editor boundaries above, then apply the stricter reader policy.
"${DB[@]}" -f db/migrations/20261218212000_private_reader.sql
"${DB[@]}" -f scripts/dev/reader-access.sql
"${DB[@]}" -f db/migrations/20261218214500_member_views.sql
"${DB[@]}" -f scripts/dev/member-views.sql

# The archive must stay isolated even after all role migrations.
"${DB[@]}" <<'SQL'
begin;
do $$ declare role_name text; before_feed bigint; before_reports bigint;
begin
  foreach role_name in array array['anon','authenticated'] loop
    if has_table_privilege(role_name,'public.historical_incidents','select,insert,update,delete') then
      raise exception 'Direct access to archive for %',role_name;
    end if;
  end loop;
  if not (select relrowsecurity from pg_class where oid='public.historical_incidents'::regclass) then
    raise exception 'Archive RLS is off';
  end if;
  select count(*) into before_feed from public.feed_items;
  select count(*) into before_reports from public.reports;
  for i in 1..2 loop
    insert into public.historical_incidents (archive,source_id,event_year,sector,incident_type,country,narrative,review_version,source_sha256)
    values ('ADMIRAL','2000_001',2000,'Synthetic','Test','XX','Test','test',repeat('0',64))
    on conflict (archive,source_id) do nothing;
  end loop;
  if (select count(*) from public.historical_incidents)<>1 or
     (select count(*) from public.feed_items)<>before_feed or
     (select count(*) from public.reports)<>before_reports then
    raise exception 'Archive isolation or idempotence failed';
  end if;
end $$;
rollback;
SQL
