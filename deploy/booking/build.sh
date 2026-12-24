#!/usr/bin/env bash
# Builds a booking page release from the files in this checkout. It needs only the
# public NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
#   bash deploy/booking/build.sh <new folder>
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
target="$1"
[[ ! -e "$target" ]] || { echo "The folder already exists" >&2; exit 1; }
[[ "${NEXT_PUBLIC_SUPABASE_URL:-}" =~ ^https://[a-z0-9]{20}\.supabase\.co$ &&
   "${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-}" == sb_publishable_* ]] ||
  { echo "Supply the public project address and publishable key" >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -r "$root"/{app,package.json,package-lock.json,tsconfig.json,proxy.ts,next.config.mjs} "$work/"
rm -rf "$work/app/api/demo"
cd "$work"
export NEXT_TELEMETRY_DISABLED=1 GT_STANDALONE=1 NEXT_PUBLIC_DEMO=false NEXT_PUBLIC_LOCAL_TRIAL=false
unset NEXT_DIST_DIR
npm ci --no-audit --no-fund
npm run build
cp -r .next/static .next/standalone/.next/static
rm -rf .next/standalone/.next/cache
ln -s /var/cache/gt-booking .next/standalone/.next/cache
test -e .next/standalone/node_modules/pg/package.json
test -e .next/standalone/.next/server/app/book/page.js
test ! -e .next/standalone/.next/server/app/api/demo/route.js
cp -r .next/standalone "$target"
