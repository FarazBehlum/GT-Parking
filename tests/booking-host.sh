#!/usr/bin/env bash
# Exercise both modes with a dummy upstream and no external network or secrets.
set -euo pipefail
work=$(mktemp -d)
trap 'rm -f "$work/default.conf"; rmdir "$work"' EXIT
for opened in 0 1; do
  sed -e 's/listen 443 ssl;/listen 8080;/' -e '/ssl_certificate/d' \
      -e 's/BOOKING_PORT/8181/g' -e "s/booking_open 0/booking_open $opened/" \
      deploy/book.conf.template > "$work/default.conf"
  cat >> "$work/default.conf" <<'CONF'
server {
    listen 127.0.0.1:8181;
    return 200 "$request_uri|$http_x_real_ip|$http_x_forwarded_for|$http_cookie|$http_authorization";
}
CONF
  docker run --rm -i --network none --entrypoint sh \
    -v "$work/default.conf:/etc/nginx/conf.d/default.conf:ro" nginx:stable-alpine -se "$opened" <<'TEST'
nginx -t
nginx
get() {
  curl -sS -H 'Host: book.gttruckparking.com' -H 'X-Real-IP: 192.0.2.1' \
    -H 'X-Forwarded-For: 192.0.2.2' -H 'Cookie: staff=test' -H 'Authorization: Bearer test' \
    "http://127.0.0.1:8080$1" -w "$2"
}
for path in /book/sandbox /book/test /book/preview /api/demo /book/api?cleanup /staff; do
  test "$(get "$path" '%{http_code}' | tail -c 3)" = 404
done
if [ "$1" = 0 ]; then
  test "$(get /book/api?webhook '')" = ready
  probe() {
    curl -sS -o /dev/null -w '%{http_code}' -H 'Host: book.gttruckparking.com' "$@" 'http://127.0.0.1:8080/book/api?webhook'
  }
  test "$(probe -I)" = 200
  test "$(probe -d '')" = 200
  test "$(probe -d '{}')" = 503
  test "$(probe -d '' -H 'x-square-hmacsha256-signature: invalid')" = 503
  test "$(probe -d '{}' -H 'Transfer-Encoding: chunked')" = 503
  test "$(get '/book/api?webhook&cleanup' '%{http_code}' | tail -c 3)" = 404
  for path in / /book; do
    test "$(get "$path" '%{redirect_url}' | tail -n 1)" = 'https://gttruckparking.com/#reserve'
  done
  test "$(get /book/api '%{http_code}' | tail -c 3)" = 404
else
  test "$(get / '%{redirect_url}' | tail -n 1)" = 'https://book.gttruckparking.com/book'
  for path in /book /book?return=1 /book/api /book/api?webhook /_next/static/demo.js; do
    test "$(get "$path" '')" = "$path|127.0.0.1|127.0.0.1||"
  done
fi
echo "Booking proxy mode $1 passed"
TEST
done
