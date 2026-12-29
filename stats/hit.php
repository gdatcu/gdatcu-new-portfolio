<?php
// Cookie-free visit counter for georgedatcu.com.
// script.js sends one small POST per page view and per contact click. Nothing personal is
// stored: no IP addresses, no cookies, no user agents. Only daily totals per event and
// language, plus the host name of the referring site and of followed outbound links.
declare(strict_types=1);
require __DIR__ . '/lib.php';

header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    header('Allow: POST');
    exit;
}
// Only the site itself may count (browsers always send Origin with sendBeacon POSTs)
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (!preg_match('#^https://(www\.)?georgedatcu\.com$#', $origin) && getenv('STATS_ALLOW_ORIGIN') !== $origin) {
    http_response_code(403);
    exit;
}
// Known robots and automation are answered but not counted
$ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
if ($ua === '' || preg_match('/bot|crawl|spider|slurp|headless|lighthouse|playwright|puppeteer|curl|wget|python|httpclient|java\/|go-http|preview|scan/i', $ua)) {
    http_response_code(204);
    exit;
}

$raw = (string) file_get_contents('php://input', false, null, 0, 512);
parse_str($raw, $in);
$event = is_string($in['e'] ?? null) ? $in['e'] : '';
if (!in_array($event, STATS_EVENTS, true)) {
    http_response_code(400);
    exit;
}
$lang = ($in['p'] ?? '') === 'ro' ? 'ro' : 'en';
$host = static function ($v): string {
    $v = is_string($v) ? strtolower($v) : '';
    return preg_match('/^[a-z0-9.-]{1,60}$/', $v) ? (string) preg_replace('/^www\./', '', $v) : '';
};

$file = stats_month_file(date('Y-m'));
$fh = @fopen($file, 'c+');
if ($fh === false) {
    http_response_code(500);
    exit;
}
flock($fh, LOCK_EX);
$old = (string) stream_get_contents($fh);
$data = json_decode($old, true);
if (!is_array($data)) {
    if (trim($old) !== '') {
        // A damaged file is left as it is for a person to look at, never replaced by an empty month
        flock($fh, LOCK_UN);
        fclose($fh);
        http_response_code(500);
        exit;
    }
    $data = ['days' => [], 'referrers' => [], 'outbound' => []];
}
$day = date('Y-m-d');
$key = $event . ':' . $lang;
$data['days'][$day][$key] = ($data['days'][$day][$key] ?? 0) + 1;

$bump = static function (array &$list, string $name): void {
    if ($name === '') {
        return;
    }
    if (!isset($list[$name]) && count($list) >= 200) {
        $name = 'other';
    }
    $list[$name] = ($list[$name] ?? 0) + 1;
};
if ($event === 'view') {
    $bump($data['referrers'], $host($in['r'] ?? '') ?: 'direct');
}
if ($event === 'out') {
    $bump($data['outbound'], $host($in['t'] ?? ''));
}

// Encode first and write over the old content, so a failure never leaves an empty file behind
$json = json_encode($data, JSON_PRETTY_PRINT);
if ($json === false) {
    flock($fh, LOCK_UN);
    fclose($fh);
    http_response_code(500);
    exit;
}
rewind($fh);
fwrite($fh, $json);
ftruncate($fh, strlen($json));
fflush($fh);
flock($fh, LOCK_UN);
fclose($fh);
http_response_code(204);
