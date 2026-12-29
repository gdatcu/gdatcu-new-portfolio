<?php
// Monthly report of the visit counter. Needs ?key=… : the key is created on first use in
// report-key.txt next to the data files (cPanel File Manager: /home/zzspggvd/georgedatcu-stats/).
declare(strict_types=1);
require __DIR__ . '/lib.php';

header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');
header('Content-Type: text/html; charset=utf-8');

$keyFile = stats_dir() . '/report-key.txt';
if (!is_file($keyFile)) {
    file_put_contents($keyFile, bin2hex(random_bytes(16)) . "\n");
    @chmod($keyFile, 0600);
}
$key = trim((string) @file_get_contents($keyFile));
// An unreadable or damaged key file gives an empty or short key: then nobody gets in, not even with ?key=
if (strlen($key) < 32 || !is_string($_GET['key'] ?? null) || !hash_equals($key, $_GET['key'])) {
    http_response_code(404);
    exit;
}

$files = glob(stats_dir() . '/[0-9][0-9][0-9][0-9]-[0-9][0-9].json') ?: [];
rsort($files);
$e = static fn($s): string => htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8');
$cols = [];
foreach (STATS_EVENTS as $ev) {
    foreach (['en', 'ro'] as $l) {
        $cols[] = "$ev:$l";
    }
}
$top = static function (array $list): string {
    arsort($list);
    $out = '';
    foreach (array_slice($list, 0, 15, true) as $k => $v) {
        $out .= '<li>' . htmlspecialchars((string) $k, ENT_QUOTES, 'UTF-8') . ' — ' . (int) $v . '</li>';
    }
    return $out ?: '<li>none yet</li>';
};
?><!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>georgedatcu.com — visits</title></head>
<body>
<h1>georgedatcu.com — visits</h1>
<p>Counted by script.js in real browsers only (no robots, no automated tests, no cookies, no IP addresses). Times are Europe/Bucharest.</p>
<?php if (!$files): ?><p>No visits counted yet.</p><?php endif; ?>
<?php foreach ($files as $f):
    $d = json_decode((string) file_get_contents($f), true) ?: ['days' => [], 'referrers' => [], 'outbound' => []];
    $days = $d['days'] ?? [];
    krsort($days);
    $sum = array_fill_keys($cols, 0);
    foreach ($days as $row) {
        foreach ($cols as $c) {
            $sum[$c] += (int) ($row[$c] ?? 0);
        }
    }
?>
<h2><?= $e(basename($f, '.json')) ?></h2>
<table border="1" cellpadding="4">
<tr><th>Day</th><?php foreach ($cols as $c): ?><th><?= $e($c) ?></th><?php endforeach; ?></tr>
<tr><th>Total</th><?php foreach ($cols as $c): ?><th><?= (int) $sum[$c] ?></th><?php endforeach; ?></tr>
<?php foreach ($days as $day => $row): ?>
<tr><td><?= $e($day) ?></td><?php foreach ($cols as $c): ?><td><?= (int) ($row[$c] ?? 0) ?></td><?php endforeach; ?></tr>
<?php endforeach; ?>
</table>
<h3>Where visitors came from</h3><ul><?= $top($d['referrers'] ?? []) ?></ul>
<h3>Links they followed</h3><ul><?= $top($d['outbound'] ?? []) ?></ul>
<?php endforeach; ?>
</body>
</html>
