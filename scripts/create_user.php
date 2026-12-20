<?php
declare(strict_types=1);

require dirname(__DIR__) . '/src/bootstrap.php';

if (PHP_SAPI !== 'cli' || $argc !== 2) {
    fwrite(STDERR, "Pemakaian: php scripts/create_user.php <username>\n");
    exit(1);
}

$username = trim($argv[1]);
if (preg_match('/^[a-zA-Z0-9._-]{3,60}$/', $username) !== 1) {
    fwrite(STDERR, "Username harus 3-60 karakter: huruf, angka, titik, garis bawah, atau tanda hubung.\n");
    exit(1);
}

fwrite(STDOUT, "Password staf (minimal 8 karakter): ");
$password = fgets(STDIN);
if ($password === false) {
    fwrite(STDERR, "\nPassword tidak terbaca.\n");
    exit(1);
}
$password = rtrim($password, "\r\n");
if (strlen($password) < 8 || strlen($password) > 72) {
    fwrite(STDERR, "Password harus 8-72 byte.\n");
    exit(1);
}

$statement = db()->prepare('INSERT INTO staff_users (username, password_hash) VALUES (?, ?)');
try {
    $statement->execute([$username, password_hash($password, PASSWORD_DEFAULT)]);
} catch (PDOException $error) {
    if ($error->getCode() === '23000') {
        fwrite(STDERR, "Username sudah digunakan.\n");
        exit(1);
    }
    throw $error;
}
fwrite(STDOUT, "Akun staf {$username} berhasil dibuat.\n");
