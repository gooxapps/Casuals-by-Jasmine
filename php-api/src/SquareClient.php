<?php
declare(strict_types=1);

namespace Cbj;

final class SquareClient
{
    public const API_VERSION = '2025-10-16';

    public static function apiBaseUrl(string $environment): string
    {
        return strtolower($environment) === 'production'
            ? 'https://connect.squareup.com'
            : 'https://connect.squareupsandbox.com';
    }

    /**
     * @param array<string, mixed>|null $payload
     * @return array{ok: bool, status: int, data: array<string, mixed>}
     */
    public static function request(
        string $method,
        string $url,
        string $accessToken,
        ?array $payload = null,
        int $timeout = 25
    ): array {
        $headers = [
            'Authorization: Bearer ' . $accessToken,
            'Square-Version: ' . self::API_VERSION,
            'Accept: application/json',
        ];
        if ($payload !== null) {
            $headers[] = 'Content-Type: application/json';
        }

        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);
            curl_setopt($ch, CURLOPT_TIMEOUT, $timeout);
            curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
            if ($payload !== null) {
                curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload, JSON_UNESCAPED_SLASHES));
            }
            $raw = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            $decoded = is_string($raw) ? json_decode($raw, true) : null;
            return [
                'ok' => $status >= 200 && $status < 300,
                'status' => $status,
                'data' => is_array($decoded) ? $decoded : [],
            ];
        }

        $opts = [
            'http' => [
                'method' => $method,
                'header' => implode("\r\n", $headers),
                'timeout' => $timeout,
                'ignore_errors' => true,
            ],
        ];
        if ($payload !== null) {
            $opts['http']['content'] = json_encode($payload, JSON_UNESCAPED_SLASHES);
        }
        $ctx = stream_context_create($opts);
        $raw = @file_get_contents($url, false, $ctx);
        $status = 500;
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
            $status = (int) $m[1];
        }
        $decoded = is_string($raw) ? json_decode($raw, true) : null;
        return [
            'ok' => $status >= 200 && $status < 300,
            'status' => $status,
            'data' => is_array($decoded) ? $decoded : [],
        ];
    }

    /**
     * @param array<string, mixed> $loc
     * @return array<string, mixed>
     */
    private static function evaluateLocation(array $loc, bool $autoDetected): array
    {
        $currency = strtoupper((string) ($loc['currency'] ?? ''));
        $status = strtoupper((string) ($loc['status'] ?? ''));
        $country = strtoupper((string) ($loc['country'] ?? ''));
        $caps = is_array($loc['capabilities'] ?? null) ? $loc['capabilities'] : [];
        $hasProcessing = count($caps) === 0 || in_array('CREDIT_CARD_PROCESSING', $caps, true);
        $cadEligible = $status === 'ACTIVE' && $currency === 'CAD' && $hasProcessing;
        $locId = isset($loc['id']) ? (string) $loc['id'] : null;
        $locName = isset($loc['name']) ? (string) $loc['name'] : null;

        return [
            'ok' => $cadEligible,
            'checked' => true,
            'cadEligible' => $cadEligible,
            'autoDetected' => $autoDetected,
            'locationId' => $locId !== '' ? $locId : null,
            'country' => $country !== '' ? $country : null,
            'currency' => $currency !== '' ? $currency : null,
            'status' => $status !== '' ? $status : null,
            'locationName' => $locName,
            'location' => [
                'id' => $locId,
                'name' => $locName,
                'currency' => $currency !== '' ? $currency : null,
                'country' => $country !== '' ? $country : null,
                'status' => $status !== '' ? $status : null,
            ],
            'error' => $cadEligible
                ? null
                : sprintf(
                    'Square location (%s) is status=%s, currency=%s. Active CAD location required.',
                    $locName ?: ($locId ?: 'unknown'),
                    $status ?: 'UNKNOWN',
                    $currency ?: 'UNKNOWN'
                ),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function verifyLocationCad(
        string $environment,
        string $accessToken,
        string $locationId = ''
    ): array {
        $accessToken = trim($accessToken);
        $locationId = trim($locationId);
        $env = strtolower(trim($environment)) === 'sandbox' ? 'sandbox' : 'production';

        if ($accessToken === '') {
            return [
                'ok' => false,
                'checked' => false,
                'cadEligible' => false,
                'autoDetected' => false,
                'environment' => $env,
                'locationId' => $locationId !== '' ? $locationId : null,
                'country' => null,
                'currency' => null,
                'status' => null,
                'locationName' => null,
                'location' => null,
                'error' => 'Square Access Token is required to connect to Square.',
            ];
        }

        $apiBase = self::apiBaseUrl($env);

        if ($locationId !== '') {
            $resp = self::request('GET', $apiBase . '/v2/locations/' . rawurlencode($locationId), $accessToken, null, 15);
            $loc = is_array($resp['data']['location'] ?? null) ? $resp['data']['location'] : null;
            if (!$resp['ok'] || $loc === null) {
                return [
                    'ok' => false,
                    'checked' => true,
                    'cadEligible' => false,
                    'autoDetected' => false,
                    'environment' => $env,
                    'locationId' => $locationId,
                    'country' => null,
                    'currency' => null,
                    'status' => null,
                    'locationName' => null,
                    'location' => null,
                    'error' => (string) ($resp['data']['errors'][0]['detail'] ?? 'Unable to verify Square location with Square API.'),
                ];
            }
            $evaluated = self::evaluateLocation($loc, false);
            $evaluated['environment'] = $env;
            return $evaluated;
        }

        // Auto-detect active CAD location via GET /v2/locations
        $resp = self::request('GET', $apiBase . '/v2/locations', $accessToken, null, 15);
        $locations = is_array($resp['data']['locations'] ?? null) ? $resp['data']['locations'] : null;
        if (!$resp['ok'] || $locations === null) {
            return [
                'ok' => false,
                'checked' => true,
                'cadEligible' => false,
                'autoDetected' => true,
                'environment' => $env,
                'locationId' => null,
                'country' => null,
                'currency' => null,
                'status' => null,
                'locationName' => null,
                'location' => null,
                'error' => (string) ($resp['data']['errors'][0]['detail'] ?? 'Unable to fetch Square locations from Square API.'),
            ];
        }

        if (count($locations) === 0) {
            return [
                'ok' => false,
                'checked' => true,
                'cadEligible' => false,
                'autoDetected' => true,
                'environment' => $env,
                'locationId' => null,
                'country' => null,
                'currency' => null,
                'status' => null,
                'locationName' => null,
                'location' => null,
                'error' => 'No Square locations found for this account.',
            ];
        }

        $preferred = null;
        foreach ($locations as $loc) {
            if (!is_array($loc)) {
                continue;
            }
            $st = strtoupper((string) ($loc['status'] ?? ''));
            $curr = strtoupper((string) ($loc['currency'] ?? ''));
            $caps = is_array($loc['capabilities'] ?? null) ? $loc['capabilities'] : [];
            if ($st === 'ACTIVE' && $curr === 'CAD' && (count($caps) === 0 || in_array('CREDIT_CARD_PROCESSING', $caps, true))) {
                $preferred = $loc;
                break;
            }
        }
        if ($preferred === null) {
            foreach ($locations as $loc) {
                if (is_array($loc) && strtoupper((string) ($loc['status'] ?? '')) === 'ACTIVE' && strtoupper((string) ($loc['currency'] ?? '')) === 'CAD') {
                    $preferred = $loc;
                    break;
                }
            }
        }
        if ($preferred === null) {
            foreach ($locations as $loc) {
                if (is_array($loc) && strtoupper((string) ($loc['status'] ?? '')) === 'ACTIVE') {
                    $preferred = $loc;
                    break;
                }
            }
        }
        if ($preferred === null) {
            $preferred = $locations[0];
        }

        $evaluated = self::evaluateLocation(is_array($preferred) ? $preferred : [], true);
        $evaluated['environment'] = $env;
        return $evaluated;
    }

    /**
     * @return array{ok: bool, locationId: string, locationName: ?string, autoDetected: bool, error: ?string}
     */
    public static function resolveActiveLocationId(
        string $environment,
        string $accessToken,
        string $locationId = ''
    ): array {
        $explicit = trim($locationId);
        if ($explicit !== '') {
            return [
                'ok' => true,
                'locationId' => $explicit,
                'locationName' => null,
                'autoDetected' => false,
                'error' => null,
            ];
        }

        $check = self::verifyLocationCad($environment, $accessToken, '');
        $detectedId = (string) ($check['locationId'] ?? '');
        if (!$check['cadEligible'] || $detectedId === '') {
            return [
                'ok' => false,
                'locationId' => '',
                'locationName' => $check['locationName'] ?? null,
                'autoDetected' => true,
                'error' => (string) ($check['error'] ?? 'No active CAD Square location found.'),
            ];
        }

        return [
            'ok' => true,
            'locationId' => $detectedId,
            'locationName' => $check['locationName'] ?? null,
            'autoDetected' => true,
            'error' => null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function createPaymentLink(
        string $environment,
        string $accessToken,
        string $locationId,
        string $idempotencyKey,
        int $amountCents,
        string $orderReference,
        string $customerEmail,
        string $redirectUrl
    ): array {
        $apiBase = self::apiBaseUrl($environment);
        $body = [
            'idempotency_key' => substr($idempotencyKey, 0, 192),
            'description' => 'Casuals by Jasmine (CBJ) Order ' . $orderReference,
            'quick_pay' => [
                'name' => 'Casuals by Jasmine Order ' . $orderReference,
                'price_money' => [
                    'amount' => $amountCents,
                    'currency' => 'CAD',
                ],
                'location_id' => $locationId,
            ],
            'checkout_options' => [
                'redirect_url' => $redirectUrl,
                'ask_for_shipping_address' => false,
            ],
            'pre_populated_data' => [
                'buyer_email' => $customerEmail,
            ],
            'payment_note' => 'CBJ Order ' . $orderReference,
        ];

        $resp = self::request('POST', $apiBase . '/v2/online-checkout/payment-links', $accessToken, $body, 25);
        $data = $resp['data'];
        $linkObj = is_array($data['payment_link'] ?? null) ? $data['payment_link'] : null;
        $checkoutUrl = trim((string) ($linkObj['url'] ?? ($linkObj['long_url'] ?? '')));
        $linkId = trim((string) ($linkObj['id'] ?? ''));
        $squareOrderId = trim((string) ($linkObj['order_id'] ?? ($data['related_resources']['orders'][0]['id'] ?? '')));

        if (!$resp['ok'] || $checkoutUrl === '' || $linkId === '') {
            return [
                'ok' => false,
                'errorMessage' => (string) ($data['errors'][0]['detail'] ?? ($data['errors'][0]['code'] ?? 'Unable to create Square payment link.')),
                'raw' => $data,
            ];
        }

        return [
            'ok' => true,
            'checkoutUrl' => $checkoutUrl,
            'squarePaymentLinkId' => $linkId,
            'squareOrderId' => $squareOrderId !== '' ? $squareOrderId : null,
            'raw' => $data,
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    public static function fetchOrder(string $environment, string $accessToken, string $squareOrderId): ?array
    {
        if (trim($accessToken) === '' || trim($squareOrderId) === '') {
            return null;
        }
        $resp = self::request(
            'GET',
            self::apiBaseUrl($environment) . '/v2/orders/' . rawurlencode($squareOrderId),
            $accessToken,
            null,
            20
        );
        if (!$resp['ok'] || !is_array($resp['data']['order'] ?? null)) {
            return null;
        }
        return $resp['data']['order'];
    }

    /**
     * @return array<string, mixed>|null
     */
    public static function fetchPaymentLink(string $environment, string $accessToken, string $paymentLinkId): ?array
    {
        if (trim($accessToken) === '' || trim($paymentLinkId) === '') {
            return null;
        }
        $resp = self::request(
            'GET',
            self::apiBaseUrl($environment) . '/v2/online-checkout/payment-links/' . rawurlencode($paymentLinkId),
            $accessToken,
            null,
            20
        );
        if (!$resp['ok'] || !is_array($resp['data']['payment_link'] ?? null)) {
            return null;
        }
        return $resp['data']['payment_link'];
    }

    /**
     * @return array<string, mixed>|null
     */
    public static function fetchPayment(string $environment, string $accessToken, string $paymentId): ?array
    {
        if (trim($accessToken) === '' || trim($paymentId) === '') {
            return null;
        }
        $resp = self::request(
            'GET',
            self::apiBaseUrl($environment) . '/v2/payments/' . rawurlencode($paymentId),
            $accessToken,
            null,
            20
        );
        if (!$resp['ok'] || !is_array($resp['data']['payment'] ?? null)) {
            return null;
        }
        return $resp['data']['payment'];
    }
}
