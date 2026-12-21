#!/usr/bin/env bash
# Tests stats/hit.php and stats/report.php with PHP's built-in server (no Hostico needed).
set -euo pipefail
export STATS_DIR="$(mktemp -d)"
export STATS_ALLOW_ORIGIN="http://127.0.0.1:8091"
php -S 127.0.0.1:8091 -t . > /tmp/php.log 2>&1 &
PHP_PID=$!
trap 'kill $PHP_PID' EXIT
for i in $(seq 1 20); do curl -s -o /dev/null http://127.0.0.1:8091/robots.txt && break; sleep 0.3; done

UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
post() { curl -s -o /dev/null -w '%{http_code}' -A "$1" -H "Origin: $2" --data "$3" http://127.0.0.1:8091/stats/hit.php; }
expect() { if [ "$2" != "$3" ]; then echo "::error::$1: expected $3, got $2"; cat /tmp/php.log; exit 1; fi; echo "ok  $1"; }

expect "page view is counted"            "$(post "$UA" "$STATS_ALLOW_ORIGIN" 'e=view&p=en&r=www.linkedin.com')" 204
expect "second view, Romanian page"      "$(post "$UA" "$STATS_ALLOW_ORIGIN" 'e=view&p=ro')" 204
expect "contact click is counted"        "$(post "$UA" "$STATS_ALLOW_ORIGIN" 'e=contact&p=en')" 204
expect "outbound link is counted"        "$(post "$UA" "$STATS_ALLOW_ORIGIN" 'e=out&p=en&t=github.com')" 204
expect "unknown event is refused"        "$(post "$UA" "$STATS_ALLOW_ORIGIN" 'e=hack&p=en')" 400
expect "other sites cannot count"        "$(post "$UA" "https://evil.example" 'e=view&p=en')" 403
expect "robots answered, not counted"    "$(post "Googlebot/2.1" "$STATS_ALLOW_ORIGIN" 'e=view&p=en')" 204
expect "GET is not allowed"              "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8091/stats/hit.php)" 405
expect "lib.php has no output on its own" "$(curl -s http://127.0.0.1:8091/stats/lib.php | wc -c | tr -d ' ')" 0

f="$STATS_DIR/$(TZ=Europe/Bucharest date +%Y-%m).json"
php -r '
  $d = json_decode(file_get_contents($argv[1]), true); $day = end($d["days"]);
  $want = ["view:en" => 1, "view:ro" => 1, "contact:en" => 1, "out:en" => 1];
  foreach ($want as $k => $v) if (($day[$k] ?? 0) !== $v) { fwrite(STDERR, "count $k = " . ($day[$k] ?? 0) . ", expected $v\n"); exit(1); }
  if (($d["referrers"]["linkedin.com"] ?? 0) !== 1 || ($d["referrers"]["direct"] ?? 0) !== 1) { fwrite(STDERR, "referrers wrong\n"); exit(1); }
  if (($d["outbound"]["github.com"] ?? 0) !== 1) { fwrite(STDERR, "outbound wrong\n"); exit(1); }
  if (str_contains(file_get_contents($argv[1]), "127.0.0.1")) { fwrite(STDERR, "an IP address was stored\n"); exit(1); }
' "$f" && echo "ok  counts, referrers and outbound links stored, robot and refused hits not counted, no IP stored"

expect "report without key is hidden"   "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8091/stats/report.php)" 404
KEY="$(tr -d '\n' < "$STATS_DIR/report-key.txt")"
expect "report with a wrong key"        "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:8091/stats/report.php?key=wrong")" 404
curl -s "http://127.0.0.1:8091/stats/report.php?key=$KEY" | grep -q "linkedin.com — 1" && echo "ok  report shows the counts"
