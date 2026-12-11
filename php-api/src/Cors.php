<?php
declare(strict_types=1);

namespace Cbj;

use Cbj\Config\Env;

final class Cors
{
    public const ALLOWED_METHODS = 'GET, HEAD, POST, PATCH, PUT, DELETE, OPTIONS';
    public const ALLOWED_HEADERS = 'Authorization, Content-Type, X-Cart-Token, X-Requested-With, Accept, Cache-Control, Pragma';
    public const EXPOSE_HEADERS = 'Content-Disposition';

    public static function isHttps(): bool
    {
        if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
            return true;
        }
        $forwardedProto = strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
        if (str_contains($forwardedProto, 'https')) {
            return true;
        }
        $forwardedSsl = strtolower((string) ($_SERVER['HTTP_X_FORWARDED_SSL'] ?? ''));
        if ($forwardedSsl === 'on') {
            return true;
        }
        if (strtolower((string) ($_SERVER['REQUEST_SCHEME'] ?? '')) === 'https') {
            return true;
        }
        $cfVisitor = (string) ($_SERVER['HTTP_CF_VISITOR'] ?? '');
        if ($cfVisitor !== '' && str_contains(strtolower($cfVisitor), '"scheme":"https"')) {
            return true;
        }
        return ((int) ($_SERVER['SERVER_PORT'] ?? 0)) === 443;
    }

    /**
     * Normalize an explicit HTTP/HTTPS origin (scheme://host[:port]).
     * Wildcards (*) and malformed origins are strictly rejected.
     */
    public static function normalizeOrigin(string $rawOrigin): ?string
    {
        $trimmed = rtrim(trim($rawOrigin), '/');
        if ($trimmed === '' || str_contains($trimmed, '*')) {
            return null;
        }

        $parsed = parse_url($trimmed);
        if ($parsed === false || empty($parsed['scheme']) || empty($parsed['host'])) {
            return null;
        }
        if (isset($parsed['user']) || isset($parsed['pass']) || isset($parsed['query']) || isset($parsed['fragment'])) {
            return null;
        }

        $scheme = strtolower((string) $parsed['scheme']);
        if ($scheme !== 'http' && $scheme !== 'https') {
            return null;
        }

        $host = strtolower((string) $parsed['host']);
        $port = isset($parsed['port']) ? ':' . (int) $parsed['port'] : '';

        return $scheme . '://' . $host . $port;
    }

    /**
     * @return array<int, string>
     */
    public static function allowedOrigins(): array
    {
        $allowedOrigins = [];

        $allowedRaw = Env::get('ALLOWED_ORIGINS', '');
        foreach (explode(',', $allowedRaw) as $candidate) {
            $normalized = self::normalizeOrigin($candidate);
            if ($normalized !== null && !in_array($normalized, $allowedOrigins, true)) {
                $allowedOrigins[] = $normalized;
            }
        }

        $appUrl = Env::get('APP_URL', '');
        if ($appUrl !== '') {
            $normalizedAppOrigin = self::normalizeOrigin($appUrl);
            if ($normalizedAppOrigin !== null && !in_array($normalizedAppOrigin, $allowedOrigins, true)) {
                $allowedOrigins[] = $normalizedAppOrigin;
            }
        }

        return $allowedOrigins;
    }

    public static function handle(): void
    {
        $appEnv = strtolower(Env::get('APP_ENV', 'production'));
        $forceHttps = Env::bool('FORCE_HTTPS', $appEnv === 'production');
        $method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

        if ($appEnv === 'production' && $forceHttps && !self::isHttps()) {
            $host = $_SERVER['HTTP_HOST'] ?? '';
            if ($method === 'GET' || $method === 'HEAD') {
                $uri = $_SERVER['REQUEST_URI'] ?? '/';
                if ($host !== '') {
                    header('Location: https://' . $host . $uri, true, 301);
                    exit;
                }
            }
            Response::error('HTTPS is required in production.', 403);
        }

        header('Vary: Origin');

        $allowedOrigins = self::allowedOrigins();
        $rawOrigin = trim((string) ($_SERVER['HTTP_ORIGIN'] ?? ''));

        if ($rawOrigin !== '') {
            $normalizedOrigin = self::normalizeOrigin($rawOrigin);
            if ($normalizedOrigin === null || !in_array($normalizedOrigin, $allowedOrigins, true)) {
                Response::error('CORS origin not allowed.', 403);
            }

            // Never emit wildcard *; echo exact allowlisted origin with credentials enabled
            header('Access-Control-Allow-Origin: ' . $normalizedOrigin);
            header('Access-Control-Allow-Credentials: true');
            header('Access-Control-Allow-Methods: ' . self::ALLOWED_METHODS);
            header('Access-Control-Allow-Headers: ' . self::ALLOWED_HEADERS);
            header('Access-Control-Expose-Headers: ' . self::EXPOSE_HEADERS);
            header('Access-Control-Max-Age: 86400');
        }

        if ($method === 'OPTIONS') {
            http_response_code(204);
            exit;
        }
    }
}
