<?php
// Daily visit report, run once a day by a cPanel cron job (see README, "Daily report").
// Emails yesterday's numbers and, when a token is set up, copies the month's data file to a
// private GitHub repository and opens a GitHub issue with the same report (closing the
// previous one). It never runs over the web.
//
// Settings live next to the data files (outside the public folder):
//   daily-config.json  {"email": "...", "github_repo": "owner/name"}
//   github-token.txt   fine-grained token for that one repository (Contents + Issues: write)
//
// Usage: php daily.php [YYYY-MM-DD]      (default: yesterday, Europe/Bucharest)
//        STATS_DRY_RUN=1 prints the email instead of sending anything (used by the CI test).
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/lib.php';

$dir = stats_dir();
$cfg = json_decode((string) @file_get_contents($dir . '/daily-config.json'), true);
if (!is_array($cfg)) {
    fwrite(STDERR, "daily-config.json is missing or not valid JSON in $dir\n");
    exit(2);
}
$dry = getenv('STATS_DRY_RUN') === '1';
$day = $argv[1] ?? date('Y-m-d', strtotime('yesterday 12:00'));
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $day)) {
    fwrite(STDERR, "usage: php daily.php [YYYY-MM-DD]\n");
    exit(2);
}
$month = substr($day, 0, 7);

$months = [];
$load = static function (string $m) use (&$months): array {
    if (!isset($months[$m])) {
        $d = json_decode((string) @file_get_contents(stats_month_file($m)), true);
        $months[$m] = is_array($d) ? $d : ['days' => [], 'referrers' => [], 'outbound' => []];
    }
    return $months[$m];
};
$data = $load($month);
$rowOf = static fn(string $d): array => $load(substr($d, 0, 7))['days'][$d] ?? [];
$count = static function (array $row, string $ev, ?string $lang = null): int {
    return $lang !== null
        ? (int) ($row["$ev:$lang"] ?? 0)
        : (int) ($row["$ev:en"] ?? 0) + (int) ($row["$ev:ro"] ?? 0);
};
$nice = static fn(string $d): string => date('D j M Y', strtotime("$d 12:00"));
$short = static fn(string $d): string => date('j M', strtotime("$d 12:00"));
$top = static function (array $list, int $n = 8): string {
    arsort($list);
    $out = [];
    foreach (array_slice($list, 0, $n, true) as $k => $v) {
        $out[] = "$k $v";
    }
    return $out ? implode(', ', $out) : 'none yet';
};

$names = [
    'view' => 'Page views',
    'contact' => 'Email link clicks',
    'copy' => 'Email address copied',
    'book' => 'Booking button clicks',
    'out' => 'Links to other sites',
];
$row = $rowOf($day);
$views = $count($row, 'view');

$mtd = array_fill_keys(STATS_EVENTS, 0);
foreach ($data['days'] ?? [] as $d => $r) {
    if ($d <= $day) {
        foreach (STATS_EVENTS as $ev) {
            $mtd[$ev] += $count($r, $ev);
        }
    }
}
$week = [];
for ($i = 6; $i >= 0; $i--) {
    $d = date('Y-m-d', strtotime("$day 12:00 -$i days"));
    $week[] = $short($d) . ': ' . $count($rowOf($d), 'view');
}
$monthLine = sprintf(
    '%d page views, %d email link clicks, %d email copies, %d booking clicks, %d links to other sites',
    $mtd['view'], $mtd['contact'], $mtd['copy'], $mtd['book'], $mtd['out'],
);
$from = 'Where visitors came from this month: ' . $top($data['referrers'] ?? []);
$out = 'Links followed this month: ' . $top($data['outbound'] ?? []);

// Plain text for the email
$text = ["georgedatcu.com visits on " . $nice($day), '', sprintf('%-24s %5s %5s %6s', '', 'EN', 'RO', 'Total')];
foreach (STATS_EVENTS as $ev) {
    $text[] = sprintf('%-24s %5d %5d %6d', $names[$ev], $count($row, $ev, 'en'), $count($row, $ev, 'ro'), $count($row, $ev));
}
array_push($text, '', 'Page views, last 7 days: ' . implode(' · ', $week), "This month to $day: $monthLine", $from, $out);

// Markdown for the GitHub issue
$md = ["| | EN | RO | Total |", "|---|---:|---:|---:|"];
foreach (STATS_EVENTS as $ev) {
    $md[] = sprintf('| %s | %d | %d | %d |', $names[$ev], $count($row, $ev, 'en'), $count($row, $ev, 'ro'), $count($row, $ev));
}
array_push($md, '', '**Page views, last 7 days:** ' . implode(' · ', $week), '', "**This month to $day:** $monthLine", '', $from, '', $out,
    '', 'Counted in real browsers only: no robots, no automated tests, no cookies, no IP addresses.');
$title = 'Visits on ' . $nice($day) . ": $views page view" . ($views === 1 ? '' : 's');

function gh(string $token, string $method, string $path, ?array $body = null): array
{
    $headers = [
        "Authorization: Bearer $token",
        'Accept: application/vnd.github+json',
        'X-GitHub-Api-Version: 2022-11-28',
        'User-Agent: georgedatcu-stats',
    ];
    $payload = $body === null ? null : json_encode($body);
    if ($payload !== null) {
        $headers[] = 'Content-Type: application/json';
    }
    if (function_exists('curl_init')) {
        $c = curl_init('https://api.github.com' . $path);
        curl_setopt_array($c, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $headers,
            CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30]);
        if ($payload !== null) {
            curl_setopt($c, CURLOPT_POSTFIELDS, $payload);
        }
        $res = curl_exec($c);
        $status = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
        curl_close($c);
    } else {
        $ctx = stream_context_create(['http' => ['method' => $method, 'ignore_errors' => true, 'timeout' => 30,
            'header' => implode("\r\n", $headers), 'content' => $payload ?? '']]);
        $res = @file_get_contents('https://api.github.com' . $path, false, $ctx);
        $status = 0;
        foreach ($http_response_header ?? [] as $h) {
            if (preg_match('#^HTTP/\S+ (\d{3})#', $h, $m)) {
                $status = (int) $m[1];
            }
        }
    }
    $json = json_decode(is_string($res) ? $res : '', true);
    return [$status, is_array($json) ? $json : []];
}

$repo = (string) ($cfg['github_repo'] ?? '');
$tokenFile = $dir . '/github-token.txt';
$ghNote = 'GitHub: not set up';
if ($repo !== '' && is_file($tokenFile)) {
    $token = trim((string) file_get_contents($tokenFile));
    if ($dry) {
        $ghNote = "GitHub: would save data/$month.json and open an issue in $repo (dry run)";
    } else {
        $errors = [];
        if (is_file(stats_month_file($month))) {
            $path = "/repos/$repo/contents/data/$month.json";
            [$s, $j] = gh($token, 'GET', $path);
            $put = ['message' => "data: visits up to $day",
                'content' => base64_encode(json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n")];
            if ($s === 200 && isset($j['sha'])) {
                $put['sha'] = $j['sha'];
            }
            [$s, $j] = gh($token, 'PUT', $path, $put);
            if ($s !== 200 && $s !== 201) {
                $errors[] = "saving data/$month.json: HTTP $s " . ($j['message'] ?? '');
            }
        }
        [$s, $list] = gh($token, 'GET', "/repos/$repo/issues?state=open&per_page=50");
        if ($s === 200) {
            foreach ($list as $issue) {
                if (str_starts_with((string) ($issue['title'] ?? ''), 'Visits on ') && empty($issue['pull_request'])) {
                    gh($token, 'PATCH', "/repos/$repo/issues/{$issue['number']}", ['state' => 'closed', 'state_reason' => 'completed']);
                }
            }
        }
        [$s, $j] = gh($token, 'POST', "/repos/$repo/issues", ['title' => $title, 'body' => implode("\n", $md)]);
        if ($s !== 201) {
            $errors[] = "opening the issue: HTTP $s " . ($j['message'] ?? '');
        }
        $ghNote = $errors
            ? 'GitHub update FAILED: ' . implode('; ', $errors) . ' (the token in github-token.txt may have expired)'
            : "GitHub: data saved and issue #{$j['number']} opened in $repo";
    }
}

$keyFile = $dir . '/report-key.txt';
$report = is_file($keyFile) ? 'Full report: https://georgedatcu.com/stats/report.php?key=' . trim((string) file_get_contents($keyFile)) : '';
$body = implode("\n", $text) . "\n\n" . $ghNote . "\n" . ($report !== '' ? "$report\n" : '');
$subject = "georgedatcu.com: $views page view" . ($views === 1 ? '' : 's') . ' on ' . $short($day);
$to = (string) ($cfg['email'] ?? '');

if ($dry) {
    echo "To: $to\nSubject: $subject\n\n$body\n--- issue ---\n$title\n" . implode("\n", $md) . "\n";
    exit(0);
}
$sent = false;
if ($to !== '') {
    $sender = (string) ($cfg['from'] ?? 'me@georgedatcu.com');
    $headers = "From: georgedatcu.com stats <$sender>\r\nMIME-Version: 1.0\r\n"
        . "Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit";
    $sent = mail($to, $subject, $body, $headers, '-f' . $sender);
}
echo date('c') . " $day views=$views mail=" . ($sent ? 'sent' : 'NOT SENT') . " | $ghNote\n";
exit($sent ? 0 : 1);
