<?php
declare(strict_types=1);

namespace Cbj\Routes;

use Cbj\Auth;
use Cbj\Database;
use Cbj\Mappers;
use Cbj\PdfInvoice;
use Cbj\Response;
use Cbj\StoreHelpers;

final class CustomerRoutes
{
    public static function register(): void
    {
        $body = Response::jsonBody();
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $fullName = trim((string) ($body['fullName'] ?? ''));
        $phone = trim((string) ($body['phone'] ?? ''));
        $password = (string) ($body['password'] ?? '');

        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::error('Valid email address is required', 400);
        }
        if ($fullName === '') {
            Response::error('Full name is required', 400);
        }
        if (strlen($password) < 8) {
            Response::error('Password must be at least 8 characters', 400);
        }

        $existing = Database::queryOne('SELECT id FROM customers WHERE email = ?', [$email]);
        if ($existing !== null) {
            Response::error('An account with this email already exists', 409);
        }

        $id = Mappers::uuid('cus');
        Database::execute(
            'INSERT INTO customers (id, email, full_name, phone, password_hash, is_active) VALUES (?, ?, ?, ?, ?, 1)',
            [$id, $email, $fullName, $phone, Auth::passwordHash($password)]
        );

        $token = Auth::signAuthToken(
            ['sub' => $id, 'email' => $email, 'scope' => 'customer'],
            Auth::CUSTOMER_SESSION_TTL_SECONDS
        );

        Response::json([
            'token' => $token,
            'customer' => [
                'id' => $id,
                'email' => $email,
                'full_name' => $fullName,
                'phone' => $phone,
                'is_active' => true,
            ],
        ], 201);
    }

    public static function login(): void
    {
        $body = Response::jsonBody();
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $password = (string) ($body['password'] ?? '');

        $user = Database::queryOne('SELECT * FROM customers WHERE email = ?', [$email]);
        if ($user === null || !Auth::verifyPassword($password, (string) $user['password_hash'])) {
            Response::error('Invalid email or password', 401);
        }
        if (!Mappers::asBool($user['is_active'])) {
            Response::error('This customer account is deactivated', 403);
        }

        $token = Auth::signAuthToken(
            ['sub' => (string) $user['id'], 'email' => (string) $user['email'], 'scope' => 'customer'],
            Auth::CUSTOMER_SESSION_TTL_SECONDS
        );

        Response::json([
            'token' => $token,
            'customer' => [
                'id' => (string) $user['id'],
                'email' => (string) $user['email'],
                'full_name' => (string) $user['full_name'],
                'phone' => (string) $user['phone'],
                'is_active' => true,
            ],
        ]);
    }

    public static function resetPassword(): void
    {
        $body = Response::jsonBody();
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $currentPassword = (string) ($body['currentPassword'] ?? '');
        $newPassword = (string) ($body['newPassword'] ?? '');

        if ($email === '' || strlen($newPassword) < 8) {
            Response::error('Email and a new password (min 8 chars) are required.', 400);
        }

        $user = Database::queryOne('SELECT * FROM customers WHERE email = ?', [$email]);
        if ($user === null || !Auth::verifyPassword($currentPassword, (string) $user['password_hash'])) {
            Response::error(
                'Current password verification failed. Note: automated password-reset emails require Email & Automation activation.',
                401
            );
        }

        Database::execute('UPDATE customers SET password_hash = ? WHERE id = ?', [
            Auth::passwordHash($newPassword),
            $user['id'],
        ]);
        Response::json(['message' => 'Password updated successfully.']);
    }

    public static function me(): void
    {
        $user = Auth::requireCustomer();
        Response::json(['customer' => $user]);
    }

    public static function updateMe(): void
    {
        $user = Auth::requireCustomer();
        $body = Response::jsonBody();
        $fullName = trim((string) ($body['fullName'] ?? $user['full_name']));
        $phone = trim((string) ($body['phone'] ?? $user['phone']));

        if ($fullName === '') {
            Response::error('Full name cannot be empty', 400);
        }

        Database::execute('UPDATE customers SET full_name = ?, phone = ? WHERE id = ?', [
            $fullName,
            $phone,
            $user['id'],
        ]);

        Response::json([
            'customer' => array_merge($user, ['full_name' => $fullName, 'phone' => $phone]),
        ]);
    }

    public static function addresses(): void
    {
        $user = Auth::requireCustomer();
        $rows = Database::query(
            'SELECT * FROM customer_addresses WHERE customer_id = ? ORDER BY is_default DESC, created_at DESC',
            [$user['id']]
        );
        Response::json([
            'addresses' => array_map(static fn (array $r): array => array_merge($r, [
                'is_default' => Mappers::asBool($r['is_default']),
            ]), $rows),
        ]);
    }

    public static function addAddress(): void
    {
        $user = Auth::requireCustomer();
        $body = Response::jsonBody();
        $label = trim((string) ($body['label'] ?? 'Home'));
        $fullName = trim((string) ($body['fullName'] ?? ''));
        $phone = trim((string) ($body['phone'] ?? ''));
        $country = ($body['country'] ?? '') === 'US' ? 'US' : 'CA';
        $provinceState = trim((string) ($body['provinceState'] ?? ''));
        $city = trim((string) ($body['city'] ?? ''));
        $addressLine = trim((string) ($body['addressLine'] ?? ''));
        $postalCode = trim((string) ($body['postalCode'] ?? ''));
        $isDefault = (bool) ($body['isDefault'] ?? false);

        if ($fullName === '' || $provinceState === '' || $city === '' || $addressLine === '' || $postalCode === '') {
            Response::error('All address fields are required', 400);
        }

        $id = Mappers::uuid('addr');
        if ($isDefault) {
            Database::execute('UPDATE customer_addresses SET is_default = 0 WHERE customer_id = ?', [$user['id']]);
        }

        Database::execute(
            'INSERT INTO customer_addresses
             (id, customer_id, label, full_name, phone, country, province_state, city, address_line, postal_code, is_default)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$id, $user['id'], $label, $fullName, $phone, $country, $provinceState, $city, $addressLine, $postalCode, $isDefault ? 1 : 0]
        );

        $created = Database::queryOne('SELECT * FROM customer_addresses WHERE id = ?', [$id]);
        Response::json([
            'address' => array_merge($created ?? [], ['is_default' => Mappers::asBool($created['is_default'] ?? 0)]),
        ], 201);
    }

    public static function deleteAddress(string $id): void
    {
        $user = Auth::requireCustomer();
        Database::execute('DELETE FROM customer_addresses WHERE id = ? AND customer_id = ?', [$id, $user['id']]);
        Response::json(['deleted' => true]);
    }

    public static function orders(): void
    {
        $user = Auth::requireCustomer();
        $orders = Database::query('SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC', [$user['id']]);
        $enriched = [];
        foreach ($orders as $o) {
            $items = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$o['id']]);
            $enriched[] = array_merge($o, [
                'subtotal_cents' => (int) $o['subtotal_cents'],
                'shipping_cents' => (int) $o['shipping_cents'],
                'tax_cents' => (int) $o['tax_cents'],
                'total_cents' => (int) $o['total_cents'],
                'items' => $items,
            ]);
        }
        Response::json(['orders' => $enriched]);
    }

    public static function orderByReference(string $reference): void
    {
        $customer = Auth::optionalCustomer();
        $order = Database::queryOne('SELECT * FROM orders WHERE order_reference = ?', [$reference]);
        if ($order === null) {
            Response::error('Order not found', 404);
        }

        $items = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$order['id']]);
        $isOwner = $customer !== null && $order['customer_id'] === $customer['id'];

        $payload = [
            'id' => (string) $order['id'],
            'order_reference' => (string) $order['order_reference'],
            'customer_name' => (string) $order['customer_name'],
            'country' => (string) $order['country'],
            'province_state' => (string) $order['province_state'],
            'city' => (string) $order['city'],
            'currency' => (string) $order['currency'],
            'subtotal_cents' => (int) $order['subtotal_cents'],
            'shipping_cents' => (int) $order['shipping_cents'],
            'tax_cents' => (int) $order['tax_cents'],
            'total_cents' => (int) $order['total_cents'],
            'shipping_method_name' => (string) $order['shipping_method_name'],
            'order_channel' => (string) $order['order_channel'],
            'payment_method' => (string) $order['payment_method'],
            'payment_status' => (string) $order['payment_status'],
            'order_status' => (string) $order['order_status'],
            'created_at' => (string) $order['created_at'],
            'items' => $items,
        ];

        if ($isOwner) {
            $payload['customer_email'] = (string) $order['customer_email'];
            $payload['customer_phone'] = (string) $order['customer_phone'];
            $payload['address_line'] = (string) $order['address_line'];
            $payload['postal_code'] = (string) $order['postal_code'];
        }

        Response::json(['order' => $payload]);
    }

    public static function orderInvoicePdf(string $reference): void
    {
        $customer = Auth::optionalCustomer();
        $order = Database::queryOne('SELECT * FROM orders WHERE order_reference = ?', [$reference]);
        if ($order === null) {
            Response::error('Order invoice not found', 404);
        }

        $items = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$order['id']]);
        $isOwner = $customer !== null && $order['customer_id'] === $customer['id'];
        $settings = StoreHelpers::getWebsiteSettings();

        $invoiceData = Mappers::mapOrderRowToInvoice($order, $items);
        $invoiceData['includePii'] = $isOwner;
        if (!$isOwner) {
            unset($invoiceData['customer_email'], $invoiceData['customer_phone'], $invoiceData['address_line'], $invoiceData['postal_code']);
        }

        $pdfBytes = PdfInvoice::render($invoiceData, $settings);
        $safeRef = preg_replace('/[^a-zA-Z0-9._-]/', '_', (string) $order['order_reference']) ?: 'order';

        http_response_code(200);
        header('Content-Type: application/pdf');
        header('Content-Disposition: attachment; filename="CBJ-Invoice-' . $safeRef . '.pdf"');
        header('Content-Length: ' . strlen($pdfBytes));
        echo $pdfBytes;
        exit;
    }

    public static function wishlist(): void
    {
        $user = Auth::requireCustomer();
        $rows = Database::query('SELECT product_id FROM wishlists WHERE customer_id = ?', [$user['id']]);
        Response::json([
            'productIds' => array_map(static fn (array $r): string => (string) $r['product_id'], $rows),
        ]);
    }

    public static function addWishlist(): void
    {
        $user = Auth::requireCustomer();
        $body = Response::jsonBody();
        $productId = trim((string) ($body['productId'] ?? ''));
        if ($productId === '') {
            Response::error('productId is required', 400);
        }

        $existing = Database::queryOne(
            'SELECT id FROM wishlists WHERE customer_id = ? AND product_id = ?',
            [$user['id'], $productId]
        );
        if ($existing === null) {
            Database::execute(
                'INSERT INTO wishlists (id, customer_id, product_id) VALUES (?, ?, ?)',
                [Mappers::uuid('wsh'), $user['id'], $productId]
            );
        }
        Response::json(['added' => true], 201);
    }

    public static function removeWishlist(string $productId): void
    {
        $user = Auth::requireCustomer();
        Database::execute('DELETE FROM wishlists WHERE customer_id = ? AND product_id = ?', [$user['id'], $productId]);
        Response::json(['removed' => true]);
    }

    public static function submitReview(): void
    {
        $user = Auth::requireCustomer();
        $body = Response::jsonBody();
        $productId = trim((string) ($body['productId'] ?? ''));
        $rating = (int) round((float) ($body['rating'] ?? 0));
        $title = trim((string) ($body['title'] ?? ''));
        $reviewBody = trim((string) ($body['body'] ?? ''));

        if ($productId === '' || $rating < 1 || $rating > 5 || mb_strlen($reviewBody) < 5) {
            Response::error('Product, rating (1-5), and review text (min 5 characters) are required.', 400);
        }

        $product = Database::queryOne('SELECT id FROM products WHERE id = ? AND is_published = 1', [$productId]);
        if ($product === null) {
            Response::error('Product not found', 404);
        }

        $verifiedOrder = Database::queryOne(
            "SELECT o.id
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
             WHERE o.customer_id = ?
               AND oi.product_id = ?
               AND (o.payment_status = 'Successful' OR o.order_status IN ('Paid', 'Processing', 'Shipped', 'Delivered'))
             ORDER BY o.created_at DESC
             LIMIT 1",
            [$user['id'], $productId]
        );

        Database::execute(
            'INSERT INTO reviews (id, product_id, customer_id, author_name, rating, title, body, status, is_verified_purchase, order_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                Mappers::uuid('rev'),
                $productId,
                $user['id'],
                $user['full_name'],
                $rating,
                $title,
                $reviewBody,
                'pending',
                $verifiedOrder !== null ? 1 : 0,
                $verifiedOrder['id'] ?? null,
            ]
        );

        Response::json([
            'message' => 'Thank you! Your review has been submitted and is awaiting moderation.',
            'is_verified_purchase' => $verifiedOrder !== null,
        ], 201);
    }
}
