#!/usr/bin/env bash
# Clean-installation check: clones the repository into an empty temporary directory and runs every documented step
# with an empty HOME, an empty package cache, no .env file and a minimal environment (env -i). Writes per-step wall
# times and exit codes to a JSON file (default: clean-install-result.json in the current directory).
#
#   scripts/dev/verify-clean-install.sh [--repo <git URL or path>] [--ref <branch|commit>] [--out <file>]
#
# Defaults: --repo is this checkout's origin URL, --ref the current branch. Nothing is written to a remote database;
# the migration step uses a throw-away local PostgreSQL cluster and is skipped when PostgreSQL 16 is not installed.
set -uo pipefail
HERE="$(cd "$(dirname "$0")/../.." && pwd)"
REPO="$(git -C "$HERE" remote get-url origin 2>/dev/null || echo "$HERE")"
REF="$(git -C "$HERE" rev-parse --abbrev-ref HEAD)"
OUT="$PWD/clean-install-result.json"
while [ $# -gt 0 ]; do case "$1" in
  --repo) REPO="$2"; shift 2;; --ref) REF="$2"; shift 2;; --out) OUT="$2"; shift 2;;
  *) echo "unknown option $1"; exit 2;; esac; done

BUN="$(command -v bun)" || { echo "bun not found"; exit 2; }
GIT="$(command -v git)"
ROOT="$(mktemp -d)"; trap 'rm -rf "$ROOT"' EXIT
mkdir -p "$ROOT/home" "$ROOT/bun-cache" "$ROOT/tmp"
# Minimal environment: only PATH (bun, git, coreutils), the empty HOME and cache, and the network proxy settings
# when the host needs them. No credentials and no Supabase or AI keys are passed.
ENV=(env -i "PATH=$(dirname "$BUN"):$(dirname "$(command -v node 2>/dev/null || echo /usr/bin/node)"):/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
  "HOME=$ROOT/home" "TMPDIR=$ROOT/tmp" "BUN_INSTALL_CACHE_DIR=$ROOT/bun-cache" "CI=1" "LANG=C.UTF-8")
for v in HTTPS_PROXY https_proxy HTTP_PROXY http_proxy NO_PROXY no_proxy NODE_EXTRA_CA_CERTS SSL_CERT_FILE GIT_SSL_CAINFO; do
  [ -n "${!v:-}" ] && ENV+=("$v=${!v}"); done
[ -n "${SSL_CERT_FILE:-}" ] && ENV+=("GIT_SSL_CAINFO=$SSL_CERT_FILE")

STEPS=(); FAILED=0
step() { # name, command...
  local name="$1"; shift
  local t0 t1 code
  echo "== $name"
  t0=$(date +%s.%N)
  (cd "$ROOT/src" 2>/dev/null || cd "$ROOT"; "${ENV[@]}" "$@") >"$ROOT/$name.log" 2>&1; code=$?
  t1=$(date +%s.%N)
  local secs; secs=$(awk -v a="$t0" -v b="$t1" 'BEGIN{printf "%.1f", b-a}')
  tail -n 3 "$ROOT/$name.log" | sed 's/^/   /'
  echo "   exit $code, ${secs}s"
  STEPS+=("{\"step\":\"$name\",\"exit\":$code,\"seconds\":$secs}")
  [ "$code" = 0 ] || FAILED=1
}

step clone "$GIT" clone --quiet --depth 1 --branch "$REF" "$REPO" "$ROOT/src"
[ -d "$ROOT/src" ] || { echo "clone failed"; cat "$ROOT/clone.log"; exit 1; }
COMMIT="$(git -C "$ROOT/src" rev-parse HEAD)"
[ -e "$ROOT/src/.env" ] && { echo "a .env file is committed; refusing"; exit 1; }
step install "$BUN" install --frozen-lockfile
step typecheck "$BUN" run typecheck
step lint "$BUN" run lint
step test "$BUN" run test
step replay "$BUN" run replay
step repro-diff-check "$BUN" scripts/repro/diff-results.ts --check
step use-case-pages bash -c 'bun scripts/repro/use-case.ts >/dev/null && git diff --exit-code -- docs/use-cases'
step build "$BUN" run build
if ls -d /usr/lib/postgresql/16/bin >/dev/null 2>&1; then step migrations bash scripts/dev/test-migrations.sh
else STEPS+=("{\"step\":\"migrations\",\"exit\":null,\"seconds\":null,\"skipped\":\"PostgreSQL 16 not installed\"}"); fi

sed -i 's/\x1b\[[0-9;]*m//g' "$ROOT/test.log"
TESTS="$(grep -Eo 'Tests +[0-9]+ passed[^)]*\)' "$ROOT/test.log" | tail -1 | tr -s ' ')"
FILES="$(grep -Eo 'Test Files +[0-9]+ passed[^)]*\)' "$ROOT/test.log" | tail -1 | tr -s ' ')"
{
  printf '{\n  "repo_ref": "%s",\n  "commit": "%s",\n  "date_utc": "%s",\n' "$REF" "$COMMIT" "$(date -u +%FT%TZ)"
  printf '  "machine": {"os": "%s", "cpus": %s, "bun": "%s", "node": "%s"},\n' "$(uname -sr)" "$(nproc)" "$("$BUN" --version)" "$(node --version 2>/dev/null || echo none)"
  printf '  "environment": "env -i, empty HOME, empty Bun cache, fresh shallow clone, no .env",\n'
  printf '  "tests": "%s; %s",\n' "$FILES" "$TESTS"
  printf '  "steps": [\n    %s\n  ],\n' "$(IFS=,; echo "${STEPS[*]}" | sed 's/},{/},\n    {/g')"
  printf '  "passed": %s\n}\n' "$([ $FAILED = 0 ] && echo true || echo false)"
} >"$OUT"
echo "Result written to $OUT"
[ $FAILED = 0 ] && echo "CLEAN INSTALL PASSED" || { echo "CLEAN INSTALL FAILED"; exit 1; }
