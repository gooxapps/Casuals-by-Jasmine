<?php
declare(strict_types=1);

namespace Cbj\Routes;

use Cbj\Auth;
use Cbj\Database;
use Cbj\Mappers;
use Cbj\Response;

final class MediaRoutes
{
    private const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4MB

    private const ALLOWED_MIME_TO_EXT = [
        'image/jpeg' => '.jpg',
        'image/jpg' => '.jpg',
        'image/pjpeg' => '.jpg',
        'image/png' => '.png',
        'image/webp' => '.webp',
        'image/gif' => '.gif',
        'image/avif' => '.avif',
        'image/bmp' => '.bmp',
        'image/x-ms-bmp' => '.bmp',
        'image/x-icon' => '.ico',
        'image/vnd.microsoft.icon' => '.ico',
        'image/tiff' => '.tiff',
        'image/heic' => '.heic',
        'image/heif' => '.heif',
        'image/svg+xml' => '.svg',
    ];

    private const EXT_TO_MIME = [
        '.jpg' => 'image/jpeg',
        '.jpeg' => 'image/jpeg',
        '.jfif' => 'image/jpeg',
        '.png' => 'image/png',
        '.webp' => 'image/webp',
        '.gif' => 'image/gif',
        '.avif' => 'image/avif',
        '.bmp' => 'image/bmp',
        '.ico' => 'image/x-icon',
        '.tiff' => 'image/tiff',
        '.tif' => 'image/tiff',
        '.heic' => 'image/heic',
        '.heif' => 'image/heif',
        '.svg' => 'image/svg+xml',
    ];

    private static function uploadDir(): string
    {
        $dir = dirname(__DIR__, 2) . '/storage/uploads';
        if (!is_dir($dir)) {
            @mkdir($dir, 0755, true);
        }
        return $dir;
    }

    /**
     * @return array{ext: string, mime: string}|null
     */
    private static function detectMagicBytes(string $bytes): ?array
    {
        $len = strlen($bytes);
        if ($len < 4) {
            return null;
        }
        // JPEG
        if (substr($bytes, 0, 3) === "\xFF\xD8\xFF") {
            return ['ext' => '.jpg', 'mime' => 'image/jpeg'];
        }
        // PNG
        if ($len >= 8 && substr($bytes, 0, 8) === "\x89PNG\r\n\x1A\n") {
            return ['ext' => '.png', 'mime' => 'image/png'];
        }
        // GIF
        $head6 = substr($bytes, 0, 6);
        if ($head6 === 'GIF87a' || $head6 === 'GIF89a') {
            return ['ext' => '.gif', 'mime' => 'image/gif'];
        }
        // WebP
        if ($len >= 12 && substr($bytes, 0, 4) === 'RIFF' && substr($bytes, 8, 4) === 'WEBP') {
            return ['ext' => '.webp', 'mime' => 'image/webp'];
        }
        // BMP
        if (substr($bytes, 0, 2) === 'BM') {
            return ['ext' => '.bmp', 'mime' => 'image/bmp'];
        }
        // ICO / CUR
        if ($bytes[0] === "\x00" && $bytes[1] === "\x00" && ($bytes[2] === "\x01" || $bytes[2] === "\x02") && $bytes[3] === "\x00") {
            return ['ext' => '.ico', 'mime' => 'image/x-icon'];
        }
        // TIFF
        $head4 = substr($bytes, 0, 4);
        if ($head4 === "II\x2A\x00" || $head4 === "MM\x00\x2A") {
            return ['ext' => '.tiff', 'mime' => 'image/tiff'];
        }
        // ISO BMFF (AVIF / HEIC / HEIF)
        if ($len >= 12 && substr($bytes, 4, 4) === 'ftyp') {
            $brand = strtolower(substr($bytes, 8, min($len - 8, 24)));
            if (str_contains($brand, 'avif') || str_contains($brand, 'avis')) {
                return ['ext' => '.avif', 'mime' => 'image/avif'];
            }
            if (str_contains($brand, 'heic') || str_contains($brand, 'heix') || str_contains($brand, 'hevc') || str_contains($brand, 'hevx')) {
                return ['ext' => '.heic', 'mime' => 'image/heic'];
            }
            if (str_contains($brand, 'mif1') || str_contains($brand, 'msf1') || str_contains($brand, 'heif')) {
                return ['ext' => '.heif', 'mime' => 'image/heif'];
            }
        }
        // SVG
        $headTxt = strtolower(ltrim((string) preg_replace('/^\xEF\xBB\xBF/', '', substr($bytes, 0, 512))));
        if (str_starts_with($headTxt, '<svg') || (str_starts_with($headTxt, '<?xml') && str_contains($headTxt, '<svg'))) {
            return ['ext' => '.svg', 'mime' => 'image/svg+xml'];
        }

        return null;
    }

    public static function listMedia(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        $q = strtolower(trim((string) ($_GET['q'] ?? '')));
        $rows = Database::query('SELECT * FROM media_assets ORDER BY created_at DESC');
        if ($q !== '') {
            $rows = array_values(array_filter($rows, static function (array $m) use ($q): bool {
                $hay = strtolower(($m['filename'] ?? '') . ' ' . ($m['alt_text'] ?? '') . ' ' . ($m['folder'] ?? ''));
                return str_contains($hay, $q);
            }));
        }
        Response::json(['media' => $rows]);
    }

    public static function upload(): void
    {
        Auth::requireAdmin(['Super Admin', 'Store Manager', 'Product Manager', 'Content Manager']);

        if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
            Response::error('No image file received. Please select an image and try again.', 400);
        }

        $file = $_FILES['file'];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            $errCode = (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE);
            if ($errCode === UPLOAD_ERR_INI_SIZE || $errCode === UPLOAD_ERR_FORM_SIZE) {
                Response::error('Image exceeds the 4MB upload limit. Please choose a smaller image.', 400);
            }
            Response::error('Image upload failed (code ' . $errCode . ').', 400);
        }

        $tmpPath = (string) ($file['tmp_name'] ?? '');
        if ($tmpPath === '' || !is_uploaded_file($tmpPath)) {
            Response::error('Invalid upload payload.', 400);
        }

        $size = (int) ($file['size'] ?? 0);
        if ($size <= 0 || $size > self::MAX_UPLOAD_BYTES) {
            Response::error('Image must be greater than 0 bytes and at most 4MB.', 400);
        }

        $bytes = file_get_contents($tmpPath);
        if ($bytes === false || $bytes === '') {
            Response::error('Unable to read uploaded image bytes.', 400);
        }

        // Magic byte verification
        $magic = self::detectMagicBytes($bytes);
        if ($magic === null) {
            Response::error('Unsupported or invalid image file signature (magic bytes validation failed).', 400);
        }

        // Server-side finfo MIME verification
        $serverMime = '';
        if (function_exists('finfo_open')) {
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            if ($finfo !== false) {
                $detectedMime = finfo_file($finfo, $tmpPath);
                finfo_close($finfo);
                if (is_string($detectedMime)) {
                    $serverMime = strtolower(trim($detectedMime));
                }
            }
        }

        if ($serverMime !== '' && $serverMime !== 'application/octet-stream' && $serverMime !== 'text/plain' && $serverMime !== 'text/html') {
            if (!str_starts_with($serverMime, 'image/') && !isset(self::ALLOWED_MIME_TO_EXT[$serverMime])) {
                Response::error('Server MIME check rejected non-image file (' . $serverMime . ').', 400);
            }
        }

        $ext = $magic['ext'];
        $resolvedMime = $magic['mime'];

        if ($ext === '.svg' || $resolvedMime === 'image/svg+xml') {
            $sanitized = preg_replace('/<script[\s\S]*?>[\s\S]*?<\/script>/i', '', $bytes) ?? $bytes;
            $sanitized = preg_replace('/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/i', '', $sanitized) ?? $sanitized;
            $sanitized = preg_replace('/\son[a-z]+\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+)/i', '', $sanitized) ?? $sanitized;
            $bytes = str_ireplace('javascript:', '', $sanitized);
        }

        $uniqueName = 'cbj-' . (int) (microtime(true) * 1000) . '-' . bin2hex(random_bytes(6)) . $ext;
        $uploadDir = self::uploadDir();
        $destPath = $uploadDir . DIRECTORY_SEPARATOR . $uniqueName;

        if (file_put_contents($destPath, $bytes) === false) {
            Response::error('Unable to store uploaded image on server.', 500);
        }

        $url = '/api/media/' . $uniqueName;
        $id = Mappers::uuid('med');
        $origName = (string) ($file['name'] ?? '');
        if ($origName === '' || $origName === 'blob') {
            $origName = $uniqueName;
        }
        $altText = trim((string) ($_POST['alt_text'] ?? $origName));
        $folder = trim((string) ($_POST['folder'] ?? 'uploads'));

        Database::execute(
            'INSERT INTO media_assets (id, filename, url, mime_type, size_bytes, alt_text, folder) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [$id, $origName, $url, $resolvedMime, strlen($bytes), $altText, $folder]
        );

        $created = Database::queryOne('SELECT * FROM media_assets WHERE id = ?', [$id]);
        Response::json(['asset' => $created], 201);
    }

    public static function updateMedia(string $id): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        $body = Response::jsonBody();
        Database::execute(
            'UPDATE media_assets SET alt_text = ?, folder = ? WHERE id = ?',
            [(string) ($body['alt_text'] ?? ''), (string) ($body['folder'] ?? 'general'), $id]
        );
        Response::json(['updated' => true]);
    }

    public static function deleteMedia(string $id): void
    {
        Auth::requireAdmin(['Super Admin', 'Store Manager']);
        $asset = Database::queryOne('SELECT * FROM media_assets WHERE id = ?', [$id]);
        if ($asset === null) {
            Response::error('Media asset not found', 404);
        }

        $url = (string) ($asset['url'] ?? '');
        if (str_starts_with($url, '/api/media/') || str_starts_with($url, '/uploads/')) {
            $baseName = basename($url);
            $uploadDir = realpath(self::uploadDir());
            if ($uploadDir !== false) {
                $target = realpath($uploadDir . DIRECTORY_SEPARATOR . $baseName);
                if ($target !== false && str_starts_with($target, $uploadDir . DIRECTORY_SEPARATOR) && is_file($target)) {
                    @unlink($target);
                }
            }
        }

        Database::execute('DELETE FROM media_assets WHERE id = ?', [$id]);
        Response::json(['deleted' => true]);
    }

    public static function serve(string $filename): void
    {
        $cleanName = basename($filename);
        if ($cleanName === '' || str_starts_with($cleanName, '.') || !preg_match('/^[A-Za-z0-9._-]+$/', $cleanName)) {
            Response::error('Invalid media filename', 400);
        }

        $ext = strtolower(strrchr($cleanName, '.') ?: '');
        if (!isset(self::EXT_TO_MIME[$ext])) {
            Response::error('Media type not permitted', 403);
        }

        $uploadDir = realpath(self::uploadDir());
        if ($uploadDir === false) {
            Response::error('Media storage unavailable', 404);
        }

        $target = realpath($uploadDir . DIRECTORY_SEPARATOR . $cleanName);
        if ($target === false || !str_starts_with($target, $uploadDir . DIRECTORY_SEPARATOR) || !is_file($target)) {
            Response::error('Media file not found', 404);
        }

        $mime = self::EXT_TO_MIME[$ext];
        http_response_code(200);
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . (string) filesize($target));
        header('Cache-Control: public, max-age=31536000, immutable');
        header('X-Content-Type-Options: nosniff');
        readfile($target);
        exit;
    }
}
