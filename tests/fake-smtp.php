<?php
// Minimal mail server for tests/stats.test.sh: accepts one message on 127.0.0.1:<port>,
// writes the commands it got (with the decoded login) to <file> and the message to <file>.msg.
// Usage: php tests/fake-smtp.php <port> <file>
$srv = stream_socket_server('tcp://127.0.0.1:' . $argv[1], $errno, $errstr);
if ($srv === false) {
    fwrite(STDERR, "fake-smtp: $errstr\n");
    exit(1);
}
$c = stream_socket_accept($srv, 30);
if ($c === false) {
    exit(1);
}
$say = static fn(string $l) => fwrite($c, $l . "\r\n");
$say('220 fake ESMTP');
$inData = false;
$log = '';
$msg = '';
while (($line = fgets($c)) !== false) {
    if ($inData) {
        if (rtrim($line, "\r\n") === '.') {
            $inData = false;
            $say('250 queued');
        } else {
            $msg .= $line;
        }
        continue;
    }
    $log .= $line;
    $cmd = strtoupper(substr(trim($line), 0, 4));
    if ($cmd === 'EHLO') {
        $say('250-fake');
        $say('250 AUTH LOGIN');
    } elseif ($cmd === 'AUTH') {
        $say('334 VXNlcm5hbWU6');
        $user = base64_decode(trim((string) fgets($c)));
        $say('334 UGFzc3dvcmQ6');
        $pass = base64_decode(trim((string) fgets($c)));
        $log .= "login user=$user pass=$pass\n";
        $say('235 ok');
    } elseif ($cmd === 'DATA') {
        $inData = true;
        $say('354 go on');
    } elseif ($cmd === 'QUIT') {
        $say('221 bye');
        break;
    } else {
        $say('250 ok');
    }
}
file_put_contents($argv[2], $log);
file_put_contents($argv[2] . '.msg', $msg);
