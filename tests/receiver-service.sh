#!/usr/bin/env bash
# Runs the real unit files with fictional credentials on a disposable CI machine.
# Network access is blocked, so the service must load everything, fail at the Square
# check and never open its port. Do not run this on the hosting server.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo "Disposable CI machine only" >&2; exit 1; }
unit=gt-payment-receiver
store=/etc/credstore.encrypted/$unit
bash deploy/receiver/build.sh /tmp/receiver-release
sudo mkdir -p /srv/$unit /etc/$unit /etc/systemd/system/$unit.service.d "$store"
sudo cp -r /tmp/receiver-release /srv/$unit/current
sudo chown -R root:root /srv/$unit
sudo chmod -R a+rX /srv/$unit
sudo useradd --system --no-create-home --shell /usr/sbin/nologin $unit
[[ -x /usr/bin/node ]] || sudo ln -s "$(readlink -f "$(command -v node)")" /usr/bin/node
printf -- '-----BEGIN CERTIFICATE-----\nfictional\n-----END CERTIFICATE-----\n' | sudo tee /etc/$unit/database-ca.crt >/dev/null
put() { printf %s "$2" | sudo systemd-creds encrypt --name="$1" - "$store/$1"; }
put production-merchant fixture-merchant
put production-location fixture-location
put production-token fictional-access-token
put production-signature fictional-signing-key
put alert-url https://hc-ping.com/00000000-0000-4000-8000-000000000000
put receiver-db-password fictional-test-password-000000000
sudo cp deploy/receiver/$unit*.service deploy/receiver/$unit*.timer /etc/systemd/system/
sudo cp deploy/receiver-credentials.conf.example /etc/systemd/system/$unit.service.d/credentials.conf
printf '[Service]\nRestart=no\nIPAddressDeny=any\nEnvironment=GT_RECEIVER_DB_HOST=db.aaaaaaaaaaaaaaaaaaaa.supabase.co\n' |
  sudo tee /etc/systemd/system/$unit.service.d/test.conf >/dev/null
sudo mkdir -p /etc/systemd/system/$unit-health.service.d
printf '[Service]\nIPAddressDeny=any\n' | sudo tee /etc/systemd/system/$unit-health.service.d/test.conf >/dev/null
sudo systemctl daemon-reload
sudo systemd-analyze verify /etc/systemd/system/$unit.service /etc/systemd/system/$unit-health.service /etc/systemd/system/$unit-health.timer
sudo systemctl start $unit || true
for _ in {1..30}; do
  [[ "$(systemctl is-active $unit)" == failed ]] && break
  sleep 1
done
log=$(sudo journalctl -u $unit -o cat --no-pager)
[[ "$log" == *"Payment receiver stopped: Square"* ]] || { echo "$log"; exit 1; }
[[ "$log" != *fictional-* && "$log" != *fixture-* ]] || { echo "A credential reached the log"; exit 1; }
[[ -z "$(ss -ltnH 'sport = :3202')" ]] || { echo "The port opened"; exit 1; }
if sudo systemctl start $unit-health; then echo "The health check missed a stopped receiver"; exit 1; fi
health=$(sudo journalctl -u $unit-health -o cat --no-pager)
[[ "$health" == *"Payment receiver problem: not running. Alert not sent"* ]] || { echo "$health"; exit 1; }
[[ "$health" != *hc-ping* ]] || { echo "The alert address reached the log"; exit 1; }
echo "Service files, credentials, refusal and health check passed with fictional values"
