#!/usr/bin/env bash
# Run in a clean checkout. The containers have no access to external networks.
set -euo pipefail
bash tests/booking-host.sh
image="gt-parking-check:$$"
container=""
cleanup() {
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null; fi
  docker image rm "$image" >/dev/null || true
}
trap cleanup EXIT
docker build -t "$image" \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=https://employees.example.invalid \
  --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_fixture .

check() {
  local mode="$1"
  shift
  container=$(docker run -d --network none "$@" "$image")
  docker exec -i "$container" node --input-type=module - "$mode" < tests/release-image.mjs
  docker rm -f "$container" >/dev/null
  container=""
}
check disabled
check sandbox \
  -e GT_BOOKING_MODE=sandbox \
  -e GT_BOOKING_ORIGIN=https://parking.example.invalid \
  -e GT_BOOKING_SUPABASE_URL=https://bookings.example.invalid \
  -e GT_BOOKING_SUPABASE_KEY=fixture \
  -e GT_BOOKING_ACTOR_ID=fixture \
  -e GT_BOOKING_CRON_SECRET=fixture-only-never-an-actual-credential \
  -e GT_SQUARE_ACCESS_TOKEN=fixture \
  -e GT_SQUARE_LOCATION_ID=fixture \
  -e GT_SQUARE_WEBHOOK_KEY=fixture
