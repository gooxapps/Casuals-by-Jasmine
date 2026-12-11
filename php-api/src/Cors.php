<?php
declare(strict_types=1);

namespace Cbj;

use Cbj\Config\Env;

final class Cors
{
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
        return ((int) ($_SERVER['SERVER_PORT'] ?? 0)) === 443;
    }

    public static function handle(): void
    {
        $appEnv = strtolower(Env::get('APP_ENV', 'production'));
        $forceHttps = Env::bool('FORCE_HTTPS', $appEnv === 'production');

        if ($appEnv === 'production' && $forceHttps && !self::isHttps()) {
            $host = $_SERVER['HTTP_HOST'] ?? '';
            $method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
            if ($method === 'GET' || $method === 'HEAD') {
                $uri = $_SERVER['REQUEST_URI'] ?? '/';
                if ($host !== '') {
                    header('Location: https://' . $host . $uri, true, 301);
                    exit;
                }
            }
            Response::error('HTTPS is required in production.', 403);
        }

        $allowedRaw = Env::get('ALLOWED_ORIGINS', '');
        $allowedOrigins = array_values(array_filter(array_map(
            static fn (string $o): string => rtrim(trim($o), '/'),
            explode(',', $allowedRaw)
        )));

        $appUrl = Env::get('APP_URL', '');
        if ($appUrl !== '') {
            $parsedApp = parse_url($appUrl);
            if (!empty($parsedApp['scheme']) && !empty($parsedApp['host'])) {
                $appOrigin = $parsedApp['scheme'] . '://' . $parsedApp['host']
                    . (isset($parsedApp['port']) ? ':' . $parsedApp['port'] : '');
                if (!in_array($appOrigin, $allowedOrigins, true)) {
                    $allowedOrigins[] = $appOrigin;
                }
            }
        }

        $origin = isset($_SERVER['HTTP_ORIGIN']) ? rtrim(trim((string) $_SERVER['HTTP_ORIGIN']), '/') : '';

        if ($origin !== '') {
            if (!in_array($origin, $allowedOrigins, true)) {
                Response::error('CORS origin not allowed.', 403);
            }

            header('Access-Control-Allow-Origin: ' . $origin);
            header('Access-Control-Allow-Credentials: true');
            header('Vary: Origin');
            header('Access-Control-Allow-Methods: GET, POST, PATCH, PUT, DELETE, OPTIONS');
            header('Access-Control-Allow-Headers: Authorization, Content-Type, X-Cart-Token, X-Requested-With');
            header('Access-Control-Max-Age: 86400');
        }

        if (strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET')) === 'OPTIONS') {
            http_response_code(204);
            exit;
        }
    }
}
