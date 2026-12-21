#!/usr/bin/env bash
# Prepares a standard Supabase CLI project from the portable SQL in db/migrations,
# starts the local stack, applies the schema and seeds reference data.
# Usage: ./scripts/setup-supabase.sh            (local, via `supabase start`)
#        ./scripts/setup-supabase.sh --linked   (push to a linked hosted project)
set -euo pipefail
cd "$(dirname "$0")/.."
command -v supabase >/dev/null || { echo "Install the Supabase CLI: https://supabase.com/docs/guides/cli"; exit 1; }
mkdir -p supabase/migrations
cp db/migrations/*.sql supabase/migrations/
if [[ "${1:-}" == "--linked" ]]; then
  supabase db push
else
  supabase start
  supabase db reset
  echo "Copy the printed API URL, anon key and service_role key into .env (see .env.example)."
fi
echo "Next: bun run seed   (add --demo to enable only open-licence sources)"
