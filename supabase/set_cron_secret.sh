#!/usr/bin/env bash
# Stores the project address and CRON_SECRET in the live database's Vault for the daily purge.
# Run once, and again whenever CRON_SECRET changes: bash supabase/set_cron_secret.sh
set -euo pipefail
cd "$(dirname "$0")/.."
url=$(sed -n 's/^VITE_SUPABASE_URL=//p' app/.env.local)
secret=$(sed -n 's/^CRON_SECRET=//p' supabase/functions/.env)
[[ -n $url && -n $secret ]] || { echo 'Missing VITE_SUPABASE_URL or CRON_SECRET'; exit 1; }
umask 077; file=$(mktemp); trap 'rm -f "$file"' EXIT
cat > "$file" <<SQL
delete from vault.secrets where name in ('project_url', 'cron_secret');
select vault.create_secret('$url', 'project_url') is not null and vault.create_secret('$secret', 'cron_secret') is not null as stored;
SQL
npx supabase db query --remote --yes -o json -f "$file" < /dev/null | grep '"stored"'
