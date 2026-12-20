<?php
declare(strict_types=1);

$envFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . '.env';
if (is_file($envFile)) {
    $values = parse_ini_file($envFile, false, INI_SCANNER_RAW);
    if ($values === false) {
        throw new RuntimeException('File .env tidak dapat dibaca.');
    }
    foreach ($values as $key => $value) {
        if (getenv($key) === false) {
            putenv($key . '=' . $value);
        }
    }
}

function db(): PDO
{
    static $pdo;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $host = getenv('DB_HOST') ?: '127.0.0.1';
    $port = getenv('DB_PORT') ?: '3306';
    $name = getenv('DB_NAME') ?: 'sewa_camping';
    $user = getenv('DB_USER') ?: 'root';
    $password = getenv('DB_PASSWORD') ?: '';
    $pdo = new PDO(
        "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4",
        $user,
        $password,
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]
    );

    return $pdo;
}

function respond(int $status, array $data): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function readJson(): array
{
    $raw = file_get_contents('php://input');
    try {
        $data = json_decode($raw === false ? '' : $raw, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        respond(400, ['error' => 'Body harus berupa JSON yang valid.']);
    }
    if (!is_array($data)) {
        respond(400, ['error' => 'Body JSON harus berupa object.']);
    }
    return $data;
}

function requireFields(array $data, array $fields): void
{
    $missing = [];
    foreach ($fields as $field) {
        if (!array_key_exists($field, $data)) {
            $missing[] = $field;
        }
    }
    if ($missing !== []) {
        respond(422, ['error' => 'Field wajib belum diisi.', 'fields' => $missing]);
    }
}

function positiveInt(mixed $value, string $field): int
{
    $parsed = filter_var($value, FILTER_VALIDATE_INT);
    if ($parsed === false || $parsed < 1) {
        respond(422, ['error' => "{$field} harus bilangan bulat lebih dari 0."]);
    }
    return $parsed;
}

function validDate(mixed $value, string $field): string
{
    if (!is_string($value)) {
        respond(422, ['error' => "{$field} harus berformat YYYY-MM-DD."]);
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    if ($date === false || $date->format('Y-m-d') !== $value) {
        respond(422, ['error' => "{$field} harus berformat YYYY-MM-DD."]);
    }
    return $value;
}

function bearerToken(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (preg_match('/^Bearer\s+([a-f0-9]{64})$/i', $header, $matches) !== 1) {
        return null;
    }
    return $matches[1];
}

function currentStaff(): array
{
    $token = bearerToken();
    if ($token === null) {
        respond(401, ['error' => 'Autentikasi diperlukan.']);
    }
    $statement = db()->prepare(
        'SELECT u.id, u.username, t.token_hash
         FROM api_tokens t
         JOIN staff_users u ON u.id = t.staff_user_id
         WHERE t.token_hash = ? AND t.expires_at > NOW()'
    );
    $statement->execute([hash('sha256', $token)]);
    $staff = $statement->fetch();
    if ($staff === false) {
        respond(401, ['error' => 'Token tidak valid atau sudah kedaluwarsa.']);
    }
    return $staff;
}

function rentalItems(PDO $pdo, int $rentalId): array
{
    $statement = $pdo->prepare(
        'SELECT e.id AS equipment_id, e.name, e.category, ri.quantity,
                e.capacity_value, e.capacity_unit
         FROM rental_items ri
         JOIN equipment e ON e.id = ri.equipment_id
         WHERE ri.rental_id = ?
         ORDER BY e.name'
    );
    $statement->execute([$rentalId]);
    return $statement->fetchAll();
}

function availableEquipment(PDO $pdo, string $from, string $to): array
{
    $statement = $pdo->prepare(
        "SELECT e.id, e.name, e.category, e.total_stock,
                e.capacity_value, e.capacity_unit,
                e.total_stock - COALESCE(SUM(
                    CASE WHEN r.id IS NULL THEN 0 ELSE ri.quantity END
                ), 0) AS available_quantity
         FROM equipment e
         LEFT JOIN rental_items ri ON ri.equipment_id = e.id
         LEFT JOIN rentals r ON r.id = ri.rental_id
             AND r.status IN ('reserved', 'collected')
             AND r.pickup_date <= ? AND r.return_date >= ?
         WHERE e.is_active = 1
         GROUP BY e.id
         ORDER BY e.name"
    );
    $statement->execute([$to, $from]);
    return $statement->fetchAll();
}

function maximumReservedQuantity(PDO $pdo, int $equipmentId): int
{
    $statement = $pdo->prepare(
        "SELECT r.pickup_date, r.return_date, ri.quantity
         FROM rental_items ri
         JOIN rentals r ON r.id = ri.rental_id
         WHERE ri.equipment_id = ? AND r.status IN ('reserved', 'collected')"
    );
    $statement->execute([$equipmentId]);
    $events = [];
    foreach ($statement->fetchAll() as $row) {
        $start = $row['pickup_date'];
        $end = (new DateTimeImmutable($row['return_date']))->modify('+1 day')->format('Y-m-d');
        $events[$start] = ($events[$start] ?? 0) + (int)$row['quantity'];
        $events[$end] = ($events[$end] ?? 0) - (int)$row['quantity'];
    }
    ksort($events);
    $current = 0;
    $maximum = 0;
    foreach ($events as $quantity) {
        $current += $quantity;
        $maximum = max($maximum, $current);
    }
    return $maximum;
}

function validateRentalItems(mixed $items): array
{
    if (!is_array($items) || $items === []) {
        respond(422, ['error' => 'Sewa harus memiliki minimal satu jenis alat.']);
    }
    $normalized = [];
    foreach ($items as $item) {
        if (!is_array($item) || !isset($item['equipment_id'], $item['quantity'])) {
            respond(422, ['error' => 'Setiap alat memerlukan equipment_id dan quantity.']);
        }
        $id = positiveInt($item['equipment_id'], 'equipment_id');
        $quantity = positiveInt($item['quantity'], 'quantity');
        if (isset($normalized[$id])) {
            respond(422, ['error' => 'Alat yang sama tidak boleh dicantumkan lebih dari sekali.']);
        }
        $normalized[$id] = $quantity;
    }
    return $normalized;
}
