<?php
declare(strict_types=1);

namespace Cbj;

use Cbj\Config\Env;

final class Auth
{
    public const ADMIN_SESSION_COOKIE = 'cbj_admin_session';
    public const ADMIN_SESSION_TTL_SECONDS = 31536000; // 1 year
    public const CUSTOMER_SESSION_TTL_SECONDS = 604800; // 7 days

    public const ALL_ADMIN_ROLES = [
        'Super Admin',
        'Store Manager',
        'Product Manager',
        'Order Manager',
        'Content Manager',
    ];

    private static function sessionSecret(): string
    {
        $secret = Env::get('SESSION_SECRET', '');
        if ($secret !== '') {
            return $secret;
        }
        $appEnv = strtolower(Env::get('APP_ENV', 'production'));
        if ($appEnv === 'production') {
            Response::error('Server SESSION_SECRET is not configured.', 500);
        }
        return hash('sha256', __DIR__ . '|' . php_uname('n'));
    }

    public static function passwordHash(string $password): string
    {
        return password_hash($password, PASSWORD_DEFAULT);
    }

    public static function verifyPassword(string $password, string $storedHash): bool
    {
        if ($password === '' || $storedHash === '') {
            return false;
        }
        return password_verify($password, $storedHash);
    }

    public static function verifyEnvAdminPasscode(string $supplied): bool
    {
        $expected = Env::get('ADMIN_PASSCODE', '');
        if ($expected === '' || $supplied === '') {
            return false;
        }
        return hash_equals($expected, $supplied);
    }

    private static function base64UrlEncode(string $raw): string
    {
        return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
    }

    private static function base64UrlDecode(string $b64): ?string
    {
        $pad = strlen($b64) % 4;
        if ($pad > 0) {
            $b64 .= str_repeat('=', 4 - $pad);
        }
        $decoded = base64_decode(strtr($b64, '-_', '+/'), true);
        return $decoded === false ? null : $decoded;
    }

    /**
     * @param array<string, mixed> $payload
     */
    public static function signAuthToken(array $payload, int $ttlSeconds): string
    {
        $payload['exp'] = time() + $ttlSeconds;
        $json = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $encoded = self::base64UrlEncode($json === false ? '{}' : $json);
        $sig = self::base64UrlEncode(hash_hmac('sha256', $encoded, self::sessionSecret(), true));
        return $encoded . '.' . $sig;
    }

    /**
     * @return array<string, mixed>|null
     */
    public static function verifyAuthToken(string $token): ?array
    {
        $parts = explode('.', $token);
        if (count($parts) !== 2) {
            return null;
        }
        [$encoded, $sig] = $parts;
        if ($encoded === '' || $sig === '') {
            return null;
        }

        $expectedSig = self::base64UrlEncode(hash_hmac('sha256', $encoded, self::sessionSecret(), true));
        if (!hash_equals($expectedSig, $sig)) {
            return null;
        }

        $rawJson = self::base64UrlDecode($encoded);
        if ($rawJson === null) {
            return null;
        }
        $parsed = json_decode($rawJson, true);
        if (!is_array($parsed) || empty($parsed['sub']) || empty($parsed['scope']) || empty($parsed['exp'])) {
            return null;
        }
        if ((int) $parsed['exp'] < time()) {
            return null;
        }
        return $parsed;
    }

    public static function extractBearerToken(): ?string
    {
        $candidates = [
            $_SERVER['HTTP_AUTHORIZATION'] ?? null,
            $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? null,
        ];

        if (function_exists('getallheaders')) {
            $headers = getallheaders();
            if (is_array($headers)) {
                foreach ($headers as $k => $v) {
                    if (strcasecmp((string) $k, 'Authorization') === 0) {
                        $candidates[] = $v;
                    }
                }
            }
        }

        foreach ($candidates as $header) {
            if (!is_string($header)) {
                continue;
            }
            if (preg_match('/^Bearer\s+(.+)$/i', trim($header), $m)) {
                $tok = trim($m[1]);
                if ($tok !== '' && $tok !== 'null' && $tok !== 'undefined') {
                    return $tok;
                }
            }
        }
        return null;
    }

    /**
     * @return array{token: string, source: 'bearer'|'cookie'}|null
     */
    public static function extractAdminTokenFromRequest(): ?array
    {
        $bearer = self::extractBearerToken();
        if ($bearer !== null) {
            return ['token' => $bearer, 'source' => 'bearer'];
        }
        $cookieToken = $_COOKIE[self::ADMIN_SESSION_COOKIE] ?? '';
        if (is_string($cookieToken)) {
            $trimmed = trim($cookieToken);
            if ($trimmed !== '' && $trimmed !== 'null' && $trimmed !== 'undefined') {
                return ['token' => $trimmed, 'source' => 'cookie'];
            }
        }
        return null;
    }

    public static function setAdminSessionCookie(string $token): void
    {
        $https = Cors::isHttps();
        $parts = [
            self::ADMIN_SESSION_COOKIE . '=' . rawurlencode($token),
            'Path=/',
            'Max-Age=' . self::ADMIN_SESSION_TTL_SECONDS,
            'HttpOnly',
            $https ? 'SameSite=None' : 'SameSite=Lax',
        ];
        if ($https) {
            $parts[] = 'Secure';
            $parts[] = 'Partitioned';
        }
        header('Set-Cookie: ' . implode('; ', $parts), false);
    }

    public static function clearAdminSessionCookie(): void
    {
        $https = Cors::isHttps();
        $parts = [
            self::ADMIN_SESSION_COOKIE . '=',
            'Path=/',
            'Max-Age=0',
            'HttpOnly',
            $https ? 'SameSite=None' : 'SameSite=Lax',
        ];
        if ($https) {
            $parts[] = 'Secure';
            $parts[] = 'Partitioned';
        }
        header('Set-Cookie: ' . implode('; ', $parts), false);
    }

    public static function createAdminSessionRecord(string $adminId, string $email = '', string $role = 'Super Admin'): string
    {
        $token = 'cbj_adm_' . bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $token);
        $expiresAt = gmdate('Y-m-d H:i:s', time() + self::ADMIN_SESSION_TTL_SECONDS);

        Database::execute(
            'INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at, last_seen_at)
             VALUES (?, ?, ?, ?, UTC_TIMESTAMP())',
            [Mappers::uuid('asess'), $adminId, $tokenHash, $expiresAt]
        );

        return $token;
    }

    public static function revokeAdminSessionToken(?string $token): void
    {
        if (!$token) {
            return;
        }
        try {
            Database::execute('DELETE FROM admin_sessions WHERE token_hash = ?', [hash('sha256', $token)]);
        } catch (\Throwable) {
            // ignore
        }
    }

    private static function isSafeCookieMutation(): bool
    {
        $method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
        if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
            return true;
        }
        $xrw = (string) ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '');
        if ($xrw === 'XMLHttpRequest') {
            return true;
        }
        $host = trim(explode(',', (string) ($_SERVER['HTTP_X_FORWARDED_HOST'] ?? ($_SERVER['HTTP_HOST'] ?? '')))[0]);
        $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
        if ($origin !== '' && $host !== '') {
            $parsed = parse_url($origin);
            $originHost = ($parsed['host'] ?? '') . (isset($parsed['port']) ? ':' . $parsed['port'] : '');
            return $originHost === $host;
        }
        return false;
    }

    /**
     * @return array{admin: array<string, mixed>, token: string, source: 'bearer'|'cookie'}|null
     */
    public static function resolveAdminFromRequest(): ?array
    {
        $extracted = self::extractAdminTokenFromRequest();
        if ($extracted === null) {
            return null;
        }

        $token = $extracted['token'];
        $source = $extracted['source'];

        if (str_starts_with($token, 'cbj_adm_')) {
            $tokenHash = hash('sha256', $token);
            $row = Database::queryOne(
                'SELECT s.id AS session_id, s.expires_at, s.last_seen_at,
                        u.id, u.email, u.name, u.role, u.is_active
                 FROM admin_sessions s
                 JOIN admin_users u ON u.id = s.admin_id
                 WHERE s.token_hash = ?',
                [$tokenHash]
            );
            if ($row === null) {
                return null;
            }
            $expTs = strtotime((string) $row['expires_at'] . ' UTC');
            if ($expTs === false || $expTs <= time()) {
                Database::execute('DELETE FROM admin_sessions WHERE id = ?', [$row['session_id']]);
                return null;
            }
            if (!Mappers::asBool($row['is_active'])) {
                return null;
            }

            $lastSeenTs = strtotime((string) ($row['last_seen_at'] ?? '') . ' UTC');
            if ($lastSeenTs === false || (time() - $lastSeenTs) > 3600) {
                $nextExp = gmdate('Y-m-d H:i:s', time() + self::ADMIN_SESSION_TTL_SECONDS);
                Database::execute(
                    'UPDATE admin_sessions SET last_seen_at = UTC_TIMESTAMP(), expires_at = ? WHERE id = ?',
                    [$nextExp, $row['session_id']]
                );
            }

            return [
                'token' => $token,
                'source' => $source,
                'admin' => [
                    'id' => (string) $row['id'],
                    'email' => (string) $row['email'],
                    'name' => (string) $row['name'],
                    'role' => (string) $row['role'],
                ],
            ];
        }

        $payload = self::verifyAuthToken($token);
        if ($payload === null || ($payload['scope'] ?? '') !== 'admin') {
            return null;
        }
        $user = Database::queryOne(
            'SELECT id, email, name, role, is_active FROM admin_users WHERE id = ?',
            [(string) $payload['sub']]
        );
        if ($user === null || !Mappers::asBool($user['is_active'])) {
            return null;
        }

        return [
            'token' => $token,
            'source' => $source,
            'admin' => [
                'id' => (string) $user['id'],
                'email' => (string) $user['email'],
                'name' => (string) $user['name'],
                'role' => (string) $user['role'],
            ],
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    public static function optionalCustomer(): ?array
    {
        $token = self::extractBearerToken();
        if ($token === null) {
            return null;
        }
        $payload = self::verifyAuthToken($token);
        if ($payload === null || ($payload['scope'] ?? '') !== 'customer') {
            return null;
        }
        $row = Database::queryOne(
            'SELECT id, email, full_name, phone, is_active FROM customers WHERE id = ?',
            [(string) $payload['sub']]
        );
        if ($row === null || !Mappers::asBool($row['is_active'])) {
            return null;
        }
        return [
            'id' => (string) $row['id'],
            'email' => (string) $row['email'],
            'full_name' => (string) $row['full_name'],
            'phone' => (string) $row['phone'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function requireCustomer(): array
    {
        $token = self::extractBearerToken();
        if ($token === null) {
            Response::error('Authentication required', 401);
        }
        $payload = self::verifyAuthToken($token);
        if ($payload === null || ($payload['scope'] ?? '') !== 'customer') {
            Response::error('Invalid or expired customer session', 401);
        }
        $row = Database::queryOne(
            'SELECT id, email, full_name, phone, is_active FROM customers WHERE id = ?',
            [(string) $payload['sub']]
        );
        if ($row === null || !Mappers::asBool($row['is_active'])) {
            Response::error('Account is disabled or unavailable', 403);
        }
        return [
            'id' => (string) $row['id'],
            'email' => (string) $row['email'],
            'full_name' => (string) $row['full_name'],
            'phone' => (string) $row['phone'],
        ];
    }

    /**
     * @param array<int, string>|null $allowedRoles
     * @return array<string, mixed>
     */
    public static function requireAdmin(?array $allowedRoles = null): array
    {
        $resolved = self::resolveAdminFromRequest();
        if ($resolved === null) {
            Response::error('Admin authentication required', 401);
        }
        if ($resolved['source'] === 'cookie' && !self::isSafeCookieMutation()) {
            Response::error('Cross-site request blocked for security.', 403);
        }
        $admin = $resolved['admin'];
        if ($allowedRoles !== null && count($allowedRoles) > 0 && !in_array($admin['role'], $allowedRoles, true)) {
            Response::error('Requires role: ' . implode(' or ', $allowedRoles), 403);
        }
        return $admin;
    }

    /**
     * @return array<string, mixed>
     */
    public static function requireSuperAdmin(): array
    {
        return self::requireAdmin(['Super Admin']);
    }

    /**
     * @return array{scope: 'admin'|'customer', user: array<string, mixed>}
     */
    public static function requireAuth(): array
    {
        $adminResolved = self::resolveAdminFromRequest();
        if ($adminResolved !== null) {
            return ['scope' => 'admin', 'user' => $adminResolved['admin']];
        }
        $customer = self::optionalCustomer();
        if ($customer !== null) {
            return ['scope' => 'customer', 'user' => $customer];
        }
        Response::error('Authentication required', 401);
        exit;
    }

    public static function clientIp(): string
    {
        $fwd = (string) ($_SERVER['HTTP_X_FORWARDED_FOR'] ?? '');
        if ($fwd !== '') {
            return trim(explode(',', $fwd)[0]);
        }
        return (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    }

    /**
     * @param array<string, mixed> $details
     */
    public static function recordAuditLog(
        string $actorType,
        string $actorId,
        string $actorEmail,
        string $action,
        string $resourceType,
        string $resourceId,
        array $details = []
    ): void {
        try {
            Database::execute(
                'INSERT INTO audit_logs (id, actor_type, actor_id, actor_email, action, resource_type, resource_id, details_json, ip_address)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    Mappers::uuid('aud'),
                    $actorType,
                    $actorId,
                    $actorEmail,
                    $action,
                    $resourceType,
                    $resourceId,
                    json_encode($details, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: '{}',
                    self::clientIp(),
                ]
            );
        } catch (\Throwable) {
            // do not fail business operation on audit log error
        }
    }
}
