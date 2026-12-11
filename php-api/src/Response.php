<?php
declare(strict_types=1);

namespace Cbj;

final class Response
{
    private static ?string $rawBodyCache = null;

    public static function rawBody(): string
    {
        if (self::$rawBodyCache === null) {
            $input = file_get_contents('php://input');
            self::$rawBodyCache = $input === false ? '' : $input;
        }
        return self::$rawBodyCache;
    }

    /**
     * @return array<string, mixed>
     */
    public static function jsonBody(): array
    {
        $raw = self::rawBody();
        if (trim($raw) === '') {
            return is_array($_POST) ? $_POST : [];
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

    /**
     * @param mixed $data
     */
    public static function json($data, int $status = 200, array $extraHeaders = []): void
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        foreach ($extraHeaders as $k => $v) {
            header("{$k}: {$v}");
        }
        $encoded = json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        echo $encoded === false ? '{}' : $encoded;
        exit;
    }

    public static function error(string $message, int $status = 400): void
    {
        self::json(['error' => $message], $status);
    }

    public static function text(string $content, int $status = 200, string $contentType = 'text/plain; charset=utf-8'): void
    {
        http_response_code($status);
        header('Content-Type: ' . $contentType);
        echo $content;
        exit;
    }
}
