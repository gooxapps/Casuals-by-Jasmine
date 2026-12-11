<?php
declare(strict_types=1);

namespace Cbj\Routes;

use Cbj\Auth;
use Cbj\Config\Env;
use Cbj\Database;
use Cbj\Mappers;
use Cbj\Response;
use Cbj\StoreHelpers;

final class CheckoutRoutes
{
    private static function generateOrderReference(): string
    {
        $rand = strtoupper(bin2hex(random_bytes(3)));
        $stamp = substr((string) (int) (microtime(true) * 1000), -4);
        return 'CBJ-' . $stamp . $rand;
    }

    /**
     * @param array<string, mixed> $body
     * @return array<string, mixed>
     */
    private static function validateCheckoutPayload(array $body): array
    {
        $customerName = trim((string) ($body['customerName'] ?? ''));
        $customerEmail = strtolower(trim((string) ($body['customerEmail'] ?? '')));
        $customerPhone = trim((string) ($body['customerPhone'] ?? ''));
        $country = ($body['country'] ?? '') === 'US' ? 'US' : 'CA';
        $provinceState = trim((string) ($body['provinceState'] ?? ''));
        $city = trim((string) ($body['city'] ?? ''));
        $addressLine = trim((string) ($body['addressLine'] ?? ''));
        $postalCode = trim((string) ($body['postalCode'] ?? ''));
        $notes = trim((string) ($body['notes'] ?? ''));
        $shippingZoneId = isset($body['shippingZoneId']) && $body['shippingZoneId'] !== ''
            ? (string) $body['shippingZoneId']
            : null;
        $items = is_array($body['items'] ?? null) ? $body['items'] : [];

        if ($customerName === '' || $customerEmail === '' || $customerPhone === '' || $provinceState === '' || $city === '' || $addressLine === '' || $postalCode === '') {
            throw new \RuntimeException('Please complete all required customer and delivery address fields.');
        }
        if (!filter_var($customerEmail, FILTER_VALIDATE_EMAIL)) {
            throw new \RuntimeException('Please enter a valid email address.');
        }

        return [
            'customerName' => $customerName,
            'customerEmail' => $customerEmail,
            'customerPhone' => $customerPhone,
            'country' => $country,
            'provinceState' => $provinceState,
            'city' => $city,
            'addressLine' => $addressLine,
            'postalCode' => $postalCode,
            'notes' => $notes,
            'shippingZoneId' => $shippingZoneId,
            'items' => $items,
        ];
    }

    public static function whatsappOrder(): void
    {
        try {
            $customer = Auth::optionalCustomer();
            $payload = self::validateCheckoutPayload(Response::jsonBody());
            $settings = StoreHelpers::getWebsiteSettings();
            if (Mappers::asBool($settings['whatsapp_enabled'] ?? true) === false) {
                Response::error('WhatsApp ordering is currently disabled.', 400);
            }
            $priced = StoreHelpers::validateAndPriceCart($payload['items']);
            $pricing = StoreHelpers::calculateShippingAndTax(
                $settings,
                $priced['subtotalCents'],
                $payload['country'],
                $payload['provinceState'],
                $payload['shippingZoneId']
            );

            $orderId = Mappers::uuid('ord');
            $orderReference = self::generateOrderReference();

            Database::transaction(static function () use ($orderId, $orderReference, $customer, $payload, $priced, $pricing): void {
                foreach ($priced['lines'] as $line) {
                    $v = Database::queryOne('SELECT stock_quantity FROM product_variants WHERE id = ? FOR UPDATE', [$line['variantId']]);
                    if ($v === null || (int) $v['stock_quantity'] < (int) $line['quantity']) {
                        throw new \RuntimeException(
                            sprintf('Insufficient stock for %s (%s / %s).', $line['productName'], $line['size'], $line['color'])
                        );
                    }
                }

                Database::execute(
                    'INSERT INTO orders (
                        id, order_reference, customer_id, customer_name, customer_email, customer_phone,
                        country, province_state, city, address_line, postal_code, notes,
                        currency, subtotal_cents, shipping_cents, tax_cents, total_cents,
                        shipping_method_name, order_channel, payment_method, payment_status, order_status, internal_notes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [
                        $orderId,
                        $orderReference,
                        $customer['id'] ?? null,
                        $payload['customerName'],
                        $payload['customerEmail'],
                        $payload['customerPhone'],
                        $payload['country'],
                        $payload['provinceState'],
                        $payload['city'],
                        $payload['addressLine'],
                        $payload['postalCode'],
                        $payload['notes'],
                        'CAD',
                        $priced['subtotalCents'],
                        $pricing['shippingCents'],
                        $pricing['taxCents'],
                        $pricing['totalCents'],
                        $pricing['shippingMethodName'],
                        'whatsapp',
                        'whatsapp',
                        'Pending',
                        'Awaiting Payment',
                        '',
                    ]
                );

                foreach ($priced['lines'] as $line) {
                    Database::execute(
                        'INSERT INTO order_items (
                            id, order_id, product_id, variant_id, product_name, sku, size, color,
                            quantity, unit_price_cents, line_total_cents, image_url
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [
                            Mappers::uuid('oi'),
                            $orderId,
                            $line['productId'],
                            $line['variantId'],
                            $line['productName'],
                            $line['sku'],
                            $line['size'],
                            $line['color'],
                            $line['quantity'],
                            $line['unitPriceCents'],
                            $line['lineTotalCents'],
                            $line['imageUrl'],
                        ]
                    );
                }
            });

            $itemLines = [];
            foreach ($priced['lines'] as $idx => $l) {
                $itemLines[] = sprintf(
                    '%d. %s | Size: %s | Colour: %s | Qty: %d x %s = %s',
                    $idx + 1,
                    $l['productName'],
                    $l['size'],
                    $l['color'],
                    $l['quantity'],
                    StoreHelpers::formatCad((int) $l['unitPriceCents']),
                    StoreHelpers::formatCad((int) $l['lineTotalCents'])
                );
            }

            $msgParts = [
                'Hello Casuals by Jasmine (CBJ), I would like to place an order:',
                '',
                'Order Reference: ' . $orderReference,
                'Customer: ' . $payload['customerName'],
                'Phone: ' . $payload['customerPhone'],
                'Email: ' . $payload['customerEmail'],
                '',
                'Items:',
                implode("\n", $itemLines),
                '',
                'Subtotal: ' . StoreHelpers::formatCad($priced['subtotalCents']),
                'Shipping (' . $pricing['shippingMethodName'] . '): ' . ($pricing['chosenZone'] ? StoreHelpers::formatCad($pricing['shippingCents']) : 'To be confirmed'),
                'Estimated Taxes: ' . ($pricing['taxRule'] ? StoreHelpers::formatCad($pricing['taxCents']) : 'To be confirmed'),
                'Total: ' . StoreHelpers::formatCad($pricing['totalCents']),
                '',
                'Delivery Address:',
                sprintf('%s, %s, %s, %s %s', $payload['addressLine'], $payload['city'], $payload['provinceState'], $payload['country'], $payload['postalCode']),
            ];
            if ($payload['notes'] !== '') {
                $msgParts[] = 'Notes: ' . $payload['notes'];
            }
            $message = implode("\n", $msgParts);

            $digits = preg_replace('/\D/', '', (string) ($settings['whatsapp_number'] ?? '')) ?? '';
            $whatsappUrl = $digits !== '' ? 'https://wa.me/' . $digits . '?text=' . rawurlencode($message) : null;

            Response::json([
                'orderReference' => $orderReference,
                'orderId' => $orderId,
                'totalCents' => $pricing['totalCents'],
                'whatsappConfigured' => $digits !== '',
                'whatsappUrl' => $whatsappUrl,
                'whatsappMessage' => $message,
            ], 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to create WhatsApp order', 400);
        }
    }

    /**
     * @param 'bank_transfer'|'pay_on_delivery' $paymentMethod
     */
    private static function createOfflinePaymentOrder(string $paymentMethod, string $initialOrderStatus, string $paymentReferenceNote = ''): void
    {
        try {
            $customer = Auth::optionalCustomer();
            $body = Response::jsonBody();
            $payload = self::validateCheckoutPayload($body);
            $settings = StoreHelpers::getWebsiteSettings();

            if ($paymentMethod === 'bank_transfer' && !Mappers::asBool($settings['bank_transfer_enabled'] ?? true)) {
                Response::error('Bank transfer payment is currently disabled.', 400);
            }
            if ($paymentMethod === 'pay_on_delivery' && !Mappers::asBool($settings['pay_on_delivery_enabled'] ?? true)) {
                Response::error('Pay on delivery is currently disabled.', 400);
            }

            $priced = StoreHelpers::validateAndPriceCart($payload['items']);
            $pricing = StoreHelpers::calculateShippingAndTax(
                $settings,
                $priced['subtotalCents'],
                $payload['country'],
                $payload['provinceState'],
                $payload['shippingZoneId']
            );

            $orderId = Mappers::uuid('ord');
            $orderReference = self::generateOrderReference();
            $cleanRefNote = substr(trim($paymentReferenceNote !== '' ? $paymentReferenceNote : (string) ($body['paymentReferenceNote'] ?? '')), 0, 160);

            Database::transaction(static function () use ($orderId, $orderReference, $customer, $payload, $priced, $pricing, $paymentMethod, $initialOrderStatus, $cleanRefNote): void {
                foreach ($priced['lines'] as $line) {
                    $v = Database::queryOne('SELECT stock_quantity FROM product_variants WHERE id = ? FOR UPDATE', [$line['variantId']]);
                    if ($v === null || (int) $v['stock_quantity'] < (int) $line['quantity']) {
                        throw new \RuntimeException(
                            sprintf('Insufficient stock for %s (%s / %s).', $line['productName'], $line['size'], $line['color'])
                        );
                    }
                }

                Database::execute(
                    'INSERT INTO orders (
                        id, order_reference, customer_id, customer_name, customer_email, customer_phone,
                        country, province_state, city, address_line, postal_code, notes,
                        currency, subtotal_cents, shipping_cents, tax_cents, total_cents,
                        shipping_method_name, order_channel, payment_method, payment_status, order_status, internal_notes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [
                        $orderId,
                        $orderReference,
                        $customer['id'] ?? null,
                        $payload['customerName'],
                        $payload['customerEmail'],
                        $payload['customerPhone'],
                        $payload['country'],
                        $payload['provinceState'],
                        $payload['city'],
                        $payload['addressLine'],
                        $payload['postalCode'],
                        $payload['notes'],
                        'CAD',
                        $priced['subtotalCents'],
                        $pricing['shippingCents'],
                        $pricing['taxCents'],
                        $pricing['totalCents'],
                        $pricing['shippingMethodName'],
                        'online',
                        $paymentMethod,
                        'Pending',
                        $initialOrderStatus,
                        '',
                    ]
                );

                foreach ($priced['lines'] as $line) {
                    Database::execute(
                        'INSERT INTO order_items (
                            id, order_id, product_id, variant_id, product_name, sku, size, color,
                            quantity, unit_price_cents, line_total_cents, image_url
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [
                            Mappers::uuid('oi'),
                            $orderId,
                            $line['productId'],
                            $line['variantId'],
                            $line['productName'],
                            $line['sku'],
                            $line['size'],
                            $line['color'],
                            $line['quantity'],
                            $line['unitPriceCents'],
                            $line['lineTotalCents'],
                            $line['imageUrl'],
                        ]
                    );
                }

                Database::execute(
                    'INSERT INTO payments (id, order_id, provider, transaction_reference, provider_transaction_id, amount_cents, currency, status, raw_payload)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [
                        Mappers::uuid('pay'),
                        $orderId,
                        $paymentMethod,
                        $orderReference,
                        $cleanRefNote !== '' ? $cleanRefNote : null,
                        $pricing['totalCents'],
                        'CAD',
                        'Pending',
                        json_encode(['paymentMethod' => $paymentMethod, 'senderReferenceNote' => $cleanRefNote], JSON_UNESCAPED_SLASHES) ?: '{}',
                    ]
                );
            });

            Response::json([
                'success' => true,
                'orderReference' => $orderReference,
                'orderId' => $orderId,
                'totalCents' => $pricing['totalCents'],
                'paymentMethod' => $paymentMethod,
            ], 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to place order', 400);
        }
    }

    public static function bankTransferOrder(): void
    {
        self::createOfflinePaymentOrder('bank_transfer', 'Awaiting Payment');
    }

    public static function payOnDeliveryOrder(): void
    {
        self::createOfflinePaymentOrder('pay_on_delivery', 'Processing');
    }

    /**
     * @param mixed $rawPayload
     * @return array{status: string, orderReference: string}
     */
    private static function verifyAndSettleSquarePayment(
        string $paymentId,
        string $orderReference,
        int $amountCents,
        string $currency,
        $rawPayload
    ): array {
        $order = Database::queryOne('SELECT * FROM orders WHERE order_reference = ?', [$orderReference]);
        if ($order === null) {
            throw new \RuntimeException('Associated order record not found.');
        }

        $currencyMatch = strtoupper($currency) === 'CAD';
        $amountValid = $amountCents >= (int) $order['total_cents'];
        $rawJson = json_encode($rawPayload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: '{}';

        if (!$currencyMatch || !$amountValid) {
            Database::execute(
                "UPDATE payments SET status = 'Failed', provider_transaction_id = ?, raw_payload = ? WHERE transaction_reference = ?",
                [$paymentId, $rawJson, $orderReference]
            );
            Database::execute(
                "UPDATE orders SET payment_status = 'Failed', updated_at = UTC_TIMESTAMP() WHERE id = ? AND payment_status != 'Successful'",
                [$order['id']]
            );
            return ['status' => 'Failed', 'orderReference' => $orderReference];
        }

        Database::transaction(static function () use ($order, $paymentId, $rawJson, $orderReference): void {
            $freshOrder = Database::queryOne('SELECT * FROM orders WHERE id = ? FOR UPDATE', [$order['id']]);
            if ($freshOrder === null || $freshOrder['payment_status'] === 'Successful') {
                return; // Idempotent exit
            }

            Database::execute(
                "UPDATE payments
                 SET status = 'Successful', provider_transaction_id = ?, raw_payload = ?, verified_at = UTC_TIMESTAMP()
                 WHERE transaction_reference = ?",
                [$paymentId, $rawJson, $orderReference]
            );

            Database::execute(
                "UPDATE orders SET payment_status = 'Successful', order_status = 'Paid', updated_at = UTC_TIMESTAMP() WHERE id = ?",
                [$order['id']]
            );

            $items = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$order['id']]);
            foreach ($items as $item) {
                $variant = Database::queryOne('SELECT stock_quantity FROM product_variants WHERE id = ? FOR UPDATE', [$item['variant_id']]);
                $prevStock = (int) ($variant['stock_quantity'] ?? 0);
                $newStock = max(0, $prevStock - (int) $item['quantity']);
                Database::execute('UPDATE product_variants SET stock_quantity = ? WHERE id = ?', [$newStock, $item['variant_id']]);
                Database::execute(
                    'INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, reference_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                    [
                        Mappers::uuid('sm'),
                        $item['variant_id'],
                        $item['product_id'],
                        -(int) $item['quantity'],
                        $prevStock,
                        $newStock,
                        'Verified Square Sale',
                        $order['order_reference'],
                    ]
                );
            }
        });

        return ['status' => 'Successful', 'orderReference' => $orderReference];
    }

    /**
     * @param array<string, mixed>|null $payload
     * @return array{ok: bool, status: int, data: array<string, mixed>}
     */
    private static function httpJsonRequest(string $method, string $url, array $headers, ?array $payload = null): array
    {
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);
            curl_setopt($ch, CURLOPT_TIMEOUT, 25);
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
                'timeout' => 25,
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

    public static function squareCharge(): void
    {
        try {
            $customer = Auth::optionalCustomer();
            $settings = StoreHelpers::getWebsiteSettings();
            $creds = StoreHelpers::getEffectiveSquareCredentials($settings);
            $accessToken = $creds['accessToken'];
            $locationId = $creds['locationId'];
            $environment = $creds['environment'];

            if (!Mappers::asBool($settings['square_enabled'] ?? true)) {
                Response::error('Square card payments are currently disabled in Admin > Website Settings.', 400);
            }
            if ($accessToken === '' || $locationId === '') {
                Response::error('Square card checkout is missing Square API credentials. Please configure them in Admin > Website Settings.', 400);
            }

            $body = Response::jsonBody();
            $sourceId = trim((string) ($body['sourceId'] ?? ''));
            $verificationToken = trim((string) ($body['verificationToken'] ?? ''));
            if ($sourceId === '') {
                Response::error('Missing payment card token (sourceId).', 400);
            }

            $payload = self::validateCheckoutPayload($body);
            $priced = StoreHelpers::validateAndPriceCart($payload['items']);
            $pricing = StoreHelpers::calculateShippingAndTax(
                $settings,
                $priced['subtotalCents'],
                $payload['country'],
                $payload['provinceState'],
                $payload['shippingZoneId']
            );

            $orderId = Mappers::uuid('ord');
            $orderReference = self::generateOrderReference();

            Database::transaction(static function () use ($orderId, $orderReference, $customer, $payload, $priced, $pricing): void {
                foreach ($priced['lines'] as $line) {
                    $v = Database::queryOne('SELECT stock_quantity FROM product_variants WHERE id = ? FOR UPDATE', [$line['variantId']]);
                    if ($v === null || (int) $v['stock_quantity'] < (int) $line['quantity']) {
                        throw new \RuntimeException(
                            sprintf('Insufficient stock for %s (%s / %s).', $line['productName'], $line['size'], $line['color'])
                        );
                    }
                }

                Database::execute(
                    'INSERT INTO orders (
                        id, order_reference, customer_id, customer_name, customer_email, customer_phone,
                        country, province_state, city, address_line, postal_code, notes,
                        currency, subtotal_cents, shipping_cents, tax_cents, total_cents,
                        shipping_method_name, order_channel, payment_method, payment_status, order_status, internal_notes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [
                        $orderId,
                        $orderReference,
                        $customer['id'] ?? null,
                        $payload['customerName'],
                        $payload['customerEmail'],
                        $payload['customerPhone'],
                        $payload['country'],
                        $payload['provinceState'],
                        $payload['city'],
                        $payload['addressLine'],
                        $payload['postalCode'],
                        $payload['notes'],
                        'CAD',
                        $priced['subtotalCents'],
                        $pricing['shippingCents'],
                        $pricing['taxCents'],
                        $pricing['totalCents'],
                        $pricing['shippingMethodName'],
                        'online',
                        'square',
                        'Pending',
                        'Payment Pending',
                        '',
                    ]
                );

                foreach ($priced['lines'] as $line) {
                    Database::execute(
                        'INSERT INTO order_items (
                            id, order_id, product_id, variant_id, product_name, sku, size, color,
                            quantity, unit_price_cents, line_total_cents, image_url
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [
                            Mappers::uuid('oi'),
                            $orderId,
                            $line['productId'],
                            $line['variantId'],
                            $line['productName'],
                            $line['sku'],
                            $line['size'],
                            $line['color'],
                            $line['quantity'],
                            $line['unitPriceCents'],
                            $line['lineTotalCents'],
                            $line['imageUrl'],
                        ]
                    );
                }

                Database::execute(
                    'INSERT INTO payments (id, order_id, provider, transaction_reference, amount_cents, currency, status, raw_payload)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                    [Mappers::uuid('pay'), $orderId, 'square', $orderReference, $pricing['totalCents'], 'CAD', 'Pending', '{}']
                );
            });

            $squareApiBase = $environment === 'production'
                ? 'https://connect.squareup.com'
                : 'https://connect.squareupsandbox.com';

            $sqPayload = [
                'source_id' => $sourceId,
                'idempotency_key' => $orderReference,
                'amount_money' => [
                    'amount' => $pricing['totalCents'],
                    'currency' => 'CAD',
                ],
                'location_id' => $locationId,
                'reference_id' => substr($orderReference, 0, 40),
                'buyer_email_address' => $payload['customerEmail'],
                'note' => 'CBJ Order ' . $orderReference,
                'autocomplete' => true,
            ];
            if ($verificationToken !== '') {
                $sqPayload['verification_token'] = $verificationToken;
            }

            $sqResp = self::httpJsonRequest(
                'POST',
                $squareApiBase . '/v2/payments',
                [
                    'Authorization: Bearer ' . $accessToken,
                    'Content-Type: application/json',
                    'Square-Version: 2025-10-16',
                ],
                $sqPayload
            );

            $sqData = $sqResp['data'];
            $paymentObj = is_array($sqData['payment'] ?? null) ? $sqData['payment'] : null;

            if (!$sqResp['ok'] || $paymentObj === null || ($paymentObj['status'] ?? '') !== 'COMPLETED') {
                $errDesc = $sqData['errors'][0]['detail'] ?? 'Square payment authorization failed.';
                Database::execute("UPDATE orders SET payment_status = 'Failed', order_status = 'Cancelled', updated_at = UTC_TIMESTAMP() WHERE order_reference = ?", [$orderReference]);
                Database::execute("UPDATE payments SET status = 'Failed', raw_payload = ? WHERE transaction_reference = ?", [json_encode($sqData) ?: '{}', $orderReference]);
                Response::error((string) $errDesc, 400);
            }

            $paymentId = (string) $paymentObj['id'];
            $paidAmt = (int) ($paymentObj['amount_money']['amount'] ?? $pricing['totalCents']);
            $paidCurr = (string) ($paymentObj['amount_money']['currency'] ?? 'CAD');

            $result = self::verifyAndSettleSquarePayment($paymentId, $orderReference, $paidAmt, $paidCurr, $paymentObj);
            if ($result['status'] !== 'Successful') {
                Response::error('Square payment amount or currency verification failed.', 400);
            }

            Response::json([
                'success' => true,
                'orderReference' => $orderReference,
                'paymentId' => $paymentId,
            ], 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Square payment processing failed', 400);
        }
    }

    public static function squareWebhook(): void
    {
        try {
            $signatureKey = Env::get('SQUARE_WEBHOOK_SIGNATURE_KEY', '');
            $signatureHeader = trim((string) ($_SERVER['HTTP_X_SQUARE_SIGNATURE'] ?? ''));
            $rawBody = Response::rawBody();

            if ($signatureKey !== '') {
                if ($signatureHeader === '') {
                    Response::error('Missing Square webhook signature', 401);
                }
                $notificationUrl = Env::get('SQUARE_WEBHOOK_NOTIFICATION_URL', '');
                if ($notificationUrl === '') {
                    $notificationUrl = StoreHelpers::baseAppUrl() . '/api/webhooks/square';
                }
                $expected = base64_encode(hash_hmac('sha256', $notificationUrl . $rawBody, $signatureKey, true));
                if (!hash_equals($expected, $signatureHeader)) {
                    Response::error('Invalid Square webhook signature', 401);
                }
            }

            $event = json_decode($rawBody, true);
            if (!is_array($event)) {
                Response::error('Invalid Square webhook JSON', 400);
            }
            $eventId = trim((string) ($event['event_id'] ?? ($event['id'] ?? '')));
            $eventType = trim((string) ($event['type'] ?? ''));
            if ($eventId === '') {
                Response::error('Invalid Square webhook event', 400);
            }

            $dedupId = 'sq_' . $eventId;
            $existing = Database::queryOne('SELECT id FROM webhook_events WHERE event_id = ?', [$dedupId]);
            if ($existing !== null) {
                Response::json(['received' => true, 'duplicate' => true]);
            }

            Database::execute(
                'INSERT INTO webhook_events (id, provider, event_id, payload_hash) VALUES (?, ?, ?, ?)',
                [Mappers::uuid('wh'), 'square', $dedupId, hash('sha256', $rawBody)]
            );

            if ($eventType === 'payment.updated' || $eventType === 'payment.created') {
                $payment = $event['data']['object']['payment'] ?? null;
                if (is_array($payment)) {
                    $note = (string) ($payment['note'] ?? '');
                    if (preg_match('/CBJ-([A-Z0-9]+)/', $note, $m)) {
                        $orderRef = 'CBJ-' . $m[1];
                        if (($payment['status'] ?? '') === 'COMPLETED') {
                            $amt = (int) ($payment['amount_money']['amount'] ?? 0);
                            $curr = (string) ($payment['amount_money']['currency'] ?? 'CAD');
                            self::verifyAndSettleSquarePayment((string) $payment['id'], $orderRef, $amt, $curr, $payment);
                        }
                    }
                }
            }

            Response::json(['received' => true, 'type' => $eventType]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Square webhook error', 500);
        }
    }

    public static function flutterwaveInitialize(): void
    {
        try {
            $customer = Auth::optionalCustomer();
            $secretKey = Env::get('FLUTTERWAVE_SECRET_KEY', '');
            $cadVerifiedEnv = Env::bool('FLUTTERWAVE_CAD_VERIFIED', false);
            $settings = StoreHelpers::getWebsiteSettings();

            if ($secretKey === '' || !$cadVerifiedEnv || !Mappers::asBool($settings['flutterwave_enabled'] ?? false) || !Mappers::asBool($settings['flutterwave_cad_verified'] ?? false)) {
                Response::error('Online card checkout via Flutterwave is currently disabled until CAD settlement eligibility and server keys are verified in Admin > Website Settings.', 400);
            }

            $payload = self::validateCheckoutPayload(Response::jsonBody());
            $priced = StoreHelpers::validateAndPriceCart($payload['items']);
            $pricing = StoreHelpers::calculateShippingAndTax(
                $settings,
                $priced['subtotalCents'],
                $payload['country'],
                $payload['provinceState'],
                $payload['shippingZoneId']
            );

            $orderId = Mappers::uuid('ord');
            $orderReference = self::generateOrderReference();

            Database::transaction(static function () use ($orderId, $orderReference, $customer, $payload, $priced, $pricing): void {
                Database::execute(
                    'INSERT INTO orders (
                        id, order_reference, customer_id, customer_name, customer_email, customer_phone,
                        country, province_state, city, address_line, postal_code, notes,
                        currency, subtotal_cents, shipping_cents, tax_cents, total_cents,
                        shipping_method_name, order_channel, payment_method, payment_status, order_status, internal_notes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [
                        $orderId,
                        $orderReference,
                        $customer['id'] ?? null,
                        $payload['customerName'],
                        $payload['customerEmail'],
                        $payload['customerPhone'],
                        $payload['country'],
                        $payload['provinceState'],
                        $payload['city'],
                        $payload['addressLine'],
                        $payload['postalCode'],
                        $payload['notes'],
                        'CAD',
                        $priced['subtotalCents'],
                        $pricing['shippingCents'],
                        $pricing['taxCents'],
                        $pricing['totalCents'],
                        $pricing['shippingMethodName'],
                        'online',
                        'flutterwave',
                        'Pending',
                        'Payment Pending',
                        '',
                    ]
                );

                foreach ($priced['lines'] as $line) {
                    Database::execute(
                        'INSERT INTO order_items (
                            id, order_id, product_id, variant_id, product_name, sku, size, color,
                            quantity, unit_price_cents, line_total_cents, image_url
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [
                            Mappers::uuid('oi'),
                            $orderId,
                            $line['productId'],
                            $line['variantId'],
                            $line['productName'],
                            $line['sku'],
                            $line['size'],
                            $line['color'],
                            $line['quantity'],
                            $line['unitPriceCents'],
                            $line['lineTotalCents'],
                            $line['imageUrl'],
                        ]
                    );
                }

                Database::execute(
                    'INSERT INTO payments (id, order_id, provider, transaction_reference, amount_cents, currency, status, raw_payload)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                    [Mappers::uuid('pay'), $orderId, 'flutterwave', $orderReference, $pricing['totalCents'], 'CAD', 'Pending', '{}']
                );
            });

            $appUrl = StoreHelpers::baseAppUrl();
            $flwResp = self::httpJsonRequest(
                'POST',
                'https://api.flutterwave.com/v3/payments',
                [
                    'Authorization: Bearer ' . $secretKey,
                    'Content-Type: application/json',
                ],
                [
                    'tx_ref' => $orderReference,
                    'amount' => number_format($pricing['totalCents'] / 100, 2, '.', ''),
                    'currency' => 'CAD',
                    'redirect_url' => $appUrl . '/order-confirmation/' . $orderReference,
                    'customer' => [
                        'email' => $payload['customerEmail'],
                        'phonenumber' => $payload['customerPhone'],
                        'name' => $payload['customerName'],
                    ],
                    'customizations' => [
                        'title' => 'Casuals by Jasmine (CBJ)',
                        'description' => 'Order ' . $orderReference,
                    ],
                ]
            );

            $flwData = $flwResp['data'];
            if (!$flwResp['ok'] || ($flwData['status'] ?? '') !== 'success' || empty($flwData['data']['link'])) {
                Response::error((string) ($flwData['message'] ?? 'Unable to initialize Flutterwave checkout session.'), 502);
            }

            Response::json([
                'orderReference' => $orderReference,
                'paymentLink' => (string) $flwData['data']['link'],
            ], 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Payment initialization failed', 400);
        }
    }

    /**
     * @return array{status: string, orderReference: string}
     */
    private static function verifyAndSettleFlutterwaveTx(string $transactionId, ?string $expectedTxRef = null): array
    {
        $secretKey = Env::get('FLUTTERWAVE_SECRET_KEY', '');
        if ($secretKey === '') {
            throw new \RuntimeException('Flutterwave secret key is not configured on the server.');
        }

        $verifyResp = self::httpJsonRequest(
            'GET',
            'https://api.flutterwave.com/v3/transactions/' . rawurlencode($transactionId) . '/verify',
            ['Authorization: Bearer ' . $secretKey]
        );
        $verifyJson = $verifyResp['data'];
        $txData = is_array($verifyJson['data'] ?? null) ? $verifyJson['data'] : null;
        if (!$verifyResp['ok'] || ($verifyJson['status'] ?? '') !== 'success' || $txData === null) {
            throw new \RuntimeException('Unable to verify transaction with Flutterwave.');
        }

        $txRef = (string) ($txData['tx_ref'] ?? '');
        if ($expectedTxRef !== null && $expectedTxRef !== '' && $txRef !== $expectedTxRef) {
            throw new \RuntimeException('Transaction reference mismatch.');
        }

        $order = Database::queryOne('SELECT * FROM orders WHERE order_reference = ?', [$txRef]);
        if ($order === null) {
            throw new \RuntimeException('Associated order record not found.');
        }

        $paidCents = (int) round(((float) ($txData['amount'] ?? 0)) * 100);
        $currencyMatch = strtoupper((string) ($txData['currency'] ?? '')) === 'CAD';
        $amountValid = $paidCents >= (int) $order['total_cents'];
        $txSuccess = strtolower((string) ($txData['status'] ?? '')) === 'successful';
        $rawJson = json_encode($txData, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: '{}';

        if (!$txSuccess || !$currencyMatch || !$amountValid) {
            Database::execute(
                "UPDATE payments SET status = 'Failed', provider_transaction_id = ?, raw_payload = ? WHERE transaction_reference = ?",
                [(string) ($txData['id'] ?? ''), $rawJson, $txRef]
            );
            Database::execute(
                "UPDATE orders SET payment_status = 'Failed', updated_at = UTC_TIMESTAMP() WHERE id = ? AND payment_status != 'Successful'",
                [$order['id']]
            );
            return ['status' => 'Failed', 'orderReference' => $txRef];
        }

        Database::transaction(static function () use ($order, $txData, $rawJson, $txRef): void {
            $fresh = Database::queryOne('SELECT * FROM orders WHERE id = ? FOR UPDATE', [$order['id']]);
            if ($fresh === null || $fresh['payment_status'] === 'Successful') {
                return;
            }
            Database::execute(
                "UPDATE payments SET status = 'Successful', provider_transaction_id = ?, raw_payload = ?, verified_at = UTC_TIMESTAMP() WHERE transaction_reference = ?",
                [(string) ($txData['id'] ?? ''), $rawJson, $txRef]
            );
            Database::execute(
                "UPDATE orders SET payment_status = 'Successful', order_status = 'Paid', updated_at = UTC_TIMESTAMP() WHERE id = ?",
                [$order['id']]
            );
            $items = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$order['id']]);
            foreach ($items as $item) {
                $variant = Database::queryOne('SELECT stock_quantity FROM product_variants WHERE id = ? FOR UPDATE', [$item['variant_id']]);
                $prev = (int) ($variant['stock_quantity'] ?? 0);
                $next = max(0, $prev - (int) $item['quantity']);
                Database::execute('UPDATE product_variants SET stock_quantity = ? WHERE id = ?', [$next, $item['variant_id']]);
                Database::execute(
                    'INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, reference_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                    [Mappers::uuid('sm'), $item['variant_id'], $item['product_id'], -(int) $item['quantity'], $prev, $next, 'Verified Online Sale', $order['order_reference']]
                );
            }
        });

        return ['status' => 'Successful', 'orderReference' => $txRef];
    }

    public static function flutterwaveVerify(): void
    {
        try {
            $txId = trim((string) ($_GET['transaction_id'] ?? ''));
            $txRef = trim((string) ($_GET['tx_ref'] ?? ''));
            if ($txId === '' || $txRef === '') {
                Response::error('Missing transaction_id or tx_ref', 400);
            }
            $result = self::verifyAndSettleFlutterwaveTx($txId, $txRef);
            Response::json($result);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Verification failed', 400);
        }
    }

    public static function flutterwaveWebhook(): void
    {
        try {
            $expectedHash = Env::get('FLUTTERWAVE_WEBHOOK_HASH', '');
            $signature = (string) ($_SERVER['HTTP_VERIF_HASH'] ?? '');
            if ($expectedHash === '' || $signature === '' || !hash_equals($expectedHash, $signature)) {
                Response::error('Invalid webhook signature', 401);
            }

            $body = Response::jsonBody();
            $eventId = trim((string) ($body['data']['id'] ?? ''));
            if ($eventId === '') {
                Response::error('Invalid webhook payload', 400);
            }

            $dedupId = 'flw_' . $eventId;
            $existing = Database::queryOne('SELECT id FROM webhook_events WHERE event_id = ?', [$dedupId]);
            if ($existing !== null) {
                Response::json(['received' => true, 'duplicate' => true]);
            }

            Database::execute(
                'INSERT INTO webhook_events (id, provider, event_id, payload_hash) VALUES (?, ?, ?, ?)',
                [Mappers::uuid('wh'), 'flutterwave', $dedupId, hash('sha256', Response::rawBody())]
            );

            $result = self::verifyAndSettleFlutterwaveTx($eventId);
            Auth::recordAuditLog('webhook', 'flutterwave', 'webhook@flutterwave', 'PAYMENT_WEBHOOK_PROCESSED', 'order', $result['orderReference'], ['eventId' => $eventId, 'status' => $result['status']]);
            Response::json(['received' => true, 'status' => $result['status']]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Webhook error', 500);
        }
    }
}
