<?php
declare(strict_types=1);

namespace Cbj\Routes;

use Cbj\Auth;
use Cbj\Config\Env;
use Cbj\Cors;
use Cbj\Database;
use Cbj\Mappers;
use Cbj\Response;
use Cbj\SquareClient;
use Cbj\StoreHelpers;

final class CheckoutRoutes
{
    private static ?bool $hasSquareCols = null;

    private static function generateOrderReference(): string
    {
        $rand = strtoupper(bin2hex(random_bytes(3)));
        $stamp = substr((string) (int) (microtime(true) * 1000), -4);
        return 'CBJ-' . $stamp . $rand;
    }

    private static function ensureOrdersSquareColumns(): bool
    {
        if (self::$hasSquareCols !== null) {
            return self::$hasSquareCols;
        }
        try {
            $col = Database::queryOne("SHOW COLUMNS FROM orders LIKE 'square_payment_link_id'");
            if ($col !== null) {
                $col2 = Database::queryOne("SHOW COLUMNS FROM orders LIKE 'square_order_id'");
                if ($col2 !== null) {
                    self::$hasSquareCols = true;
                    return true;
                }
            }
            Database::execute(
                'ALTER TABLE orders
                 ADD COLUMN IF NOT EXISTS `square_payment_link_id` VARCHAR(191) NULL DEFAULT NULL,
                 ADD COLUMN IF NOT EXISTS `square_order_id` VARCHAR(191) NULL DEFAULT NULL'
            );
            $verify = Database::queryOne("SHOW COLUMNS FROM orders LIKE 'square_order_id'");
            self::$hasSquareCols = $verify !== null;
        } catch (\Throwable $e) {
            self::$hasSquareCols = false;
        }
        return self::$hasSquareCols;
    }

    /**
     * @param array<string, mixed>|null $body
     */
    private static function resolveFrontendOrigin(?array $body = null): string
    {
        $candidates = [];
        if (is_array($body) && isset($body['returnBaseUrl']) && is_string($body['returnBaseUrl'])) {
            $candidates[] = $body['returnBaseUrl'];
        }
        if (!empty($_SERVER['HTTP_ORIGIN']) && is_string($_SERVER['HTTP_ORIGIN'])) {
            $candidates[] = $_SERVER['HTTP_ORIGIN'];
        }

        $allowed = Cors::allowedOrigins();
        foreach ($candidates as $raw) {
            $normalized = Cors::normalizeOrigin($raw);
            if ($normalized === null) {
                continue;
            }
            if (count($allowed) === 0 || in_array($normalized, $allowed, true)) {
                return $normalized;
            }
        }

        return StoreHelpers::baseAppUrl();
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

    /**
     * Must be called inside Database::transaction.
     * @param array<int, array<string, mixed>> $items
     */
    private static function reserveOrderStock(string $orderReference, array $items, string $reason = 'Reserved for Square Checkout'): void
    {
        foreach ($items as $item) {
            $qty = max(1, (int) ($item['quantity'] ?? 1));
            $variantId = (string) ($item['variantId'] ?? $item['variant_id'] ?? '');
            $productId = (string) ($item['productId'] ?? $item['product_id'] ?? '');
            $productName = (string) ($item['productName'] ?? $item['product_name'] ?? 'Item');
            $size = (string) ($item['size'] ?? '');
            $color = (string) ($item['color'] ?? '');

            $v = Database::queryOne('SELECT stock_quantity FROM product_variants WHERE id = ? FOR UPDATE', [$variantId]);
            $prevStock = (int) ($v['stock_quantity'] ?? 0);
            if ($v === null || $prevStock < $qty) {
                throw new \RuntimeException(sprintf('Insufficient stock for %s (%s / %s).', $productName, $size, $color));
            }
            $newStock = $prevStock - $qty;
            Database::execute('UPDATE product_variants SET stock_quantity = ? WHERE id = ?', [$newStock, $variantId]);
            Database::execute(
                'INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, reference_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [Mappers::uuid('sm'), $variantId, $productId, -$qty, $prevStock, $newStock, $reason, $orderReference]
            );
        }
    }

    private static function restoreReservedStock(string $orderId, string $orderReference, string $reason): void
    {
        Database::transaction(static function () use ($orderId, $orderReference, $reason): void {
            $movement = Database::queryOne(
                'SELECT COALESCE(SUM(delta), 0) AS net_delta FROM stock_movements WHERE reference_id = ? FOR UPDATE',
                [$orderReference]
            );
            $netDelta = (int) ($movement['net_delta'] ?? 0);
            if ($netDelta >= 0) {
                return; // Idempotent exit when nothing is currently reserved
            }

            $items = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$orderId]);
            foreach ($items as $item) {
                $qty = max(1, (int) $item['quantity']);
                $v = Database::queryOne('SELECT stock_quantity FROM product_variants WHERE id = ? FOR UPDATE', [$item['variant_id']]);
                $prevStock = (int) ($v['stock_quantity'] ?? 0);
                $newStock = $prevStock + $qty;
                Database::execute('UPDATE product_variants SET stock_quantity = ? WHERE id = ?', [$newStock, $item['variant_id']]);
                Database::execute(
                    'INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, reference_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                    [Mappers::uuid('sm'), $item['variant_id'], $item['product_id'], $qty, $prevStock, $newStock, $reason, $orderReference]
                );
            }
        });
    }

    /**
     * @return array<string, mixed>
     */
    private static function buildWhatsappOrder(array $body, ?array $customer): array
    {
        $payload = self::validateCheckoutPayload($body);
        $settings = StoreHelpers::getWebsiteSettings();
        if (Mappers::asBool($settings['whatsapp_enabled'] ?? true) === false) {
            throw new \RuntimeException('WhatsApp ordering is currently disabled.');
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

        return [
            'success' => true,
            'paymentMethod' => 'whatsapp',
            'orderReference' => $orderReference,
            'orderId' => $orderId,
            'totalCents' => $pricing['totalCents'],
            'whatsappConfigured' => $digits !== '',
            'whatsappUrl' => $whatsappUrl,
            'whatsappMessage' => $message,
        ];
    }

    public static function whatsappOrder(): void
    {
        try {
            $customer = Auth::optionalCustomer();
            $result = self::buildWhatsappOrder(Response::jsonBody(), $customer);
            Response::json($result, 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to create WhatsApp order', 400);
        }
    }

    /**
     * @param 'bank_transfer'|'pay_on_delivery' $paymentMethod
     * @return array<string, mixed>
     */
    private static function buildOfflinePaymentOrder(array $body, ?array $customer, string $paymentMethod, string $initialOrderStatus, string $paymentReferenceNote = ''): array
    {
        $payload = self::validateCheckoutPayload($body);
        $settings = StoreHelpers::getWebsiteSettings();

        if ($paymentMethod === 'bank_transfer' && !Mappers::asBool($settings['bank_transfer_enabled'] ?? true)) {
            throw new \RuntimeException('Bank transfer payment is currently disabled.');
        }
        if ($paymentMethod === 'pay_on_delivery' && !Mappers::asBool($settings['pay_on_delivery_enabled'] ?? true)) {
            throw new \RuntimeException('Pay on delivery is currently disabled.');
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

        return [
            'success' => true,
            'orderReference' => $orderReference,
            'orderId' => $orderId,
            'totalCents' => $pricing['totalCents'],
            'paymentMethod' => $paymentMethod,
        ];
    }

    public static function bankTransferOrder(): void
    {
        try {
            $result = self::buildOfflinePaymentOrder(Response::jsonBody(), Auth::optionalCustomer(), 'bank_transfer', 'Awaiting Payment');
            Response::json($result, 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to place bank transfer order', 400);
        }
    }

    public static function payOnDeliveryOrder(): void
    {
        try {
            $result = self::buildOfflinePaymentOrder(Response::jsonBody(), Auth::optionalCustomer(), 'pay_on_delivery', 'Processing');
            Response::json($result, 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to place Pay on Delivery order', 400);
        }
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

            // Prevent double-deduction if stock was already reserved during checkout / retry
            $movement = Database::queryOne(
                'SELECT COALESCE(SUM(delta), 0) AS net_delta FROM stock_movements WHERE reference_id = ? FOR UPDATE',
                [$order['order_reference']]
            );
            $netDelta = (int) ($movement['net_delta'] ?? 0);
            if ($netDelta >= 0) {
                $items = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$order['id']]);
                foreach ($items as $item) {
                    $qty = max(1, (int) $item['quantity']);
                    $variant = Database::queryOne('SELECT stock_quantity FROM product_variants WHERE id = ? FOR UPDATE', [$item['variant_id']]);
                    $prevStock = (int) ($variant['stock_quantity'] ?? 0);
                    $newStock = max(0, $prevStock - $qty);
                    Database::execute('UPDATE product_variants SET stock_quantity = ? WHERE id = ?', [$newStock, $item['variant_id']]);
                    Database::execute(
                        'INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, reference_id)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                        [
                            Mappers::uuid('sm'),
                            $item['variant_id'],
                            $item['product_id'],
                            -$qty,
                            $prevStock,
                            $newStock,
                            'Verified Square Sale',
                            $order['order_reference'],
                        ]
                    );
                }
            }
        });

        return ['status' => 'Successful', 'orderReference' => $orderReference];
    }

    /**
     * Extracts Square Payment Link ID & Square Order ID from either orders table columns or payments backup JSON.
     * @return array{squarePaymentLinkId: string, squareOrderId: string}
     */
    private static function resolveSquareIdsForOrder(array $order): array
    {
        $linkId = trim((string) ($order['square_payment_link_id'] ?? ''));
        $sqOrderId = trim((string) ($order['square_order_id'] ?? ''));

        if ($linkId === '' || $sqOrderId === '') {
            $paymentRow = Database::queryOne(
                'SELECT provider_transaction_id, raw_payload FROM payments WHERE transaction_reference = ? LIMIT 1',
                [$order['order_reference']]
            );
            if ($paymentRow !== null) {
                $payload = json_decode((string) ($paymentRow['raw_payload'] ?? '{}'), true);
                if (is_array($payload)) {
                    if ($linkId === '' && !empty($payload['squarePaymentLinkId'])) {
                        $linkId = trim((string) $payload['squarePaymentLinkId']);
                    }
                    if ($linkId === '' && !empty($payload['payment_link']['id'])) {
                        $linkId = trim((string) $payload['payment_link']['id']);
                    }
                    if ($sqOrderId === '' && !empty($payload['squareOrderId'])) {
                        $sqOrderId = trim((string) $payload['squareOrderId']);
                    }
                    if ($sqOrderId === '' && !empty($payload['payment_link']['order_id'])) {
                        $sqOrderId = trim((string) $payload['payment_link']['order_id']);
                    }
                }
            }
        }

        return [
            'squarePaymentLinkId' => $linkId,
            'squareOrderId' => $sqOrderId,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function queryAndVerifySquareOrder(array $order, string $environment, string $accessToken): array
    {
        $ids = self::resolveSquareIdsForOrder($order);
        $squareOrderId = $ids['squareOrderId'];
        $paymentLinkId = $ids['squarePaymentLinkId'];

        if ($squareOrderId === '' && $paymentLinkId !== '') {
            $link = SquareClient::fetchPaymentLink($environment, $accessToken, $paymentLinkId);
            if (is_array($link) && !empty($link['order_id'])) {
                $squareOrderId = (string) $link['order_id'];
                if (self::ensureOrdersSquareColumns()) {
                    Database::execute('UPDATE orders SET square_order_id = ? WHERE id = ?', [$squareOrderId, $order['id']]);
                }
            }
        }

        if ($squareOrderId === '') {
            return [
                'paid' => false,
                'status' => (string) $order['payment_status'],
                'orderStatus' => (string) $order['order_status'],
                'message' => 'No Square checkout session is linked to this order yet.',
            ];
        }

        $sqOrder = SquareClient::fetchOrder($environment, $accessToken, $squareOrderId);
        if ($sqOrder === null) {
            return [
                'paid' => false,
                'status' => (string) $order['payment_status'],
                'orderStatus' => (string) $order['order_status'],
                'squareOrderId' => $squareOrderId,
                'message' => 'Unable to retrieve order status from Square right now.',
            ];
        }

        $tenders = is_array($sqOrder['tenders'] ?? null) ? $sqOrder['tenders'] : [];
        foreach ($tenders as $t) {
            if (!is_array($t)) {
                continue;
            }
            $pid = trim((string) ($t['payment_id'] ?? ($t['id'] ?? '')));
            if ($pid === '') {
                continue;
            }
            $payment = SquareClient::fetchPayment($environment, $accessToken, $pid);
            if ($payment === null) {
                continue;
            }
            if (strtoupper((string) ($payment['status'] ?? '')) === 'COMPLETED') {
                $amt = (int) ($payment['amount_money']['amount'] ?? 0);
                $curr = (string) ($payment['amount_money']['currency'] ?? 'CAD');
                $settled = self::verifyAndSettleSquarePayment(
                    (string) $payment['id'],
                    (string) $order['order_reference'],
                    $amt,
                    $curr,
                    $payment
                );
                if ($settled['status'] === 'Successful') {
                    return [
                        'paid' => true,
                        'status' => 'Successful',
                        'orderStatus' => 'Paid',
                        'paymentId' => (string) $payment['id'],
                        'squareOrderId' => $squareOrderId,
                        'squareState' => (string) ($sqOrder['state'] ?? 'COMPLETED'),
                    ];
                }
                return [
                    'paid' => false,
                    'status' => 'Failed',
                    'orderStatus' => (string) $order['order_status'],
                    'paymentId' => (string) $payment['id'],
                    'squareOrderId' => $squareOrderId,
                    'squareState' => (string) ($sqOrder['state'] ?? ''),
                    'message' => 'Square payment amount or currency did not match order total (CAD).',
                ];
            }
        }

        return [
            'paid' => false,
            'status' => (string) $order['payment_status'],
            'orderStatus' => (string) $order['order_status'],
            'squareOrderId' => $squareOrderId,
            'squareState' => (string) ($sqOrder['state'] ?? 'OPEN'),
            'message' => 'Payment has not been completed on Square yet.',
        ];
    }

    public static function checkout(): void
    {
        try {
            $customer = Auth::optionalCustomer();
            $body = Response::jsonBody();
            $paymentMethod = trim((string) ($body['paymentMethod'] ?? 'square'));

            if ($paymentMethod === 'whatsapp') {
                Response::json(self::buildWhatsappOrder($body, $customer), 201);
            }
            if ($paymentMethod === 'bank_transfer') {
                Response::json(self::buildOfflinePaymentOrder($body, $customer, 'bank_transfer', 'Awaiting Payment'), 201);
            }
            if ($paymentMethod === 'pay_on_delivery') {
                Response::json(self::buildOfflinePaymentOrder($body, $customer, 'pay_on_delivery', 'Processing'), 201);
            }
            if ($paymentMethod !== 'square') {
                Response::error('Unsupported payment method: ' . $paymentMethod, 400);
            }

            $settings = StoreHelpers::getWebsiteSettings();
            if (!Mappers::asBool($settings['square_enabled'] ?? true)) {
                Response::error('Square payments are currently disabled in Admin > Website Settings.', 400);
            }

            $creds = StoreHelpers::getEffectiveSquareCredentials($settings);
            if ($creds['accessToken'] === '') {
                Response::error('Square payment gateway is missing a Square Access Token. Configure it in Admin > Website Settings.', 400);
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

            $locRes = SquareClient::resolveActiveLocationId($creds['environment'], $creds['accessToken'], $creds['locationId']);
            if (!$locRes['ok'] || $locRes['locationId'] === '') {
                Response::error($locRes['error'] ?: 'Could not resolve an active CAD Square Location ID.', 400);
            }

            $orderId = Mappers::uuid('ord');
            $orderReference = self::generateOrderReference();
            $frontendOrigin = self::resolveFrontendOrigin($body);
            $redirectUrl = $frontendOrigin . '/order-confirmation/' . rawurlencode($orderReference) . '?method=square';

            Database::transaction(static function () use ($orderId, $orderReference, $customer, $payload, $priced, $pricing): void {
                self::reserveOrderStock($orderReference, $priced['lines'], 'Reserved for Square Checkout');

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

            $linkRes = SquareClient::createPaymentLink(
                $creds['environment'],
                $creds['accessToken'],
                $locRes['locationId'],
                $orderReference,
                (int) $pricing['totalCents'],
                $orderReference,
                $payload['customerEmail'],
                $redirectUrl
            );

            if (empty($linkRes['ok']) || empty($linkRes['checkoutUrl'])) {
                self::restoreReservedStock($orderId, $orderReference, 'Restored (Square Link Creation Failed)');
                Database::execute(
                    "UPDATE orders SET payment_status = 'Failed', order_status = 'Cancelled', updated_at = UTC_TIMESTAMP() WHERE id = ?",
                    [$orderId]
                );
                Database::execute(
                    "UPDATE payments SET status = 'Failed', raw_payload = ? WHERE transaction_reference = ?",
                    [json_encode($linkRes['raw'] ?? [], JSON_UNESCAPED_SLASHES) ?: '{}', $orderReference]
                );
                Response::error((string) ($linkRes['errorMessage'] ?? 'Unable to create Square payment link.'), 502);
            }

            $sqLinkId = (string) ($linkRes['squarePaymentLinkId'] ?? '');
            $sqOrderId = (string) ($linkRes['squareOrderId'] ?? '');

            if (self::ensureOrdersSquareColumns()) {
                Database::execute(
                    'UPDATE orders SET square_payment_link_id = ?, square_order_id = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
                    [$sqLinkId !== '' ? $sqLinkId : null, $sqOrderId !== '' ? $sqOrderId : null, $orderId]
                );
            }

            $paymentPayload = json_encode([
                'squarePaymentLinkId' => $sqLinkId,
                'squareOrderId' => $sqOrderId,
                'response' => $linkRes['raw'] ?? [],
            ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: '{}';

            Database::execute(
                'UPDATE payments SET provider_transaction_id = ?, raw_payload = ? WHERE transaction_reference = ?',
                [$sqOrderId !== '' ? $sqOrderId : ($sqLinkId !== '' ? $sqLinkId : null), $paymentPayload, $orderReference]
            );

            Response::json([
                'success' => true,
                'orderReference' => $orderReference,
                'orderId' => $orderId,
                'totalCents' => $pricing['totalCents'],
                'paymentMethod' => 'square',
                'checkoutUrl' => (string) $linkRes['checkoutUrl'],
                'squarePaymentLinkId' => $sqLinkId,
                'squareOrderId' => $sqOrderId !== '' ? $sqOrderId : null,
            ], 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Checkout initialization failed', 400);
        }
    }

    public static function verifySquareOrder(string $orderReference): void
    {
        try {
            $order = Database::queryOne('SELECT * FROM orders WHERE order_reference = ?', [$orderReference]);
            if ($order === null) {
                Response::error('Order not found', 404);
            }

            if ($order['payment_status'] === 'Successful') {
                Response::json([
                    'paid' => true,
                    'alreadyPaid' => true,
                    'status' => 'Successful',
                    'orderStatus' => (string) $order['order_status'],
                    'orderReference' => $orderReference,
                ]);
            }

            if ($order['payment_method'] !== 'square') {
                Response::error('This order does not use Square payment.', 400);
            }

            $settings = StoreHelpers::getWebsiteSettings();
            $creds = StoreHelpers::getEffectiveSquareCredentials($settings);
            if ($creds['accessToken'] === '') {
                Response::error('Square Access Token is not configured on the server.', 400);
            }

            $result = self::queryAndVerifySquareOrder($order, $creds['environment'], $creds['accessToken']);
            $result['orderReference'] = $orderReference;
            $result['canRetry'] = !$result['paid'];
            Response::json($result);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Square payment verification failed', 400);
        }
    }

    public static function retrySquareOrder(string $orderReference): void
    {
        try {
            $order = Database::queryOne('SELECT * FROM orders WHERE order_reference = ?', [$orderReference]);
            if ($order === null) {
                Response::error('Order not found', 404);
            }

            if ($order['payment_status'] === 'Successful') {
                Response::json([
                    'paid' => true,
                    'alreadyPaid' => true,
                    'orderReference' => $orderReference,
                ]);
            }

            if ($order['payment_method'] !== 'square') {
                Response::error('Only Square orders can be retried with Square.', 400);
            }

            $settings = StoreHelpers::getWebsiteSettings();
            if (!Mappers::asBool($settings['square_enabled'] ?? true)) {
                Response::error('Square payments are currently disabled in Admin Settings.', 400);
            }

            $creds = StoreHelpers::getEffectiveSquareCredentials($settings);
            if ($creds['accessToken'] === '') {
                Response::error('Square Access Token is not configured on the server.', 400);
            }

            // Guard: avoid charging again if payment already succeeded on Square
            $ids = self::resolveSquareIdsForOrder($order);
            if ($ids['squareOrderId'] !== '' || $ids['squarePaymentLinkId'] !== '') {
                $existingCheck = self::queryAndVerifySquareOrder($order, $creds['environment'], $creds['accessToken']);
                if (!empty($existingCheck['paid'])) {
                    Response::json([
                        'paid' => true,
                        'alreadyPaid' => true,
                        'orderReference' => $orderReference,
                    ]);
                }
            }

            $locRes = SquareClient::resolveActiveLocationId($creds['environment'], $creds['accessToken'], $creds['locationId']);
            if (!$locRes['ok'] || $locRes['locationId'] === '') {
                Response::error($locRes['error'] ?: 'Could not resolve an active CAD Square Location ID.', 400);
            }

            $orderItems = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$order['id']]);
            $reservedInThisCall = false;

            Database::transaction(static function () use ($order, $orderReference, $orderItems, &$reservedInThisCall): void {
                $movement = Database::queryOne(
                    'SELECT COALESCE(SUM(delta), 0) AS net_delta FROM stock_movements WHERE reference_id = ? FOR UPDATE',
                    [$orderReference]
                );
                $netDelta = (int) ($movement['net_delta'] ?? 0);
                if ($netDelta >= 0) {
                    self::reserveOrderStock($orderReference, $orderItems, 'Reserved for Square Retry');
                    $reservedInThisCall = true;
                }

                Database::execute(
                    "UPDATE orders SET payment_status = 'Pending', order_status = 'Payment Pending', updated_at = UTC_TIMESTAMP() WHERE id = ?",
                    [$order['id']]
                );
            });

            $body = Response::jsonBody();
            $frontendOrigin = self::resolveFrontendOrigin($body);
            $redirectUrl = $frontendOrigin . '/order-confirmation/' . rawurlencode($orderReference) . '?method=square';
            $retryKey = $orderReference . '-r-' . bin2hex(random_bytes(4));

            $linkRes = SquareClient::createPaymentLink(
                $creds['environment'],
                $creds['accessToken'],
                $locRes['locationId'],
                $retryKey,
                (int) $order['total_cents'],
                $orderReference,
                (string) $order['customer_email'],
                $redirectUrl
            );

            if (empty($linkRes['ok']) || empty($linkRes['checkoutUrl'])) {
                if ($reservedInThisCall) {
                    self::restoreReservedStock((string) $order['id'], $orderReference, 'Restored (Square Retry Link Failed)');
                }
                Database::execute("UPDATE orders SET payment_status = 'Failed', updated_at = UTC_TIMESTAMP() WHERE id = ?", [$order['id']]);
                Response::error((string) ($linkRes['errorMessage'] ?? 'Unable to create Square retry payment link.'), 502);
            }

            $sqLinkId = (string) ($linkRes['squarePaymentLinkId'] ?? '');
            $sqOrderId = (string) ($linkRes['squareOrderId'] ?? '');

            if (self::ensureOrdersSquareColumns()) {
                Database::execute(
                    'UPDATE orders SET square_payment_link_id = ?, square_order_id = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
                    [$sqLinkId !== '' ? $sqLinkId : null, $sqOrderId !== '' ? $sqOrderId : null, $order['id']]
                );
            }

            $paymentPayload = json_encode([
                'squarePaymentLinkId' => $sqLinkId,
                'squareOrderId' => $sqOrderId,
                'response' => $linkRes['raw'] ?? [],
            ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: '{}';

            Database::execute(
                "UPDATE payments SET status = 'Pending', provider_transaction_id = ?, raw_payload = ? WHERE transaction_reference = ?",
                [$sqOrderId !== '' ? $sqOrderId : ($sqLinkId !== '' ? $sqLinkId : null), $paymentPayload, $orderReference]
            );

            Response::json([
                'success' => true,
                'orderReference' => $orderReference,
                'checkoutUrl' => (string) $linkRes['checkoutUrl'],
                'squarePaymentLinkId' => $sqLinkId,
                'squareOrderId' => $sqOrderId !== '' ? $sqOrderId : null,
            ]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Unable to retry Square payment', 400);
        }
    }

    public static function squareCharge(): void
    {
        Response::error(
            'Embedded card tokenization has been replaced by hosted Square checkout via POST /api/checkout.',
            410
        );
    }

    public static function squareWebhook(): void
    {
        try {
            $settings = StoreHelpers::getWebsiteSettings();
            $creds = StoreHelpers::getEffectiveSquareCredentials($settings);
            $signatureKey = $creds['webhookSignatureKey'];
            $signatureHeader = trim((string) ($_SERVER['HTTP_X_SQUARE_SIGNATURE'] ?? ''));
            $rawBody = Response::rawBody();

            if ($signatureKey !== '') {
                if ($signatureHeader === '') {
                    Response::error('Missing Square webhook signature', 401);
                }

                $host = (string) ($_SERVER['HTTP_HOST'] ?? '');
                $reqUri = (string) ($_SERVER['REQUEST_URI'] ?? '/api/webhooks/square');
                $reqPath = (string) parse_url($reqUri, PHP_URL_PATH);
                $candidates = array_filter([
                    Env::get('SQUARE_WEBHOOK_NOTIFICATION_URL', ''),
                    StoreHelpers::baseAppUrl() . '/api/webhooks/square',
                    $host !== '' ? ('https://' . $host . $reqPath) : '',
                    $host !== '' ? ('http://' . $host . $reqPath) : '',
                    $host !== '' ? ('https://' . $host . '/api/webhooks/square') : '',
                ]);

                $valid = false;
                foreach ($candidates as $url) {
                    $expected = base64_encode(hash_hmac('sha256', $url . $rawBody, $signatureKey, true));
                    if (hash_equals($expected, $signatureHeader)) {
                        $valid = true;
                        break;
                    }
                }

                if (!$valid) {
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
                if (is_array($payment) && !empty($payment['id'])) {
                    $trustedPayment = $creds['accessToken'] !== ''
                        ? (SquareClient::fetchPayment($creds['environment'], $creds['accessToken'], (string) $payment['id']) ?? $payment)
                        : $payment;

                    $sqOrderId = trim((string) ($trustedPayment['order_id'] ?? ($payment['order_id'] ?? '')));
                    $refId = trim((string) ($trustedPayment['reference_id'] ?? ($payment['reference_id'] ?? '')));
                    $note = (string) ($trustedPayment['note'] ?? ($payment['note'] ?? ''));
                    $noteRef = preg_match('/CBJ-([A-Z0-9]+)/', $note, $m) ? ('CBJ-' . $m[1]) : '';

                    $order = null;
                    if ($sqOrderId !== '' && self::ensureOrdersSquareColumns()) {
                        $order = Database::queryOne('SELECT * FROM orders WHERE square_order_id = ?', [$sqOrderId]);
                    }
                    if ($order === null && $sqOrderId !== '') {
                        $payRow = Database::queryOne('SELECT transaction_reference FROM payments WHERE provider_transaction_id = ? LIMIT 1', [$sqOrderId]);
                        if ($payRow !== null) {
                            $order = Database::queryOne('SELECT * FROM orders WHERE order_reference = ?', [$payRow['transaction_reference']]);
                        }
                    }
                    if ($order === null && $refId !== '') {
                        $order = Database::queryOne('SELECT * FROM orders WHERE order_reference = ?', [$refId]);
                    }
                    if ($order === null && $noteRef !== '') {
                        $order = Database::queryOne('SELECT * FROM orders WHERE order_reference = ?', [$noteRef]);
                    }

                    if ($order !== null && strtoupper((string) ($trustedPayment['status'] ?? '')) === 'COMPLETED') {
                        $amt = (int) ($trustedPayment['amount_money']['amount'] ?? 0);
                        $curr = (string) ($trustedPayment['amount_money']['currency'] ?? 'CAD');
                        self::verifyAndSettleSquarePayment(
                            (string) $trustedPayment['id'],
                            (string) $order['order_reference'],
                            $amt,
                            $curr,
                            $trustedPayment
                        );
                        Auth::recordAuditLog('webhook', 'square', 'webhook@square', 'PAYMENT_WEBHOOK_PROCESSED', 'order', (string) $order['order_reference'], [
                            'eventId' => $eventId,
                            'paymentId' => (string) $trustedPayment['id'],
                            'status' => 'Successful',
                        ]);
                    }
                }
            }

            Response::json(['received' => true, 'type' => $eventType]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Square webhook error', 500);
        }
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
