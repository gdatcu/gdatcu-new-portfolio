<?php
// Shared by hit.php and report.php. Counts are kept per month in JSON files OUTSIDE the
// public web folder (one level above it), so nobody can download them over the web.
// STATS_DIR overrides the location (used by the CI test).
declare(strict_types=1);
date_default_timezone_set('Europe/Bucharest');

const STATS_EVENTS = ['view', 'contact', 'copy', 'book', 'out'];

function stats_dir(): string
{
    $dir = getenv('STATS_DIR') ?: dirname(__DIR__, 2) . '/georgedatcu-stats';
    if (!is_dir($dir)) {
        @mkdir($dir, 0750, true);
    }
    return $dir;
}

function stats_month_file(string $month): string
{
    return stats_dir() . '/' . $month . '.json';
}
