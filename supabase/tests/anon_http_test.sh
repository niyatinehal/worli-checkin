#!/usr/bin/env bash
# Tries to read every table and the ID bucket over the internet with the public key.
# Run: bash supabase/tests/anon_http_test.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; . app/.env.local; set +a
U=$VITE_SUPABASE_URL; H=(-H "apikey: $VITE_SUPABASE_ANON_KEY"); fail=0
try() { # label, curl args...
  local label=$1; shift
  local out code body
  out=$(curl -s -w $'\n%{http_code}' "${H[@]}" "$@"); code=${out##*$'\n'}; body=${out%$'\n'*}
  if [[ $code == 2* && $body != "[]" ]]; then echo "FAIL $label: $code $body"; fail=1; else echo "ok   $label: $code ${body:0:110}"; fi
}
for t in hosts bookings guests id_documents consents visa_checks access_log rate_limits import_problems; do try "read $t" "$U/rest/v1/$t?select=*"; done
try "add booking" -X POST "$U/rest/v1/bookings" -H 'Content-Type: application/json' -d '{"confirmation_code":"HMTESTANON","lead_last_name":"X"}'
try "list files" -X POST "$U/storage/v1/object/list/guest-ids" -H 'Content-Type: application/json' -d '{"prefix":""}'
try "public file URL" "$U/storage/v1/object/public/guest-ids/x.jpg"
try "upload file" -X POST "$U/storage/v1/object/guest-ids/x.pdf" -H 'Content-Type: application/pdf' --data-binary 'x'
[[ $fail == 0 ]] && echo "all public-key tests passed"
exit $fail
