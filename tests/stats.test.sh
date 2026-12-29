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

# A damaged month file is never replaced by an empty month
cp "$f" "$f.bak"
printf '{"days": {"2026-12-01": {"view:en"' > "$f"
expect "damaged data file: the hit is refused" "$(post "$UA" "$STATS_ALLOW_ORIGIN" 'e=view&p=en')" 500
expect "damaged data file is left as it was"   "$(cat "$f")" '{"days": {"2026-12-01": {"view:en"'
mv "$f.bak" "$f"

expect "report without key is hidden"   "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8091/stats/report.php)" 404
KEY="$(tr -d '\n' < "$STATS_DIR/report-key.txt")"
expect "report with a wrong key"        "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:8091/stats/report.php?key=wrong")" 404
curl -s "http://127.0.0.1:8091/stats/report.php?key=$KEY" | grep -q "linkedin.com — 1" && echo "ok  report shows the counts"
cp "$STATS_DIR/report-key.txt" "$STATS_DIR/report-key.bak"
: > "$STATS_DIR/report-key.txt"
expect "empty key file: ?key= is refused" "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:8091/stats/report.php?key=")" 404
expect "empty key file: no key is refused" "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8091/stats/report.php)" 404
mv "$STATS_DIR/report-key.bak" "$STATS_DIR/report-key.txt"

# Visit report (run by cron on the server): dry run prints the email and the issue instead of sending
expect "daily report cannot be run over the web" "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8091/stats/daily.php)" 404
echo '{"email": "test@example.com", "github_repo": "gdatcu/example-stats", "frequency": "daily"}' > "$STATS_DIR/daily-config.json"
echo 'not-a-real-token' > "$STATS_DIR/github-token.txt"
OUT="$(STATS_DRY_RUN=1 php stats/daily.php "$(TZ=Europe/Bucharest date +%F)")"
has() { if ! grep -Eq -- "$2" <<< "$OUT"; then echo "::error::daily report: $1"; echo "$OUT"; exit 1; fi; echo "ok  daily report: $1"; }
has "goes to the configured address"        '^To: test@example\.com$'
has "subject gives the page views"          '^Subject: georgedatcu\.com: 2 page views on '
has "table splits English and Romanian"     '^Page views +1 +1 +2$'
has "counts email clicks and links out"     '^Email link clicks +1 +0 +1$'
has "lists where visitors came from"        'Where visitors came from this month: .*linkedin\.com 1'
has "lists the last 7 days"                 '^Page views, last 7 days: .*: 2$'
has "would update the private repo"        'would save data/[0-9-]+\.json and open an issue in gdatcu/example-stats'
has "links the full report with its key"   "Full report: https://georgedatcu\\.com/stats/report\\.php\\?key=$KEY"
has "issue has a Markdown table"           '^\| Page views \| 1 \| 1 \| 2 \|$'
grep -q 'not-a-real-token' <<< "$OUT" && { echo "::error::daily report shows the GitHub token"; exit 1; }
echo "ok  daily report never shows the token"

# Weekly (the default): Monday's run covers the previous Monday to Sunday, other days send nothing
echo '{"email": "test@example.com", "github_repo": "gdatcu/example-stats"}' > "$STATS_DIR/daily-config.json"
OUT="$(STATS_DRY_RUN=1 php stats/daily.php "$(TZ=Europe/Bucharest date +%F)")"
has "weekly: subject gives the week's page views" '^Subject: georgedatcu\.com: 2 page views, '
has "weekly: table adds up the 7 days"            '^Page views +1 +1 +2$'
has "weekly: compares with the previous week"     '^Previous week: 0 page views$'
has "weekly: issue title names the week"          '^Visits, week of .+: 2 page views$'
OUT="$(STATS_DRY_RUN=1 STATS_TODAY=2026-12-23 php stats/daily.php)"
has "weekly: sends nothing on other days"         'nothing to send on 2026-12-23 \(next one on Monday\)'
OUT="$(STATS_DRY_RUN=1 STATS_TODAY=2026-12-28 php stats/daily.php)"
has "weekly: Monday covers Monday to Sunday"      '^Subject: georgedatcu\.com: [0-9]+ page views?, 21–27 Dec 2026$'
OUT="$(STATS_DRY_RUN=1 STATS_TODAY=2027-01-04 php stats/daily.php)"
has "weekly: a week across the new year"          '^Subject: georgedatcu\.com: [0-9]+ page views?, 28 Dec 2026 – 3 Jan 2027$'
rm -f "$STATS_DIR/daily-config.json"
if php stats/daily.php > /dev/null 2>&1; then echo "::error::daily report ran without settings"; exit 1; fi
echo "ok  daily report stops when daily-config.json is missing"

# Sending: the host disables PHP mail(), so the report logs in to a mail server (a fake one here)
rm -f "$STATS_DIR/github-token.txt"
echo 'secret-smtp-pass' > "$STATS_DIR/smtp-password.txt"
echo '{"email": "test@example.com", "from": "stats@example.com", "frequency": "daily", "smtp": {"host": "127.0.0.1", "port": 2525, "secure": "none", "user": "stats@example.com"}}' > "$STATS_DIR/daily-config.json"
php tests/fake-smtp.php 2525 "$STATS_DIR/smtp.txt" &
SMTP_PID=$!
sleep 0.5
SENT="$(php stats/daily.php "$(TZ=Europe/Bucharest date +%F)")" || { echo "::error::daily report: sending failed: $SENT"; exit 1; }
wait "$SMTP_PID"
GOT="$(cat "$STATS_DIR/smtp.txt")"
MSG="$(cat "$STATS_DIR/smtp.txt.msg")"
sent() { if ! grep -Eq -- "$2" <<< "$3"; then echo "::error::daily email: $1"; echo "$3"; exit 1; fi; echo "ok  daily email: $1"; }
sent "log line says it was sent"             'mail=sent to test@example\.com' "$SENT"
sent "logs in with the mailbox and password" '^login user=stats@example\.com pass=secret-smtp-pass$' "$GOT"
sent "goes to the configured address"        '^RCPT TO:<test@example\.com>' "$GOT"
sent "comes from the report mailbox"         '^From: georgedatcu\.com stats <stats@example\.com>' "$MSG"
SUBJ="$(grep -m1 '^Subject: ' <<< "$MSG" | tr -d '\r' | sed -E 's/^Subject: =\?UTF-8\?B\?(.*)\?=$/\1/' | base64 -d)"
sent "subject gives the page views"          '^georgedatcu\.com: 2 page views on ' "$SUBJ"
BODY="$(tr -d '\r' < "$STATS_DIR/smtp.txt.msg" | sed '1,/^$/d' | base64 -d)"
sent "body has the EN/RO table"              '^Page views +1 +1 +2$' "$BODY"
sent "body links the full report"            'report\.php\?key=' "$BODY"
grep -q 'secret-smtp-pass' <<< "$SENT" && { echo "::error::daily report shows the mail password"; exit 1; }
echo "ok  daily email: the password never appears in the log"

echo '{"email": "test@example.com", "from": "stats@example.com", "smtp": {"host": "127.0.0.1", "port": 2599, "secure": "none"}}' > "$STATS_DIR/daily-config.json"
if FAIL="$(php stats/daily.php "$(TZ=Europe/Bucharest date +%F)")"; then echo "::error::daily report claimed success with no mail server"; exit 1; fi
sent "a mail server that does not answer is reported" 'mail=NOT SENT \(cannot connect to tcp://127\.0\.0\.1:2599' "$FAIL"
echo '{"email": "test@example.com"}' > "$STATS_DIR/daily-config.json"
if FAIL="$(php -d disable_functions=mail stats/daily.php "$(TZ=Europe/Bucharest date +%F)")"; then echo "::error::daily report claimed success with mail() disabled"; exit 1; fi
sent "disabled mail() is reported, not silent" 'mail=NOT SENT \(PHP mail\(\) is disabled' "$FAIL"
