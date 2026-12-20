<?php
declare(strict_types=1);

$_SERVER['REQUEST_URI'] = '/';
ob_start();
require dirname(__DIR__) . '/public/index.php';
ob_end_clean();

$cases = [
    'coding request is blocked' => isCodingRequest('Tolong buatkan kode PHP untuk API sewa ini.'),
    'scripting request is blocked' => isCodingRequest('Bikin script Python sekarang.'),
    'case-study question is allowed' => !isCodingRequest('Berapa stok tas camping 60 liter?'),
    'code-formatted answer is blocked' => containsCodeOutput("```php\n<?php echo 1;\n```"),
    'plain case-study answer is allowed' => !containsCodeOutput('Stok tas total adalah 5 unit.'),
    'out-of-scope response is marked' => outOfScopeChatReply()['in_scope'] === false,
];

$failed = false;
foreach ($cases as $name => $passed) {
    echo ($passed ? 'PASS ' : 'FAIL ') . $name . PHP_EOL;
    $failed = $failed || !$passed;
}

exit($failed ? 1 : 0);
