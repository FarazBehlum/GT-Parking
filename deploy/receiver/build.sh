#!/usr/bin/env bash
# Builds a receiver release folder from committed files. Holds no settings or secrets.
#   bash deploy/receiver/build.sh <new folder>
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
target="$1"
[[ ! -e "$target" ]] || { echo "The folder already exists" >&2; exit 1; }
mkdir -p "$target/tools"
cp "$root"/deploy/receiver/package.json "$root"/deploy/receiver/package-lock.json "$target/"
for file in payment-receiver receiver-credentials square-lookup payment-reconciliation production-receiver scram-verifier; do
  cp "$root/tools/$file.mjs" "$target/tools/"
done
(cd "$target" && npm ci --omit=dev --omit=optional --ignore-scripts --no-audit --no-fund)
