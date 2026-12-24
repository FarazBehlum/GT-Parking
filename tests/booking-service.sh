#!/usr/bin/env bash
# Builds the booking release and runs its real unit files with fictional credentials
# on a disposable CI machine. The service can reach only the machine itself, so it
# cannot contact Square or a database. Do not run this on the hosting server.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo "Disposable CI machine only" >&2; exit 1; }
unit=gt-booking
store=/etc/credstore.encrypted
export NEXT_PUBLIC_SUPABASE_URL=https://aaaaaaaaaaaaaaaaaaaa.supabase.co
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_fixture
bash deploy/booking/build.sh /tmp/booking-release
sudo useradd --system --no-create-home --shell /usr/sbin/nologin $unit
sudo mkdir -p /srv/$unit /etc/$unit /etc/systemd/system/$unit.service.d $store/$unit $store/gt-payment-receiver
sudo cp -r /tmp/booking-release /srv/$unit/current
sudo chown -R root:root /srv/$unit
sudo chmod -R a+rX /srv/$unit
[[ -x /usr/bin/node ]] || sudo ln -s "$(readlink -f "$(command -v node)")" /usr/bin/node
printf -- '-----BEGIN CERTIFICATE-----\nfictional\n-----END CERTIFICATE-----\n' | sudo tee /etc/$unit/database-ca.crt >/dev/null
put() { printf %s "$2" | sudo systemd-creds encrypt --name="${1##*/}" - "$store/$1"; }
put gt-payment-receiver/production-location fictional-location
put gt-payment-receiver/production-token fictional-access-token
put $unit/booking-db-password fictional-test-password-000000000
put $unit/booking-cron fictional-cleanup-secret-000000000
put $unit/postmark-token fictional-postmark-token
sudo cp deploy/booking/$unit*.service deploy/booking/$unit*.timer /etc/systemd/system/
printf '[Service]\nIPAddressDeny=any\nIPAddressAllow=localhost\nEnvironment=%s\nEnvironment=%s\nEnvironment=%s\n' \
  NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY \
  GT_BOOKING_ACTOR_ID=11111111-1111-4111-8111-111111111111 |
  sudo tee /etc/systemd/system/$unit.service.d/settings.conf >/dev/null
sudo cp deploy/booking/alerts.conf.example /etc/systemd/system/$unit.service.d/alerts.conf
trap 'echo "::error::Stopped at line $LINENO: $BASH_COMMAND"' ERR
sudo systemctl daemon-reload
sudo systemd-analyze verify /etc/systemd/system/$unit.service /etc/systemd/system/$unit-cleanup.service /etc/systemd/system/$unit-cleanup.timer
fail() { echo "::error::$1"; sudo journalctl -u $unit -u $unit-cleanup -o cat --no-pager | tail -40; exit 1; }
sudo systemctl start $unit
base=http://127.0.0.1:3201
for _ in {1..30}; do curl -fsS -o /dev/null $base/book 2>/dev/null && break; sleep 1; done
# The example alert settings reach the page exactly as written.
settings=$(sudo cat "/proc/$(systemctl show -p MainPID --value $unit)/environ" | tr '\0' '\n')
[[ "$settings" == *'GT_MAIL_FROM=GT Truck Parking <reservations@gttruckparking.com>'* && "$settings" == *GT_ALERT_TO=owner@example.com* ]] || fail "The alert settings were misread"
status() { curl -sS -o /dev/null -w '%{http_code}' "$@"; }
[[ $(curl -fsS $base/book) == *"When are you parking"* ]] || fail "The live booking page did not open"
[[ $(status "$base/book/api?health") == 200 ]] || fail "Health failed at startup"
[[ $(status -X POST -d '{}' "$base/book/api?webhook") == 503 ]] || fail "The page accepted a payment notice"
[[ $(status -X POST "$base/book/api?cleanup") == 403 ]] || fail "Cleanup ran without its secret"
[[ $(status "$base/api/demo") == 404 ]] || fail "The demo is in the release"
[[ $(ss -ltnH 'sport = :3201' | awk '{print $4}') == 127.0.0.1:3201 ]] || fail "The page listens beyond loopback"
ask() {
  curl -sS -H 'Origin: https://book.gttruckparking.com' -H 'Content-Type: application/json' -H 'X-Real-IP: 192.0.2.1' \
    -d '{"op":"availability","plan":"daily","arrival":"2035-03-01","departure":"2035-03-02"}' $base/book/api
}
[[ $(ask) == *"Unable to verify"* ]] || fail "An unreachable database was not reported"
# The cleanup loads its secret and reports the unreachable database.
if sudo systemctl start $unit-cleanup; then fail "Cleanup hid a database failure"; fi
sudo touch /etc/$unit/paused
[[ $(ask) == *"paused"* ]] || fail "Pausing did not stop new bookings"
[[ $(status $base/book) == 307 ]] || fail "The paused page stayed open"
[[ $(status "$base/book?return=1") == 200 ]] || fail "Pausing shut out a paying customer"
sudo rm /etc/$unit/paused
[[ $(status $base/book) == 200 ]] || fail "The page did not reopen"
log=$(sudo journalctl -u $unit -u $unit-cleanup -o cat --no-pager)
[[ "$log" == *"Booking request failed"* ]] || fail "The failure was not logged"
[[ "$log" != *fictional-* ]] || { echo "A credential reached the log"; exit 1; }
sudo systemctl stop $unit
echo "Booking release, service files, pause, cleanup and refusals passed with fictional values"
