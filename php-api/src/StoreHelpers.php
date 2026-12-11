<?php
declare(strict_types=1);

namespace Cbj;

use Cbj\Config\Env;

final class StoreHelpers
{
    public static function sanitizeSlug(string $input): string
    {
        $slug = strtolower(trim($input));
        $slug = preg_replace('/[^a-z0-9]+/', '-', $slug) ?? '';
        $slug = trim($slug, '-');
        return $slug !== '' ? $slug : 'item-' . time();
    }

    public static function isSafeUrl(string $url): bool
    {
        if ($url === '') {
            return true;
        }
        if (str_starts_with($url, '/')) {
            return true;
        }
        if (preg_match('/^data:image\/(png|jpeg|jpg|pjpeg|jfif|webp|gif|avif|bmp|x-ms-bmp|x-icon|vnd\.microsoft\.icon|tiff|heic|heif);base64,[A-Za-z0-9+\/=]+$/i', $url)) {
            return true;
        }
        $parsed = parse_url($url);
        if ($parsed === false || empty($parsed['scheme'])) {
            return false;
        }
        $scheme = strtolower((string) $parsed['scheme']);
        return $scheme === 'http' || $scheme === 'https';
    }

    public static function maskSecret(string $value): string
    {
        $clean = trim($value);
        if ($clean === '') {
            return '';
        }
        if (strlen($clean) <= 10) {
            return '••••••••';
        }
        return substr($clean, 0, 6) . '••••••' . substr($clean, -4);
    }

    /**
     * @param array<string, mixed> $settings
     * @return array{applicationId: string, locationId: string, accessToken: string, webhookSignatureKey: string, environment: string}
     */
    public static function getEffectiveSquareCredentials(array $settings): array
    {
        $appIdCleared = Mappers::asBool($settings['square_application_id_cleared'] ?? false);
        $locIdCleared = Mappers::asBool($settings['square_location_id_cleared'] ?? false);
        $tokenCleared = Mappers::asBool($settings['square_access_token_cleared'] ?? false);
        $webhookKeyCleared = Mappers::asBool($settings['square_webhook_signature_key_cleared'] ?? false);

        $dbAppId = trim((string) ($settings['square_application_id'] ?? ''));
        $dbLocId = trim((string) ($settings['square_location_id'] ?? ''));
        $dbToken = trim((string) ($settings['square_access_token'] ?? ''));
        $dbWebhookKey = trim((string) ($settings['square_webhook_signature_key'] ?? ''));
        $dbEnv = strtolower(trim((string) ($settings['square_environment'] ?? '')));

        $applicationId = $appIdCleared ? '' : ($dbAppId !== '' ? $dbAppId : Env::get('SQUARE_APPLICATION_ID', 'sq0idp-u3VOYXwaRzvERP4uTb7LZA'));
        $locationId = $locIdCleared ? '' : ($dbLocId !== '' ? $dbLocId : Env::get('SQUARE_LOCATION_ID', ''));
        $accessToken = $tokenCleared ? '' : ($dbToken !== '' ? $dbToken : Env::get('SQUARE_ACCESS_TOKEN', ''));
        $webhookSignatureKey = $webhookKeyCleared ? '' : ($dbWebhookKey !== '' ? $dbWebhookKey : Env::get('SQUARE_WEBHOOK_SIGNATURE_KEY', ''));
        $envRaw = $dbEnv !== '' ? $dbEnv : strtolower(Env::get('SQUARE_ENVIRONMENT', 'production'));
        $environment = $envRaw === 'sandbox' ? 'sandbox' : 'production';

        return [
            'applicationId' => $applicationId,
            'locationId' => $locationId,
            'accessToken' => $accessToken,
            'webhookSignatureKey' => $webhookSignatureKey,
            'environment' => $environment,
        ];
    }

    /**
     * @param array<string, mixed> $settings
     * @return array<string, mixed>
     */
    public static function sanitizeSettingsForAdmin(array $settings): array
    {
        $creds = self::getEffectiveSquareCredentials($settings);
        $clone = $settings;
        unset(
            $clone['square_access_token'],
            $clone['square_access_token_cleared'],
            $clone['square_webhook_signature_key'],
            $clone['square_webhook_signature_key_cleared'],
            $clone['square_application_id_cleared'],
            $clone['square_location_id_cleared'],
            $clone['clear_square_access_token'],
            $clone['clear_square_webhook_signature_key']
        );
        $clone['square_application_id'] = $creds['applicationId'];
        $clone['square_location_id'] = $creds['locationId'];
        $clone['square_environment'] = $creds['environment'];
        $clone['square_access_token_configured'] = $creds['accessToken'] !== '';
        $clone['square_access_token_masked'] = self::maskSecret($creds['accessToken']);
        $clone['square_webhook_signature_key_configured'] = $creds['webhookSignatureKey'] !== '';
        $clone['square_webhook_signature_key_masked'] = self::maskSecret($creds['webhookSignatureKey']);
        return $clone;
    }

    /**
     * @param array<string, mixed> $settings
     * @return array<string, mixed>
     */
    public static function sanitizeSettingsForPublic(array $settings): array
    {
        $creds = self::getEffectiveSquareCredentials($settings);
        $clone = $settings;
        unset(
            $clone['square_access_token'],
            $clone['square_access_token_cleared'],
            $clone['square_application_id_cleared'],
            $clone['square_location_id_cleared'],
            $clone['clear_square_access_token'],
            $clone['square_access_token_configured'],
            $clone['square_access_token_masked'],
            $clone['square_webhook_signature_key'],
            $clone['square_webhook_signature_key_cleared'],
            $clone['clear_square_webhook_signature_key'],
            $clone['square_webhook_signature_key_configured'],
            $clone['square_webhook_signature_key_masked']
        );
        $clone['square_application_id'] = $creds['applicationId'];
        $clone['square_location_id'] = $creds['locationId'];
        $clone['square_environment'] = $creds['environment'];
        return $clone;
    }

    /**
     * @return array<string, mixed>
     */
    public static function getWebsiteSettings(): array
    {
        $defaults = Mappers::defaultSettings();
        $row = Database::queryOne('SELECT value_json FROM website_settings WHERE `key` = ?', ['store_config']);
        if ($row === null) {
            return $defaults;
        }
        $parsed = json_decode((string) $row['value_json'], true);
        if (!is_array($parsed)) {
            return $defaults;
        }
        $merged = array_merge($defaults, $parsed);
        $merged['flutterwave_cad_verified'] = Env::bool('FLUTTERWAVE_CAD_VERIFIED', false) && Mappers::asBool($merged['flutterwave_cad_verified'] ?? false);
        $merged['flutterwave_public_key'] = (string) (($merged['flutterwave_public_key'] ?? '') ?: Env::get('FLUTTERWAVE_PUBLIC_KEY', ''));
        $merged['square_enabled'] = array_key_exists('square_enabled', $parsed) ? Mappers::asBool($parsed['square_enabled']) : true;
        $merged['bank_transfer_enabled'] = array_key_exists('bank_transfer_enabled', $parsed) ? Mappers::asBool($parsed['bank_transfer_enabled']) : true;
        $merged['pay_on_delivery_enabled'] = array_key_exists('pay_on_delivery_enabled', $parsed) ? Mappers::asBool($parsed['pay_on_delivery_enabled']) : true;
        $merged['whatsapp_enabled'] = array_key_exists('whatsapp_enabled', $parsed) ? Mappers::asBool($parsed['whatsapp_enabled']) : true;

        $creds = self::getEffectiveSquareCredentials($merged);
        $merged['square_application_id'] = $creds['applicationId'];
        $merged['square_location_id'] = $creds['locationId'];
        $merged['square_environment'] = $creds['environment'];
        if (($merged['square_access_token'] ?? '') === '' && $creds['accessToken'] !== '') {
            $merged['square_access_token'] = $creds['accessToken'];
        }
        if (($merged['square_webhook_signature_key'] ?? '') === '' && $creds['webhookSignatureKey'] !== '') {
            $merged['square_webhook_signature_key'] = $creds['webhookSignatureKey'];
        }
        return $merged;
    }

    /**
     * @param array<string, mixed> $settings
     * @return array<string, mixed>
     */
    public static function saveWebsiteSettings(array $settings): array
    {
        $json = json_encode($settings, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        Database::execute(
            'INSERT INTO website_settings (`key`, value_json, updated_at)
             VALUES (?, ?, UTC_TIMESTAMP())
             ON DUPLICATE KEY UPDATE value_json = VALUES(value_json), updated_at = UTC_TIMESTAMP()',
            ['store_config', $json ?: '{}']
        );
        return self::sanitizeSettingsForAdmin(self::getWebsiteSettings());
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public static function getHomepageSections(): array
    {
        $rows = Database::query('SELECT * FROM homepage_sections ORDER BY display_order ASC');
        return array_map(static function (array $r): array {
            $cfg = json_decode((string) ($r['config_json'] ?? '{}'), true);
            return [
                'id' => (string) $r['id'],
                'section_key' => (string) $r['section_key'],
                'title' => (string) $r['title'],
                'is_visible' => Mappers::asBool($r['is_visible']),
                'display_order' => (int) $r['display_order'],
                'config' => is_array($cfg) ? $cfg : new \stdClass(),
            ];
        }, $rows);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public static function getCollections(bool $publishedOnly = true): array
    {
        $rows = $publishedOnly
            ? Database::query('SELECT * FROM collections WHERE is_published = 1 ORDER BY display_order ASC, name ASC')
            : Database::query('SELECT * FROM collections ORDER BY display_order ASC, name ASC');

        $counts = Database::query(
            'SELECT cp.collection_id, COUNT(*) AS cnt
             FROM collection_products cp
             JOIN products p ON p.id = cp.product_id
             WHERE p.is_published = 1
             GROUP BY cp.collection_id'
        );
        $countMap = [];
        foreach ($counts as $c) {
            $countMap[(string) $c['collection_id']] = (int) $c['cnt'];
        }

        return array_map(
            static fn (array $r): array => Mappers::mapCollection($r, $countMap[(string) $r['id']] ?? 0),
            $rows
        );
    }

    /**
     * @param array<int, array<string, mixed>> $items
     * @return array{lines: array<int, array<string, mixed>>, subtotalCents: int}
     */
    public static function validateAndPriceCart(array $items): array
    {
        if (count($items) === 0) {
            throw new \RuntimeException('Cart is empty');
        }

        $lines = [];
        $subtotalCents = 0;

        foreach ($items as $item) {
            if (!is_array($item)) {
                throw new \RuntimeException('Invalid cart item payload');
            }
            $variantId = (string) ($item['variantId'] ?? '');
            $qty = (int) ($item['quantity'] ?? 0);
            if ($variantId === '' || $qty <= 0) {
                throw new \RuntimeException('Invalid cart item quantity');
            }

            $variant = Database::queryOne(
                'SELECT pv.*, p.name AS product_name, p.price_cents AS base_price_cents, p.is_published
                 FROM product_variants pv
                 JOIN products p ON p.id = pv.product_id
                 WHERE pv.id = ?',
                [$variantId]
            );
            if ($variant === null || !Mappers::asBool($variant['is_published']) || !Mappers::asBool($variant['is_active'])) {
                throw new \RuntimeException('One or more selected products are no longer available');
            }

            $availableStock = (int) $variant['stock_quantity'];
            if ($availableStock < $qty) {
                throw new \RuntimeException(
                    sprintf(
                        'Insufficient stock for %s (%s / %s). Available: %d',
                        (string) $variant['product_name'],
                        (string) $variant['size'],
                        (string) $variant['color'],
                        $availableStock
                    )
                );
            }

            $img = Database::queryOne(
                'SELECT url FROM product_images WHERE product_id = ? ORDER BY display_order ASC LIMIT 1',
                [(string) $variant['product_id']]
            );

            $unitPriceCents = $variant['price_override_cents'] !== null
                ? (int) $variant['price_override_cents']
                : (int) $variant['base_price_cents'];

            $lineTotalCents = $unitPriceCents * $qty;
            $subtotalCents += $lineTotalCents;

            $lines[] = [
                'productId' => (string) $variant['product_id'],
                'variantId' => (string) $variant['id'],
                'productName' => (string) $variant['product_name'],
                'sku' => (string) $variant['sku'],
                'size' => (string) $variant['size'],
                'color' => (string) $variant['color'],
                'quantity' => $qty,
                'unitPriceCents' => $unitPriceCents,
                'lineTotalCents' => $lineTotalCents,
                'imageUrl' => (string) ($img['url'] ?? ''),
                'availableStock' => $availableStock,
            ];
        }

        return ['lines' => $lines, 'subtotalCents' => $subtotalCents];
    }

    /**
     * @param array<string, mixed> $settings
     * @return array<string, mixed>
     */
    public static function calculateShippingAndTax(
        array $settings,
        int $subtotalCents,
        string $country,
        string $provinceState,
        ?string $shippingZoneId = null
    ): array {
        $zones = is_array($settings['shipping_zones'] ?? null) ? $settings['shipping_zones'] : [];
        $activeZones = array_values(array_filter(
            $zones,
            static fn ($z): bool => is_array($z) && Mappers::asBool($z['is_active'] ?? false) && (($z['country'] ?? '') === $country)
        ));

        $zonesToUse = $activeZones;
        $chosenZone = count($zonesToUse) > 0 ? $zonesToUse[0] : null;
        if ($shippingZoneId !== null && $shippingZoneId !== '') {
            foreach ($zonesToUse as $z) {
                if (($z['id'] ?? '') === $shippingZoneId) {
                    $chosenZone = $z;
                    break;
                }
            }
        }

        $shippingCents = 0;
        $shippingMethodName = 'To be confirmed by store';
        if (is_array($chosenZone)) {
            $shippingMethodName = (string) ($chosenZone['method_name'] ?? 'Standard Shipping');
            $freeThresh = $chosenZone['free_threshold_cents'] ?? null;
            if ($freeThresh !== null && (int) $freeThresh > 0 && $subtotalCents >= (int) $freeThresh) {
                $shippingCents = 0;
            } else {
                $shippingCents = (int) ($chosenZone['rate_cents'] ?? 0);
            }
        }

        $regionClean = strtoupper(trim($provinceState));
        $taxRules = is_array($settings['tax_rules'] ?? null) ? $settings['tax_rules'] : [];
        $matchedTaxRule = null;
        foreach ($taxRules as $t) {
            if (!is_array($t) || !Mappers::asBool($t['is_active'] ?? false) || ($t['country'] ?? '') !== $country) {
                continue;
            }
            if (
                strtoupper((string) ($t['region_code'] ?? '')) === $regionClean ||
                strtoupper((string) ($t['region_name'] ?? '')) === $regionClean
            ) {
                $matchedTaxRule = $t;
                break;
            }
        }
        if ($matchedTaxRule === null) {
            foreach ($taxRules as $t) {
                if (
                    is_array($t) &&
                    Mappers::asBool($t['is_active'] ?? false) &&
                    ($t['country'] ?? '') === $country &&
                    ($t['region_code'] ?? '') === '*'
                ) {
                    $matchedTaxRule = $t;
                    break;
                }
            }
        }

        $taxCents = 0;
        if ($matchedTaxRule !== null) {
            $bps = (int) ($matchedTaxRule['rate_basis_points'] ?? 0);
            $taxCents = (int) round((($subtotalCents + $shippingCents) * $bps) / 10000);
        }

        return [
            'availableZones' => $zonesToUse,
            'chosenZone' => $chosenZone,
            'shippingCents' => $shippingCents,
            'shippingMethodName' => $shippingMethodName,
            'taxRule' => $matchedTaxRule,
            'taxCents' => $taxCents,
            'totalCents' => $subtotalCents + $shippingCents + $taxCents,
        ];
    }

    public static function formatCad(int $cents): string
    {
        return 'CAD $' . number_format($cents / 100, 2, '.', '');
    }

    public static function baseAppUrl(): string
    {
        $envUrl = Env::get('APP_URL', '');
        if ($envUrl !== '') {
            return rtrim($envUrl, '/');
        }
        $scheme = Cors::isHttps() ? 'https' : 'http';
        $host = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
        return $scheme . '://' . $host;
    }
}
