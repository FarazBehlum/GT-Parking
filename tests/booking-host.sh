#!/usr/bin/env bash
# Exercise both modes with a dummy upstream and no external network or secrets.
set -euo pipefail
work=$(mktemp -d)
trap 'rm -f "$work/default.conf" "$work/owner.conf"; rmdir "$work"' EXIT
for opened in 0 1 owner; do
  : > "$work/owner.conf"
  [[ "$opened" != owner ]] || sed 's/OWNER_KEY/feedc0de/g' deploy/book-owner.conf.example > "$work/owner.conf"
  sed -e 's/listen 443 ssl;/listen 8080;/' -e '/ssl_certificate/d' \
      -e 's/BOOKING_PORT/8181/g' -e "s/set \$booking_open 0/set \$booking_open ${opened/owner/0}/" \
      deploy/book.conf.template > "$work/default.conf"
  cat >> "$work/default.conf" <<'CONF'
server {
    listen 127.0.0.1:8181;
    return 200 "$request_uri|$http_x_real_ip|$http_x_forwarded_for|$http_cookie|$http_authorization";
}
server {
    listen 127.0.0.1:3202;
    return 503 "receiver|$request_uri|$http_x_square_hmacsha256_signature|$http_cookie";
}
CONF
  docker run --rm -i --network none --entrypoint sh \
    -v "$work/default.conf:/etc/nginx/conf.d/default.conf:ro" \
    -v "$work/owner.conf:/etc/nginx/gt-booking-owner.conf:ro" nginx:stable-alpine -se "$opened" <<'TEST'
nginx -t
nginx
get() {
  curl -sS -H 'Host: book.gttruckparking.com' -H 'X-Real-IP: 192.0.2.1' \
    -H 'X-Forwarded-For: 192.0.2.2' -H 'Cookie: staff=test' -H 'Authorization: Bearer test' \
    "http://127.0.0.1:8080$1" -w "$2"
}
for path in /book/sandbox /book/test /book/preview /api/demo /book/api?cleanup /book/api?health \
  '/book/api?webhook&cleanup' /.payment-notice /owner/wrong /staff; do
  test "$(get "$path" '%{http_code}' | tail -c 3)" = 404
done
# Notices behave the same whether or not customers can book.
test "$(get /book/api?webhook '')" = ready
probe() {
  curl -sS -o /dev/null -w '%{http_code}' -H 'Host: book.gttruckparking.com' "$@" 'http://127.0.0.1:8080/book/api?webhook'
}
notice() {
  curl -sS -H 'Host: book.gttruckparking.com' -H 'Cookie: staff=test' "$@" 'http://127.0.0.1:8080/book/api?webhook'
}
test "$(probe -I)" = 200
test "$(probe -d '')" = 200
test "$(notice -d '{}' -H 'x-square-hmacsha256-signature: signed')" = 'receiver|/book/api?webhook|signed|'
test "$(notice -d '' -H 'x-square-hmacsha256-signature: signed')" = 'receiver|/book/api?webhook|signed|'
test "$(notice -d '{}')" = 'receiver|/book/api?webhook||'
test "$(probe -d '{}' -H 'Transfer-Encoding: chunked')" = 503
closed() {
  for path in / /book /book?return=1; do
    test "$(get "$path" '%{redirect_url}' | tail -n 1)" = 'https://gttruckparking.com/#reserve'
  done
  for path in /book/api /_next/static/demo.js /icon.svg; do
    test "$(get "$path" '%{http_code}' | tail -c 3)" = 404
  done
}
if [ "$1" = 1 ]; then
  test "$(get / '%{redirect_url}' | tail -n 1)" = 'https://book.gttruckparking.com/book'
  for path in /book /book?return=1 /book/api /_next/static/demo.js /icon.svg; do
    test "$(get "$path" '')" = "$path|127.0.0.1|127.0.0.1||"
  done
else
  closed
fi
if [ "$1" = owner ]; then
  invite=$(curl -sS -D - -o /dev/null -H 'Host: book.gttruckparking.com' http://127.0.0.1:8080/owner/feedc0de)
  echo "$invite" | grep -qi 'location: https://book.gttruckparking.com/book'
  echo "$invite" | grep -qi 'set-cookie: gt_owner=feedc0de;.*Secure; HttpOnly; SameSite=Lax'
  visit() {
    curl -sS -H 'Host: book.gttruckparking.com' -H "Cookie: gt_owner=$1" "http://127.0.0.1:8080$2"
  }
  for path in /book /book?return=1 /book/api /_next/static/demo.js /icon.svg; do
    test "$(visit feedc0de "$path")" = "$path|127.0.0.1|127.0.0.1||"
  done
  visit wrong /book | grep -q 302
fi
echo "Booking proxy mode $1 passed"
TEST
done
