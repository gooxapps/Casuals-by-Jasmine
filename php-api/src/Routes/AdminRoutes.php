<?php
declare(strict_types=1);

namespace Cbj\Routes;

use Cbj\Auth;
use Cbj\Config\Env;
use Cbj\Database;
use Cbj\Mappers;
use Cbj\PdfInvoice;
use Cbj\Response;
use Cbj\StoreHelpers;

final class AdminRoutes
{
    private const PRODUCT_ROLES = ['Super Admin', 'Store Manager', 'Product Manager'];
    private const ORDER_ROLES = ['Super Admin', 'Store Manager', 'Order Manager'];
    private const CONTENT_ROLES = ['Super Admin', 'Store Manager', 'Content Manager'];

    public static function bootstrapStatus(): void
    {
        $row = Database::queryOne('SELECT COUNT(*) AS cnt FROM admin_users');
        $hasPasscode = Env::get('ADMIN_PASSCODE', '') !== '';
        $needsSetup = ((int) ($row['cnt'] ?? 0) === 0) && !$hasPasscode;
        Response::json(['needsSetup' => $needsSetup]);
    }

    public static function bootstrap(): void
    {
        try {
            $body = Response::jsonBody();
            $envPasscode = Env::get('ADMIN_PASSCODE', '');
            $suppliedPasscode = (string) ($body['passcode'] ?? ($body['password'] ?? ''));
            if ($envPasscode !== '' && !hash_equals($envPasscode, $suppliedPasscode)) {
                Response::error('Bootstrap is protected by ADMIN_PASSCODE in server .env.', 403);
            }

            $email = strtolower(trim((string) ($body['email'] ?? '')));
            $name = trim((string) ($body['name'] ?? ''));
            $password = (string) ($body['password'] ?? '');

            if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                Response::error('Valid email address is required.', 400);
            }
            if ($name === '') {
                Response::error('Full name is required.', 400);
            }
            if (strlen($password) < 8) {
                Response::error('Password must be at least 8 characters.', 400);
            }

            $id = Mappers::uuid('adm');
            $hash = Auth::passwordHash($password);

            Database::transaction(static function () use ($id, $email, $name, $hash): void {
                $existing = Database::queryOne('SELECT COUNT(*) AS cnt FROM admin_users');
                if ((int) ($existing['cnt'] ?? 0) > 0) {
                    throw new \RuntimeException('Admin account has already been claimed.');
                }
                Database::execute(
                    'INSERT INTO admin_users (id, email, name, role, password_hash, is_active, last_login_at)
                     VALUES (?, ?, ?, ?, ?, 1, UTC_TIMESTAMP())',
                    [$id, $email, $name, 'Super Admin', $hash]
                );
            });

            Auth::recordAuditLog('admin', $id, $email, 'SUPER_ADMIN_CLAIMED', 'admin_user', $id);
            $token = Auth::createAdminSessionRecord($id, $email, 'Super Admin');
            Auth::setAdminSessionCookie($token);

            Response::json([
                'token' => $token,
                'admin' => [
                    'id' => $id,
                    'email' => $email,
                    'name' => $name,
                    'role' => 'Super Admin',
                    'is_active' => true,
                ],
            ], 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Bootstrap failed', 400);
        }
    }

    public static function login(): void
    {
        try {
            $body = Response::jsonBody();
            $email = strtolower(trim((string) ($body['email'] ?? '')));
            $password = (string) ($body['password'] ?? '');

            if ($email === '' || $password === '') {
                Response::error('Email and password are required', 400);
            }

            $user = Database::queryOne('SELECT * FROM admin_users WHERE email = ?', [$email]);
            $initialEmail = strtolower(trim(Env::get('INITIAL_ADMIN_EMAIL', '')));
            $passcodeMatches = $initialEmail !== '' && $email === $initialEmail && Auth::verifyEnvAdminPasscode($password);

            if ($user === null && $passcodeMatches) {
                $newId = Mappers::uuid('adm');
                $hash = Auth::passwordHash($password);
                Database::execute(
                    'INSERT INTO admin_users (id, email, name, role, password_hash, is_active, last_login_at)
                     VALUES (?, ?, ?, ?, ?, 1, UTC_TIMESTAMP())',
                    [$newId, $email, 'Super Admin', 'Super Admin', $hash]
                );
                $user = Database::queryOne('SELECT * FROM admin_users WHERE id = ?', [$newId]);
            }

            if ($user === null || (!Auth::verifyPassword($password, (string) $user['password_hash']) && !$passcodeMatches)) {
                Response::error('Invalid admin credentials', 401);
            }
            if (!Mappers::asBool($user['is_active'])) {
                Response::error('Admin account is disabled', 403);
            }

            Database::execute('UPDATE admin_users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [$user['id']]);
            $token = Auth::createAdminSessionRecord((string) $user['id'], (string) $user['email'], (string) $user['role']);
            Auth::setAdminSessionCookie($token);

            Auth::recordAuditLog('admin', (string) $user['id'], (string) $user['email'], 'ADMIN_LOGIN', 'admin_user', (string) $user['id']);

            Response::json([
                'token' => $token,
                'admin' => [
                    'id' => (string) $user['id'],
                    'email' => (string) $user['email'],
                    'name' => (string) $user['name'],
                    'role' => (string) $user['role'],
                    'is_active' => true,
                ],
            ]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Admin login failed', 500);
        }
    }

    public static function resetPassword(): void
    {
        try {
            $body = Response::jsonBody();
            $email = strtolower(trim((string) ($body['email'] ?? '')));
            $passcode = (string) ($body['passcode'] ?? ($body['currentPassword'] ?? ''));
            $newPassword = (string) ($body['newPassword'] ?? '');

            if ($email === '' || strlen($newPassword) < 8) {
                Response::error('Valid email and a new password (min 8 chars) are required.', 400);
            }

            $user = Database::queryOne('SELECT * FROM admin_users WHERE email = ?', [$email]);
            $initialEmail = strtolower(trim(Env::get('INITIAL_ADMIN_EMAIL', '')));
            $isValidPasscode = $initialEmail !== '' && $email === $initialEmail && Auth::verifyEnvAdminPasscode($passcode);
            $isValidCurrent = $user !== null && Auth::verifyPassword($passcode, (string) $user['password_hash']);

            if (!$isValidPasscode && !$isValidCurrent) {
                Response::error('Invalid administrator passcode or current password.', 401);
            }

            $newHash = Auth::passwordHash($newPassword);
            if ($user === null && $isValidPasscode) {
                $newId = Mappers::uuid('adm');
                Database::execute(
                    'INSERT INTO admin_users (id, email, name, role, password_hash, is_active, last_login_at)
                     VALUES (?, ?, ?, ?, ?, 1, UTC_TIMESTAMP())',
                    [$newId, $email, 'Super Admin', 'Super Admin', $newHash]
                );
                Auth::recordAuditLog('admin', $newId, $email, 'ADMIN_PASSWORD_SET', 'admin_user', $newId);
            } else {
                Database::execute('UPDATE admin_users SET password_hash = ? WHERE id = ?', [$newHash, $user['id']]);
                Auth::recordAuditLog('admin', (string) $user['id'], (string) $user['email'], 'ADMIN_PASSWORD_RESET', 'admin_user', (string) $user['id']);
            }

            Response::json(['message' => 'Admin password updated successfully.']);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Password reset failed', 400);
        }
    }

    public static function session(): void
    {
        try {
            $resolved = Auth::resolveAdminFromRequest();
            if ($resolved === null) {
                Response::json(['authenticated' => false, 'admin' => null, 'token' => null]);
            }
            Auth::setAdminSessionCookie($resolved['token']);
            Response::json([
                'authenticated' => true,
                'admin' => array_merge($resolved['admin'], ['is_active' => true]),
                'token' => $resolved['token'],
            ]);
        } catch (\Throwable) {
            Response::json(['authenticated' => false, 'admin' => null, 'token' => null]);
        }
    }

    public static function logout(): void
    {
        try {
            $resolved = Auth::resolveAdminFromRequest();
            $extracted = Auth::extractAdminTokenFromRequest();
            if ($extracted !== null) {
                Auth::revokeAdminSessionToken($extracted['token']);
            }
            if ($resolved !== null) {
                Auth::recordAuditLog(
                    'admin',
                    (string) $resolved['admin']['id'],
                    (string) $resolved['admin']['email'],
                    'ADMIN_LOGOUT',
                    'admin_user',
                    (string) $resolved['admin']['id']
                );
            }
        } catch (\Throwable) {
            // ignore
        }
        Auth::clearAdminSessionCookie();
        Response::json(['ok' => true]);
    }

    public static function me(): void
    {
        $admin = Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        Response::json(['admin' => $admin]);
    }

    public static function overview(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        try {
            $ordersCount = Database::queryOne('SELECT COUNT(*) AS cnt FROM orders');
            $paidRevenue = Database::queryOne("SELECT COALESCE(SUM(total_cents), 0) AS total FROM orders WHERE payment_status = 'Successful'");
            $pendingOrders = Database::queryOne("SELECT COUNT(*) AS cnt FROM orders WHERE order_status IN ('Awaiting Payment', 'Payment Pending', 'Processing')");
            $completedOrders = Database::queryOne("SELECT COUNT(*) AS cnt FROM orders WHERE order_status IN ('Delivered', 'Shipped', 'Paid')");
            $customersCount = Database::queryOne('SELECT COUNT(*) AS cnt FROM customers');
            $productsCount = Database::queryOne('SELECT COUNT(*) AS cnt FROM products WHERE is_published = 1');

            $lowStockRows = Database::query(
                'SELECT pv.id, pv.sku, pv.size, pv.color, pv.stock_quantity, pv.low_stock_threshold, p.name AS product_name
                 FROM product_variants pv
                 JOIN products p ON p.id = pv.product_id
                 WHERE pv.is_active = 1 AND pv.stock_quantity <= pv.low_stock_threshold
                 ORDER BY pv.stock_quantity ASC
                 LIMIT 10'
            );

            $recentOrders = Database::query('SELECT * FROM orders ORDER BY created_at DESC LIMIT 8');

            $paidOrdersTimeline = Database::query(
                "SELECT LEFT(CAST(created_at AS CHAR), 10) AS day,
                        COALESCE(SUM(total_cents), 0) AS revenue_cents,
                        COUNT(*) AS order_count
                 FROM orders
                 WHERE payment_status = 'Successful'
                 GROUP BY LEFT(CAST(created_at AS CHAR), 10)
                 ORDER BY day ASC
                 LIMIT 14"
            );

            Response::json([
                'metrics' => [
                    'totalOrders' => (int) ($ordersCount['cnt'] ?? 0),
                    'verifiedRevenueCents' => (int) ($paidRevenue['total'] ?? 0),
                    'pendingOrders' => (int) ($pendingOrders['cnt'] ?? 0),
                    'completedOrders' => (int) ($completedOrders['cnt'] ?? 0),
                    'totalCustomers' => (int) ($customersCount['cnt'] ?? 0),
                    'publishedProducts' => (int) ($productsCount['cnt'] ?? 0),
                    'lowStockCount' => count($lowStockRows),
                ],
                'lowStockVariants' => array_map(static fn (array $v): array => array_merge($v, [
                    'stock_quantity' => (int) $v['stock_quantity'],
                    'low_stock_threshold' => (int) $v['low_stock_threshold'],
                ]), $lowStockRows),
                'recentOrders' => array_map(static fn (array $o): array => array_merge($o, [
                    'total_cents' => (int) $o['total_cents'],
                ]), $recentOrders),
                'revenueSeries' => array_map(static fn (array $r): array => [
                    'day' => (string) $r['day'],
                    'revenueCents' => (int) $r['revenue_cents'],
                    'orderCount' => (int) $r['order_count'],
                ], $paidOrdersTimeline),
            ]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to load dashboard overview', 500);
        }
    }

    public static function listProducts(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        $raw = Database::query('SELECT * FROM products ORDER BY created_at DESC');
        Response::json(['products' => Mappers::hydrateProducts($raw)]);
    }

    public static function createProduct(): void
    {
        $admin = Auth::requireAdmin(self::PRODUCT_ROLES);
        try {
            $b = Response::jsonBody();
            $name = trim((string) ($b['name'] ?? ''));
            $sku = trim((string) ($b['sku'] ?? ''));
            $priceCents = (int) round((float) ($b['price_cents'] ?? -1));

            if ($name === '' || $sku === '' || $priceCents < 0) {
                Response::error('Product name, SKU, and valid CAD price are required.', 400);
            }

            $existingSku = Database::queryOne('SELECT id FROM products WHERE sku = ?', [$sku]);
            if ($existingSku !== null) {
                Response::error("A product with SKU \"{$sku}\" already exists. Please use a unique SKU or edit the existing product.", 409);
            }

            $baseSlug = StoreHelpers::sanitizeSlug((string) ($b['slug'] ?? $name));
            $existingSlug = Database::queryOne('SELECT id FROM products WHERE slug = ?', [$baseSlug]);
            $slug = $existingSlug !== null ? $baseSlug . '-' . substr((string) time(), -4) : $baseSlug;
            $id = Mappers::uuid('prd');

            Database::transaction(static function () use ($b, $id, $slug, $name, $sku, $priceCents, $admin): void {
                Database::execute(
                    'INSERT INTO products (
                        id, slug, name, sku, description, price_cents, compare_at_cents,
                        is_featured, is_best_seller, is_gift_eligible, is_published, seo_title, seo_description
                     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [
                        $id,
                        $slug,
                        $name,
                        $sku,
                        (string) ($b['description'] ?? ''),
                        $priceCents,
                        !empty($b['compare_at_cents']) ? (int) round((float) $b['compare_at_cents']) : null,
                        Mappers::asBool($b['is_featured'] ?? false) ? 1 : 0,
                        Mappers::asBool($b['is_best_seller'] ?? false) ? 1 : 0,
                        Mappers::asBool($b['is_gift_eligible'] ?? false) ? 1 : 0,
                        ($b['is_published'] ?? true) !== false ? 1 : 0,
                        (string) ($b['seo_title'] ?? ($name . ' — Casuals by Jasmine (CBJ)')),
                        mb_substr((string) ($b['seo_description'] ?? ($b['description'] ?? '')), 0, 160),
                    ]
                );

                $images = is_array($b['images'] ?? null) ? $b['images'] : [];
                foreach (array_values($images) as $idx => $img) {
                    if (!is_array($img) || empty($img['url']) || !StoreHelpers::isSafeUrl((string) $img['url'])) {
                        continue;
                    }
                    Database::execute(
                        'INSERT INTO product_images (id, product_id, url, alt_text, display_order) VALUES (?, ?, ?, ?, ?)',
                        [Mappers::uuid('img'), $id, (string) $img['url'], (string) ($img['alt_text'] ?? $name), $idx]
                    );
                }

                $collectionIds = is_array($b['collectionIds'] ?? null) ? $b['collectionIds'] : [];
                foreach (array_values($collectionIds) as $idx => $cid) {
                    Database::execute(
                        'INSERT INTO collection_products (collection_id, product_id, display_order) VALUES (?, ?, ?)',
                        [(string) $cid, $id, $idx]
                    );
                }

                $variants = is_array($b['variants'] ?? null) && count($b['variants']) > 0
                    ? $b['variants']
                    : [[
                        'sku' => $sku . '-OS',
                        'size' => 'One Size',
                        'color' => 'Signature',
                        'color_hex' => '#D4145A',
                        'stock_quantity' => 0,
                        'low_stock_threshold' => 3,
                    ]];

                foreach ($variants as $v) {
                    if (!is_array($v)) {
                        continue;
                    }
                    $varId = Mappers::uuid('var');
                    $qty = max(0, (int) ($v['stock_quantity'] ?? 0));
                    $varSku = (string) ($v['sku'] ?? ($sku . '-' . ($v['size'] ?? 'S') . '-' . bin2hex(random_bytes(2))));
                    Database::execute(
                        'INSERT INTO product_variants (
                            id, product_id, sku, size, color, color_hex, price_override_cents, stock_quantity, low_stock_threshold, is_active
                         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [
                            $varId,
                            $id,
                            $varSku,
                            (string) ($v['size'] ?? 'Standard'),
                            (string) ($v['color'] ?? 'Default'),
                            (string) ($v['color_hex'] ?? '#111111'),
                            !empty($v['price_override_cents']) ? (int) round((float) $v['price_override_cents']) : null,
                            $qty,
                            max(0, (int) ($v['low_stock_threshold'] ?? 3)),
                            ($v['is_active'] ?? true) !== false ? 1 : 0,
                        ]
                    );
                    if ($qty > 0) {
                        Database::execute(
                            'INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, actor_admin_id)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                            [Mappers::uuid('sm'), $varId, $id, $qty, 0, $qty, 'Initial Stock', $admin['id']]
                        );
                    }
                }
            });

            Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'PRODUCT_CREATED', 'product', $id, ['name' => $name, 'sku' => $sku]);
            $created = Database::queryOne('SELECT * FROM products WHERE id = ?', [$id]);
            $hydrated = $created !== null ? Mappers::hydrateProducts([$created]) : [];
            Response::json(['product' => $hydrated[0] ?? null], 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to create product', 400);
        }
    }

    public static function updateProduct(string $productId): void
    {
        $admin = Auth::requireAdmin(self::PRODUCT_ROLES);
        try {
            $existing = Database::queryOne('SELECT * FROM products WHERE id = ?', [$productId]);
            if ($existing === null) {
                Response::error('Product not found', 404);
            }

            $b = Response::jsonBody();
            $name = trim((string) ($b['name'] ?? $existing['name']));
            $sku = trim((string) ($b['sku'] ?? $existing['sku']));
            $priceCents = array_key_exists('price_cents', $b)
                ? (int) round((float) $b['price_cents'])
                : (int) $existing['price_cents'];

            Database::transaction(static function () use ($b, $existing, $productId, $name, $sku, $priceCents): void {
                Database::execute(
                    'UPDATE products SET
                        name = ?, sku = ?, description = ?, price_cents = ?, compare_at_cents = ?,
                        is_featured = ?, is_best_seller = ?, is_gift_eligible = ?, is_published = ?,
                        seo_title = ?, seo_description = ?, updated_at = UTC_TIMESTAMP()
                     WHERE id = ?',
                    [
                        $name,
                        $sku,
                        (string) ($b['description'] ?? $existing['description']),
                        $priceCents,
                        !empty($b['compare_at_cents']) ? (int) round((float) $b['compare_at_cents']) : null,
                        Mappers::asBool($b['is_featured'] ?? false) ? 1 : 0,
                        Mappers::asBool($b['is_best_seller'] ?? false) ? 1 : 0,
                        Mappers::asBool($b['is_gift_eligible'] ?? false) ? 1 : 0,
                        Mappers::asBool($b['is_published'] ?? false) ? 1 : 0,
                        (string) ($b['seo_title'] ?? $existing['seo_title']),
                        (string) ($b['seo_description'] ?? $existing['seo_description']),
                        $productId,
                    ]
                );

                if (isset($b['images']) && is_array($b['images'])) {
                    Database::execute('DELETE FROM product_images WHERE product_id = ?', [$productId]);
                    foreach (array_values($b['images']) as $idx => $img) {
                        if (!is_array($img) || empty($img['url']) || !StoreHelpers::isSafeUrl((string) $img['url'])) {
                            continue;
                        }
                        Database::execute(
                            'INSERT INTO product_images (id, product_id, url, alt_text, display_order) VALUES (?, ?, ?, ?, ?)',
                            [Mappers::uuid('img'), $productId, (string) $img['url'], (string) ($img['alt_text'] ?? $name), $idx]
                        );
                    }
                }

                if (isset($b['collectionIds']) && is_array($b['collectionIds'])) {
                    Database::execute('DELETE FROM collection_products WHERE product_id = ?', [$productId]);
                    foreach (array_values($b['collectionIds']) as $idx => $cid) {
                        Database::execute(
                            'INSERT INTO collection_products (collection_id, product_id, display_order) VALUES (?, ?, ?)',
                            [(string) $cid, $productId, $idx]
                        );
                    }
                }

                if (isset($b['variants']) && is_array($b['variants'])) {
                    foreach ($b['variants'] as $v) {
                        if (!is_array($v)) {
                            continue;
                        }
                        if (!empty($v['id'])) {
                            Database::execute(
                                'UPDATE product_variants SET
                                    sku = ?, size = ?, color = ?, color_hex = ?,
                                    price_override_cents = ?, low_stock_threshold = ?, is_active = ?
                                 WHERE id = ? AND product_id = ?',
                                [
                                    (string) $v['sku'],
                                    (string) $v['size'],
                                    (string) $v['color'],
                                    (string) ($v['color_hex'] ?? '#111111'),
                                    !empty($v['price_override_cents']) ? (int) round((float) $v['price_override_cents']) : null,
                                    max(0, (int) ($v['low_stock_threshold'] ?? 3)),
                                    ($v['is_active'] ?? true) !== false ? 1 : 0,
                                    (string) $v['id'],
                                    $productId,
                                ]
                            );
                        } else {
                            Database::execute(
                                'INSERT INTO product_variants (
                                    id, product_id, sku, size, color, color_hex, price_override_cents, stock_quantity, low_stock_threshold, is_active
                                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                                [
                                    Mappers::uuid('var'),
                                    $productId,
                                    (string) ($v['sku'] ?? ($sku . '-' . ($v['size'] ?? 'S') . '-' . bin2hex(random_bytes(2)))),
                                    (string) ($v['size'] ?? 'Standard'),
                                    (string) ($v['color'] ?? 'Default'),
                                    (string) ($v['color_hex'] ?? '#111111'),
                                    !empty($v['price_override_cents']) ? (int) round((float) $v['price_override_cents']) : null,
                                    max(0, (int) ($v['stock_quantity'] ?? 0)),
                                    max(0, (int) ($v['low_stock_threshold'] ?? 3)),
                                    ($v['is_active'] ?? true) !== false ? 1 : 0,
                                ]
                            );
                        }
                    }
                }
            });

            Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'PRODUCT_UPDATED', 'product', $productId);
            $updated = Database::queryOne('SELECT * FROM products WHERE id = ?', [$productId]);
            $hydrated = $updated !== null ? Mappers::hydrateProducts([$updated]) : [];
            Response::json(['product' => $hydrated[0] ?? null]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to update product', 400);
        }
    }

    public static function deleteProduct(string $productId): void
    {
        $admin = Auth::requireAdmin(self::PRODUCT_ROLES);
        try {
            $orderRef = Database::queryOne('SELECT id FROM order_items WHERE product_id = ? LIMIT 1', [$productId]);
            if ($orderRef !== null) {
                Database::execute('UPDATE products SET is_published = 0, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$productId]);
                Response::json(['archived' => true, 'message' => 'Product has existing orders and was unpublished.']);
            }
            Database::execute('DELETE FROM products WHERE id = ?', [$productId]);
            Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'PRODUCT_DELETED', 'product', $productId);
            Response::json(['deleted' => true]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to delete product', 400);
        }
    }

    public static function listCollections(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        $collections = StoreHelpers::getCollections(false);
        $links = Database::query('SELECT collection_id, product_id FROM collection_products ORDER BY display_order ASC');
        $map = [];
        foreach ($links as $l) {
            $map[(string) $l['collection_id']][] = (string) $l['product_id'];
        }
        $out = array_map(static function (array $c) use ($map): array {
            $c['productIds'] = $map[$c['id']] ?? [];
            return $c;
        }, $collections);
        Response::json(['collections' => $out]);
    }

    public static function createCollection(): void
    {
        Auth::requireAdmin(self::PRODUCT_ROLES);
        try {
            $b = Response::jsonBody();
            $name = trim((string) ($b['name'] ?? ''));
            if ($name === '') {
                Response::error('Collection name is required', 400);
            }
            $slug = StoreHelpers::sanitizeSlug((string) ($b['slug'] ?? $name));
            $id = Mappers::uuid('col');

            Database::transaction(static function () use ($b, $id, $slug, $name): void {
                $imgUrl = (string) ($b['image_url'] ?? '');
                Database::execute(
                    'INSERT INTO collections (id, slug, name, description, image_url, seo_title, seo_description, display_order, is_published)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [
                        $id,
                        $slug,
                        $name,
                        (string) ($b['description'] ?? ''),
                        StoreHelpers::isSafeUrl($imgUrl) ? $imgUrl : '',
                        (string) ($b['seo_title'] ?? ($name . ' — Casuals by Jasmine (CBJ)')),
                        (string) ($b['seo_description'] ?? ($b['description'] ?? '')),
                        (int) ($b['display_order'] ?? 0),
                        ($b['is_published'] ?? true) !== false ? 1 : 0,
                    ]
                );
                if (isset($b['productIds']) && is_array($b['productIds'])) {
                    foreach (array_values($b['productIds']) as $idx => $pid) {
                        Database::execute(
                            'INSERT INTO collection_products (collection_id, product_id, display_order) VALUES (?, ?, ?)',
                            [$id, (string) $pid, $idx]
                        );
                    }
                }
            });

            Response::json(['id' => $id, 'slug' => $slug], 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to create collection', 400);
        }
    }

    public static function updateCollection(string $id): void
    {
        Auth::requireAdmin(self::PRODUCT_ROLES);
        try {
            $b = Response::jsonBody();
            Database::transaction(static function () use ($b, $id): void {
                $imgUrl = (string) ($b['image_url'] ?? '');
                Database::execute(
                    'UPDATE collections SET
                        name = ?, slug = ?, description = ?, image_url = ?,
                        seo_title = ?, seo_description = ?, display_order = ?, is_published = ?
                     WHERE id = ?',
                    [
                        trim((string) ($b['name'] ?? '')),
                        StoreHelpers::sanitizeSlug((string) ($b['slug'] ?? ($b['name'] ?? ''))),
                        (string) ($b['description'] ?? ''),
                        StoreHelpers::isSafeUrl($imgUrl) ? $imgUrl : '',
                        (string) ($b['seo_title'] ?? ''),
                        (string) ($b['seo_description'] ?? ''),
                        (int) ($b['display_order'] ?? 0),
                        Mappers::asBool($b['is_published'] ?? false) ? 1 : 0,
                        $id,
                    ]
                );
                if (isset($b['productIds']) && is_array($b['productIds'])) {
                    Database::execute('DELETE FROM collection_products WHERE collection_id = ?', [$id]);
                    foreach (array_values($b['productIds']) as $idx => $pid) {
                        Database::execute(
                            'INSERT INTO collection_products (collection_id, product_id, display_order) VALUES (?, ?, ?)',
                            [$id, (string) $pid, $idx]
                        );
                    }
                }
            });
            Response::json(['updated' => true]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to update collection', 400);
        }
    }

    public static function deleteCollection(string $id): void
    {
        Auth::requireAdmin(self::PRODUCT_ROLES);
        Database::execute('DELETE FROM collections WHERE id = ?', [$id]);
        Response::json(['deleted' => true]);
    }

    public static function listOrders(): void
    {
        Auth::requireAdmin(self::ORDER_ROLES);
        $status = trim((string) ($_GET['status'] ?? ''));
        $channel = trim((string) ($_GET['channel'] ?? ''));
        $q = strtolower(trim((string) ($_GET['q'] ?? '')));

        $rows = Database::query('SELECT * FROM orders ORDER BY created_at DESC');
        if ($status !== '') {
            $rows = array_values(array_filter($rows, static fn (array $r): bool => $r['order_status'] === $status));
        }
        if ($channel !== '') {
            $rows = array_values(array_filter($rows, static fn (array $r): bool => $r['order_channel'] === $channel));
        }
        if ($q !== '') {
            $rows = array_values(array_filter($rows, static function (array $r) use ($q): bool {
                return str_contains(strtolower((string) $r['order_reference']), $q)
                    || str_contains(strtolower((string) $r['customer_name']), $q)
                    || str_contains(strtolower((string) $r['customer_email']), $q);
            }));
        }

        $enriched = [];
        foreach ($rows as $o) {
            $items = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$o['id']]);
            $payments = Database::query('SELECT * FROM payments WHERE order_id = ?', [$o['id']]);
            $enriched[] = array_merge($o, [
                'subtotal_cents' => (int) $o['subtotal_cents'],
                'shipping_cents' => (int) $o['shipping_cents'],
                'tax_cents' => (int) $o['tax_cents'],
                'total_cents' => (int) $o['total_cents'],
                'items' => $items,
                'payments' => $payments,
            ]);
        }
        Response::json(['orders' => $enriched]);
    }

    public static function updateOrder(string $id): void
    {
        $admin = Auth::requireAdmin(self::ORDER_ROLES);
        try {
            $order = Database::queryOne('SELECT * FROM orders WHERE id = ?', [$id]);
            if ($order === null) {
                Response::error('Order not found', 404);
            }
            $b = Response::jsonBody();
            $nextStatus = !empty($b['order_status']) ? (string) $b['order_status'] : (string) $order['order_status'];
            $internalNotes = array_key_exists('internal_notes', $b) ? (string) $b['internal_notes'] : (string) $order['internal_notes'];

            if ($nextStatus === 'Paid' && $order['payment_status'] !== 'Successful') {
                Response::error(
                    'Orders without a verified payment cannot be marked Paid directly. Use the auditable Manual Payment Confirmation action if offline funds have been reconciled.',
                    400
                );
            }

            Database::execute(
                'UPDATE orders SET order_status = ?, internal_notes = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
                [$nextStatus, $internalNotes, $order['id']]
            );
            Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'ORDER_STATUS_UPDATED', 'order', (string) $order['order_reference'], [
                'previousStatus' => $order['order_status'],
                'nextStatus' => $nextStatus,
            ]);
            Response::json(['updated' => true]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to update order', 400);
        }
    }

    public static function manualPaymentConfirm(string $id): void
    {
        $admin = Auth::requireAdmin(['Super Admin', 'Store Manager']);
        try {
            $b = Response::jsonBody();
            $reason = trim((string) ($b['reason'] ?? ''));
            $referenceNote = trim((string) ($b['referenceNote'] ?? ''));
            if (mb_strlen($reason) < 5) {
                Response::error('An audit reason (e.g. Interac e-Transfer reference) is required for manual payment confirmation.', 400);
            }

            $order = Database::queryOne('SELECT * FROM orders WHERE id = ?', [$id]);
            if ($order === null) {
                Response::error('Order not found', 404);
            }
            if ($order['payment_status'] === 'Successful') {
                Response::error('Order payment is already marked Successful.', 400);
            }

            Database::transaction(static function () use ($order, $reason, $referenceNote, $admin): void {
                $fresh = Database::queryOne('SELECT * FROM orders WHERE id = ? FOR UPDATE', [$order['id']]);
                if ($fresh === null || $fresh['payment_status'] === 'Successful') {
                    throw new \RuntimeException('Order payment is already marked Successful.');
                }

                $items = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$order['id']]);
                foreach ($items as $item) {
                    $v = Database::queryOne('SELECT stock_quantity FROM product_variants WHERE id = ? FOR UPDATE', [$item['variant_id']]);
                    $prev = (int) ($v['stock_quantity'] ?? 0);
                    if ($prev < (int) $item['quantity']) {
                        throw new \RuntimeException("Insufficient stock for {$item['product_name']} ({$item['size']}/{$item['color']}).");
                    }
                    $next = $prev - (int) $item['quantity'];
                    Database::execute('UPDATE product_variants SET stock_quantity = ? WHERE id = ?', [$next, $item['variant_id']]);
                    Database::execute(
                        'INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, reference_id, actor_admin_id)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [
                            Mappers::uuid('sm'),
                            $item['variant_id'],
                            $item['product_id'],
                            -(int) $item['quantity'],
                            $prev,
                            $next,
                            'Manual Payment Confirmed Sale',
                            $order['order_reference'],
                            $admin['id'],
                        ]
                    );
                }

                Database::execute(
                    'INSERT INTO payments (id, order_id, provider, transaction_reference, provider_transaction_id, amount_cents, currency, status, raw_payload, verified_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())',
                    [
                        Mappers::uuid('pay'),
                        $order['id'],
                        'manual_admin_audit',
                        'MAN-' . $order['order_reference'] . '-' . (int) (microtime(true) * 1000),
                        $referenceNote !== '' ? $referenceNote : 'ADMIN_MANUAL',
                        (int) $order['total_cents'],
                        $order['currency'],
                        'Successful',
                        json_encode(['reason' => $reason, 'referenceNote' => $referenceNote, 'adminId' => $admin['id']], JSON_UNESCAPED_SLASHES),
                    ]
                );

                Database::execute(
                    "UPDATE orders SET payment_status = 'Successful', order_status = 'Paid', updated_at = UTC_TIMESTAMP() WHERE id = ?",
                    [$order['id']]
                );
            });

            Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'MANUAL_PAYMENT_CONFIRMED', 'order', (string) $order['order_reference'], [
                'reason' => $reason,
                'referenceNote' => $referenceNote,
                'amountCents' => (int) $order['total_cents'],
            ]);

            Response::json(['confirmed' => true]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Manual confirmation failed', 400);
        }
    }

    public static function exportOrdersCsv(): void
    {
        Auth::requireAdmin(self::ORDER_ROLES);
        $rows = Database::query('SELECT * FROM orders ORDER BY created_at DESC');
        $header = "Order Reference,Date,Customer Name,Customer Email,Channel,Payment Method,Payment Status,Order Status,Subtotal CAD,Shipping CAD,Tax CAD,Total CAD,Country,Province/State,City\n";
        $esc = static fn ($v): string => '"' . str_replace('"', '""', (string) ($v ?? '')) . '"';
        $lines = [];
        foreach ($rows as $o) {
            $lines[] = implode(',', array_map($esc, [
                $o['order_reference'],
                $o['created_at'],
                $o['customer_name'],
                $o['customer_email'],
                $o['order_channel'],
                $o['payment_method'],
                $o['payment_status'],
                $o['order_status'],
                number_format(((int) $o['subtotal_cents']) / 100, 2, '.', ''),
                number_format(((int) $o['shipping_cents']) / 100, 2, '.', ''),
                number_format(((int) $o['tax_cents']) / 100, 2, '.', ''),
                number_format(((int) $o['total_cents']) / 100, 2, '.', ''),
                $o['country'],
                $o['province_state'],
                $o['city'],
            ]));
        }

        http_response_code(200);
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="cbj-orders-export.csv"');
        echo $header . implode("\n", $lines);
        exit;
    }

    public static function listInvoices(): void
    {
        Auth::requireAdmin(self::ORDER_ROLES);
        try {
            $q = strtolower(trim((string) ($_GET['q'] ?? '')));
            $status = trim((string) ($_GET['status'] ?? ''));
            $source = trim((string) ($_GET['source'] ?? ''));

            $orders = Database::query('SELECT * FROM orders ORDER BY created_at DESC');
            $customRows = Database::query('SELECT * FROM custom_invoices ORDER BY created_at DESC');

            $orderInvoices = [];
            foreach ($orders as $o) {
                $items = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$o['id']]);
                $orderInvoices[] = Mappers::mapOrderRowToInvoice($o, $items);
            }
            $customInvoices = array_map([Mappers::class, 'mapCustomRowToInvoice'], $customRows);

            $allCombined = array_merge($orderInvoices, $customInvoices);
            usort($allCombined, static fn (array $a, array $b): int => strcmp((string) $b['issued_at'], (string) $a['issued_at']));

            $filtered = array_values(array_filter($allCombined, static function (array $inv) use ($source, $status, $q): bool {
                if ($source !== '' && $inv['source'] !== $source) {
                    return false;
                }
                if ($status !== '' && $inv['payment_status'] !== $status) {
                    return false;
                }
                if ($q !== '') {
                    $hay = strtolower($inv['invoice_number'] . ' ' . $inv['reference'] . ' ' . $inv['customer_name'] . ' ' . ($inv['customer_email'] ?? ''));
                    if (!str_contains($hay, $q)) {
                        return false;
                    }
                }
                return true;
            }));

            $paidList = array_filter($allCombined, static fn (array $i): bool => $i['payment_status'] === 'Successful');
            $pendingList = array_filter($allCombined, static fn (array $i): bool => $i['payment_status'] === 'Pending');
            $totalPaidCents = array_reduce($paidList, static fn (int $sum, array $i): int => $sum + (int) ($i['total_cents'] ?? 0), 0);

            Response::json([
                'invoices' => $filtered,
                'summary' => [
                    'totalInvoices' => count($allCombined),
                    'paidInvoices' => count($paidList),
                    'pendingInvoices' => count($pendingList),
                    'totalPaidCents' => $totalPaidCents,
                ],
            ]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to load invoices', 500);
        }
    }

    public static function createInvoice(): void
    {
        $admin = Auth::requireAdmin(['Super Admin', 'Store Manager', 'Order Manager']);
        try {
            $b = Response::jsonBody();
            $customerName = trim((string) ($b['customer_name'] ?? ''));
            if ($customerName === '') {
                Response::error('Customer name is required.', 400);
            }

            $rawItems = is_array($b['items'] ?? null) ? $b['items'] : [];
            if (count($rawItems) === 0) {
                Response::error('At least one invoice line item is required.', 400);
            }

            $normalizedItems = [];
            $subtotalCents = 0;
            foreach ($rawItems as $it) {
                $desc = trim((string) ($it['description'] ?? ''));
                if ($desc === '') {
                    Response::error('Each line item requires a description.', 400);
                }
                $qty = max(1, (int) round((float) ($it['quantity'] ?? 1)));
                $unit = max(0, (int) round((float) ($it['unit_price_cents'] ?? 0)));
                $lineTotal = $qty * $unit;
                $subtotalCents += $lineTotal;
                $normalizedItems[] = [
                    'description' => $desc,
                    'variant' => trim((string) ($it['variant'] ?? 'Standard')),
                    'quantity' => $qty,
                    'unit_price_cents' => $unit,
                    'line_total_cents' => $lineTotal,
                ];
            }

            $shippingCents = max(0, (int) round((float) ($b['shipping_cents'] ?? 0)));
            $taxCents = max(0, (int) round((float) ($b['tax_cents'] ?? 0)));
            $totalCents = $subtotalCents + $shippingCents + $taxCents;

            $allowedStatus = ['Pending', 'Successful', 'Refunded'];
            $paymentStatus = in_array((string) ($b['payment_status'] ?? ''), $allowedStatus, true)
                ? (string) $b['payment_status']
                : 'Pending';

            $id = Mappers::uuid('cinv');
            $invoiceNumber = 'INV-CBJ-' . gmdate('Ymd') . '-' . strtoupper(bin2hex(random_bytes(2)));

            Database::execute(
                'INSERT INTO custom_invoices
                 (id, invoice_number, customer_name, customer_email, customer_phone, country, province_state, city, address_line, postal_code, currency, items_json, subtotal_cents, shipping_cents, tax_cents, total_cents, payment_status, due_date, notes, created_by_admin_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $id,
                    $invoiceNumber,
                    $customerName,
                    strtolower(trim((string) ($b['customer_email'] ?? ''))),
                    trim((string) ($b['customer_phone'] ?? '')),
                    ($b['country'] ?? '') === 'US' ? 'US' : 'CA',
                    trim((string) ($b['province_state'] ?? '')),
                    trim((string) ($b['city'] ?? '')),
                    trim((string) ($b['address_line'] ?? '')),
                    trim((string) ($b['postal_code'] ?? '')),
                    'CAD',
                    json_encode($normalizedItems, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    $subtotalCents,
                    $shippingCents,
                    $taxCents,
                    $totalCents,
                    $paymentStatus,
                    trim((string) ($b['due_date'] ?? '')),
                    trim((string) ($b['notes'] ?? '')),
                    $admin['id'],
                ]
            );

            Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'INVOICE_GENERATED', 'custom_invoice', $invoiceNumber, [
                'customerName' => $customerName,
                'totalCents' => $totalCents,
                'paymentStatus' => $paymentStatus,
            ]);

            $created = Database::queryOne('SELECT * FROM custom_invoices WHERE id = ?', [$id]);
            Response::json(['invoice' => $created !== null ? Mappers::mapCustomRowToInvoice($created) : null], 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to generate invoice', 400);
        }
    }

    public static function updateCustomInvoice(string $id): void
    {
        $admin = Auth::requireAdmin(['Super Admin', 'Store Manager', 'Order Manager']);
        $b = Response::jsonBody();
        $paymentStatus = (string) ($b['payment_status'] ?? '');
        if (!in_array($paymentStatus, ['Pending', 'Successful', 'Refunded'], true)) {
            Response::error('Invalid payment status', 400);
        }
        Database::execute('UPDATE custom_invoices SET payment_status = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$paymentStatus, $id]);
        Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'CUSTOM_INVOICE_UPDATED', 'custom_invoice', $id, ['paymentStatus' => $paymentStatus]);
        Response::json(['updated' => true]);
    }

    public static function deleteCustomInvoice(string $id): void
    {
        $admin = Auth::requireAdmin(['Super Admin', 'Store Manager']);
        Database::execute('DELETE FROM custom_invoices WHERE id = ?', [$id]);
        Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'CUSTOM_INVOICE_DELETED', 'custom_invoice', $id);
        Response::json(['deleted' => true]);
    }

    public static function exportInvoicesCsv(): void
    {
        Auth::requireAdmin(self::ORDER_ROLES);
        $orders = Database::query('SELECT * FROM orders ORDER BY created_at DESC');
        $customRows = Database::query('SELECT * FROM custom_invoices ORDER BY created_at DESC');
        $all = array_merge(
            array_map(static fn (array $o): array => Mappers::mapOrderRowToInvoice($o, []), $orders),
            array_map([Mappers::class, 'mapCustomRowToInvoice'], $customRows)
        );
        usort($all, static fn (array $a, array $b): int => strcmp((string) $b['issued_at'], (string) $a['issued_at']));

        $header = "Invoice Number,Source,Reference,Issued At,Customer Name,Customer Email,Payment Status,Subtotal CAD,Shipping CAD,Tax CAD,Total CAD\n";
        $esc = static fn ($v): string => '"' . str_replace('"', '""', (string) ($v ?? '')) . '"';
        $lines = [];
        foreach ($all as $inv) {
            $lines[] = implode(',', array_map($esc, [
                $inv['invoice_number'],
                $inv['source'],
                $inv['reference'],
                $inv['issued_at'],
                $inv['customer_name'],
                $inv['customer_email'] ?? '',
                $inv['payment_status'],
                number_format(((int) $inv['subtotal_cents']) / 100, 2, '.', ''),
                number_format(((int) $inv['shipping_cents']) / 100, 2, '.', ''),
                number_format(((int) $inv['tax_cents']) / 100, 2, '.', ''),
                number_format(((int) $inv['total_cents']) / 100, 2, '.', ''),
            ]));
        }

        http_response_code(200);
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="cbj-invoices-archive.csv"');
        echo $header . implode("\n", $lines);
        exit;
    }

    public static function invoicePdf(string $kind, string $id): void
    {
        Auth::requireAdmin(self::ORDER_ROLES);
        try {
            $invoice = null;
            if ($kind === 'custom') {
                $row = Database::queryOne('SELECT * FROM custom_invoices WHERE id = ?', [$id]);
                if ($row !== null) {
                    $invoice = Mappers::mapCustomRowToInvoice($row);
                }
            } else {
                $order = Database::queryOne('SELECT * FROM orders WHERE id = ? OR order_reference = ?', [$id, $id]);
                if ($order !== null) {
                    $items = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$order['id']]);
                    $invoice = Mappers::mapOrderRowToInvoice($order, $items);
                }
            }

            if ($invoice === null) {
                Response::error('Invoice not found', 404);
            }

            $settings = StoreHelpers::getWebsiteSettings();
            $pdfBytes = PdfInvoice::render($invoice, $settings);
            $safeFile = preg_replace('/[^a-zA-Z0-9._-]/', '_', (string) $invoice['invoice_number']) ?: 'invoice';
            $disposition = ($_GET['inline'] ?? '') === '1' ? 'inline' : 'attachment';

            http_response_code(200);
            header('Content-Type: application/pdf');
            header("Content-Disposition: {$disposition}; filename=\"{$safeFile}.pdf\"");
            header('Content-Length: ' . strlen($pdfBytes));
            echo $pdfBytes;
            exit;
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to generate PDF invoice', 500);
        }
    }

    public static function listCustomers(): void
    {
        Auth::requireAdmin(['Super Admin', 'Store Manager', 'Order Manager']);
        $rows = Database::query(
            "SELECT c.id, c.email, c.full_name, c.phone, c.is_active, c.created_at,
                    COUNT(o.id) AS order_count,
                    COALESCE(SUM(CASE WHEN o.payment_status = 'Successful' THEN o.total_cents ELSE 0 END), 0) AS total_spent_cents
             FROM customers c
             LEFT JOIN orders o ON o.customer_id = c.id
             GROUP BY c.id
             ORDER BY c.created_at DESC"
        );
        Response::json([
            'customers' => array_map(static fn (array $c): array => array_merge($c, [
                'is_active' => Mappers::asBool($c['is_active']),
                'order_count' => (int) $c['order_count'],
                'total_spent_cents' => (int) $c['total_spent_cents'],
            ]), $rows),
        ]);
    }

    public static function customerDetail(string $id): void
    {
        Auth::requireAdmin(['Super Admin', 'Store Manager', 'Order Manager']);
        $customer = Database::queryOne('SELECT id, email, full_name, phone, is_active, created_at FROM customers WHERE id = ?', [$id]);
        if ($customer === null) {
            Response::error('Customer not found', 404);
        }
        $addresses = Database::query('SELECT * FROM customer_addresses WHERE customer_id = ? ORDER BY is_default DESC', [$customer['id']]);
        $orders = Database::query('SELECT * FROM orders WHERE customer_id = ? OR customer_email = ? ORDER BY created_at DESC', [$customer['id'], $customer['email']]);
        $enrichedOrders = [];
        foreach ($orders as $o) {
            $items = Database::query('SELECT * FROM order_items WHERE order_id = ?', [$o['id']]);
            $enrichedOrders[] = array_merge($o, [
                'subtotal_cents' => (int) $o['subtotal_cents'],
                'shipping_cents' => (int) $o['shipping_cents'],
                'tax_cents' => (int) $o['tax_cents'],
                'total_cents' => (int) $o['total_cents'],
                'items' => $items,
            ]);
        }

        Response::json([
            'customer' => array_merge($customer, ['is_active' => Mappers::asBool($customer['is_active'])]),
            'addresses' => array_map(static fn (array $a): array => array_merge($a, ['is_default' => Mappers::asBool($a['is_default'])]), $addresses),
            'orders' => $enrichedOrders,
        ]);
    }

    public static function updateCustomer(string $id): void
    {
        $admin = Auth::requireAdmin(['Super Admin', 'Store Manager']);
        $b = Response::jsonBody();
        $isActive = Mappers::asBool($b['is_active'] ?? false);
        Database::execute('UPDATE customers SET is_active = ? WHERE id = ?', [$isActive ? 1 : 0, $id]);
        Auth::recordAuditLog('admin', $admin['id'], $admin['email'], $isActive ? 'CUSTOMER_ACTIVATED' : 'CUSTOMER_DEACTIVATED', 'customer', $id);
        Response::json(['updated' => true]);
    }

    public static function inventory(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        $variants = Database::query(
            'SELECT pv.*, p.name AS product_name, p.slug AS product_slug
             FROM product_variants pv
             JOIN products p ON p.id = pv.product_id
             ORDER BY pv.stock_quantity ASC, p.name ASC'
        );
        $movements = Database::query(
            'SELECT sm.*, p.name AS product_name, pv.sku AS variant_sku, pv.size, pv.color
             FROM stock_movements sm
             JOIN products p ON p.id = sm.product_id
             JOIN product_variants pv ON pv.id = sm.variant_id
             ORDER BY sm.created_at DESC
             LIMIT 50'
        );

        Response::json([
            'variants' => array_map(static fn (array $v): array => array_merge($v, [
                'stock_quantity' => (int) $v['stock_quantity'],
                'low_stock_threshold' => (int) $v['low_stock_threshold'],
                'is_active' => Mappers::asBool($v['is_active']),
            ]), $variants),
            'movements' => $movements,
        ]);
    }

    public static function adjustInventory(): void
    {
        $admin = Auth::requireAdmin(self::PRODUCT_ROLES);
        try {
            $b = Response::jsonBody();
            $variantId = (string) ($b['variantId'] ?? '');
            $delta = (int) round((float) ($b['delta'] ?? 0));
            $reason = trim((string) ($b['reason'] ?? 'Manual Adjustment'));
            if ($variantId === '' || $delta === 0) {
                Response::error('Variant and non-zero stock delta are required.', 400);
            }

            Database::transaction(static function () use ($variantId, $delta, $reason, $admin): void {
                $v = Database::queryOne('SELECT * FROM product_variants WHERE id = ? FOR UPDATE', [$variantId]);
                if ($v === null) {
                    throw new \RuntimeException('Variant not found');
                }
                $prev = (int) $v['stock_quantity'];
                $next = $prev + $delta;
                if ($next < 0) {
                    throw new \RuntimeException('Resulting stock cannot be negative.');
                }
                Database::execute('UPDATE product_variants SET stock_quantity = ? WHERE id = ?', [$next, $variantId]);
                Database::execute(
                    'INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, actor_admin_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                    [Mappers::uuid('sm'), $variantId, $v['product_id'], $delta, $prev, $next, $reason, $admin['id']]
                );
            });

            Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'INVENTORY_ADJUSTED', 'variant', $variantId, ['delta' => $delta, 'reason' => $reason]);
            Response::json(['adjusted' => true]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Stock adjustment failed', 400);
        }
    }

    public static function listReviews(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        $rows = Database::query(
            'SELECT r.*, p.name AS product_name, p.slug AS product_slug
             FROM reviews r
             JOIN products p ON p.id = r.product_id
             ORDER BY r.created_at DESC'
        );
        Response::json(['reviews' => array_map([Mappers::class, 'mapReview'], $rows)]);
    }

    public static function updateReview(string $id): void
    {
        Auth::requireAdmin(self::CONTENT_ROLES);
        $b = Response::jsonBody();
        $status = (string) ($b['status'] ?? '');
        if (!in_array($status, ['pending', 'approved', 'rejected', 'hidden'], true)) {
            Response::error('Invalid review status', 400);
        }
        Database::execute('UPDATE reviews SET status = ? WHERE id = ?', [$status, $id]);
        Response::json(['updated' => true]);
    }

    public static function deleteReview(string $id): void
    {
        Auth::requireAdmin(self::CONTENT_ROLES);
        Database::execute('DELETE FROM reviews WHERE id = ?', [$id]);
        Response::json(['deleted' => true]);
    }

    public static function listEvents(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        $rows = Database::query('SELECT * FROM events ORDER BY event_date ASC');
        Response::json(['events' => array_map([Mappers::class, 'mapEvent'], $rows)]);
    }

    public static function createEvent(): void
    {
        Auth::requireAdmin(self::CONTENT_ROLES);
        try {
            $b = Response::jsonBody();
            $title = trim((string) ($b['title'] ?? ''));
            $eventDate = trim((string) ($b['event_date'] ?? ''));
            if ($title === '' || $eventDate === '') {
                Response::error('Event title and date are required', 400);
            }
            $id = Mappers::uuid('evt');
            $slug = StoreHelpers::sanitizeSlug($title . '-' . substr((string) time(), -4));
            $cover = (string) ($b['cover_image'] ?? '');
            $regUrl = (string) ($b['registration_url'] ?? '');

            Database::execute(
                'INSERT INTO events (id, slug, title, description, event_date, location, cover_image, registration_url, is_published)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $id,
                    $slug,
                    $title,
                    (string) ($b['description'] ?? ''),
                    $eventDate,
                    (string) ($b['location'] ?? ''),
                    StoreHelpers::isSafeUrl($cover) ? $cover : '',
                    StoreHelpers::isSafeUrl($regUrl) ? $regUrl : '',
                    Mappers::asBool($b['is_published'] ?? false) ? 1 : 0,
                ]
            );
            Response::json(['id' => $id, 'slug' => $slug], 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to create event', 400);
        }
    }

    public static function updateEvent(string $id): void
    {
        Auth::requireAdmin(self::CONTENT_ROLES);
        $b = Response::jsonBody();
        $cover = (string) ($b['cover_image'] ?? '');
        $regUrl = (string) ($b['registration_url'] ?? '');
        Database::execute(
            'UPDATE events SET title = ?, description = ?, event_date = ?, location = ?, cover_image = ?, registration_url = ?, is_published = ? WHERE id = ?',
            [
                trim((string) ($b['title'] ?? '')),
                (string) ($b['description'] ?? ''),
                (string) ($b['event_date'] ?? ''),
                (string) ($b['location'] ?? ''),
                StoreHelpers::isSafeUrl($cover) ? $cover : '',
                StoreHelpers::isSafeUrl($regUrl) ? $regUrl : '',
                Mappers::asBool($b['is_published'] ?? false) ? 1 : 0,
                $id,
            ]
        );
        Response::json(['updated' => true]);
    }

    public static function deleteEvent(string $id): void
    {
        Auth::requireAdmin(self::CONTENT_ROLES);
        Database::execute('DELETE FROM events WHERE id = ?', [$id]);
        Response::json(['deleted' => true]);
    }

    public static function listPages(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        $rows = Database::query('SELECT * FROM pages ORDER BY title ASC');
        Response::json(['pages' => array_map([Mappers::class, 'mapPage'], $rows)]);
    }

    public static function createPage(): void
    {
        Auth::requireAdmin(self::CONTENT_ROLES);
        try {
            $b = Response::jsonBody();
            $title = trim((string) ($b['title'] ?? ''));
            $slug = StoreHelpers::sanitizeSlug((string) ($b['slug'] ?? $title));
            if ($title === '') {
                Response::error('Page title is required', 400);
            }
            $id = Mappers::uuid('page');
            Database::execute(
                'INSERT INTO pages (id, slug, title, content, seo_title, seo_description, is_published) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [
                    $id,
                    $slug,
                    $title,
                    (string) ($b['content'] ?? ''),
                    (string) ($b['seo_title'] ?? ($title . ' — Casuals by Jasmine')),
                    (string) ($b['seo_description'] ?? ''),
                    ($b['is_published'] ?? true) !== false ? 1 : 0,
                ]
            );
            Response::json(['id' => $id, 'slug' => $slug], 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to create page', 400);
        }
    }

    public static function updatePage(string $id): void
    {
        Auth::requireAdmin(self::CONTENT_ROLES);
        $b = Response::jsonBody();
        Database::execute(
            'UPDATE pages SET title = ?, slug = ?, content = ?, seo_title = ?, seo_description = ?, is_published = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [
                trim((string) ($b['title'] ?? '')),
                StoreHelpers::sanitizeSlug((string) ($b['slug'] ?? ($b['title'] ?? ''))),
                (string) ($b['content'] ?? ''),
                (string) ($b['seo_title'] ?? ''),
                (string) ($b['seo_description'] ?? ''),
                Mappers::asBool($b['is_published'] ?? false) ? 1 : 0,
                $id,
            ]
        );
        Response::json(['updated' => true]);
    }

    public static function deletePage(string $id): void
    {
        Auth::requireAdmin(self::CONTENT_ROLES);
        Database::execute('DELETE FROM pages WHERE id = ?', [$id]);
        Response::json(['deleted' => true]);
    }

    public static function getHomepage(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        Response::json(['sections' => StoreHelpers::getHomepageSections()]);
    }

    public static function updateHomepage(): void
    {
        $admin = Auth::requireAdmin(self::CONTENT_ROLES);
        try {
            $b = Response::jsonBody();
            $sections = is_array($b['sections'] ?? null) ? $b['sections'] : [];
            foreach ($sections as $s) {
                if (!is_array($s) || empty($s['id'])) {
                    continue;
                }
                Database::execute(
                    'UPDATE homepage_sections SET title = ?, is_visible = ?, display_order = ?, config_json = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
                    [
                        (string) ($s['title'] ?? ''),
                        Mappers::asBool($s['is_visible'] ?? false) ? 1 : 0,
                        (int) ($s['display_order'] ?? 0),
                        json_encode($s['config'] ?? new \stdClass(), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: '{}',
                        (string) $s['id'],
                    ]
                );
            }
            Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'HOMEPAGE_UPDATED', 'homepage', 'sections');
            Response::json(['sections' => StoreHelpers::getHomepageSections()]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to update homepage', 400);
        }
    }

    public static function getNavigation(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        $rows = Database::query('SELECT * FROM navigation_items ORDER BY location ASC, display_order ASC');
        Response::json(['items' => array_map([Mappers::class, 'mapNavigationItem'], $rows)]);
    }

    public static function updateNavigation(): void
    {
        Auth::requireAdmin(self::CONTENT_ROLES);
        $b = Response::jsonBody();
        $items = is_array($b['items'] ?? null) ? $b['items'] : [];
        Database::transaction(static function () use ($items): void {
            Database::execute('DELETE FROM navigation_items');
            foreach (array_values($items) as $i => $it) {
                if (!is_array($it) || empty($it['label']) || empty($it['url']) || !StoreHelpers::isSafeUrl((string) $it['url'])) {
                    continue;
                }
                Database::execute(
                    'INSERT INTO navigation_items (id, location, label, url, parent_id, display_order, is_visible)
                     VALUES (?, ?, ?, ?, ?, ?, ?)',
                    [
                        (string) ($it['id'] ?? Mappers::uuid('nav')),
                        (string) ($it['location'] ?? 'header'),
                        trim((string) $it['label']),
                        trim((string) $it['url']),
                        $it['parent_id'] ?? null,
                        (int) ($it['display_order'] ?? ($i + 1)),
                        ($it['is_visible'] ?? true) !== false ? 1 : 0,
                    ]
                );
            }
        });
        Response::json(['updated' => true]);
    }

    public static function getSettings(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        $settings = StoreHelpers::getWebsiteSettings();
        $creds = StoreHelpers::getEffectiveSquareCredentials($settings);
        $subscribers = Database::query('SELECT * FROM newsletter_subscribers ORDER BY created_at DESC');
        Response::json([
            'settings' => StoreHelpers::sanitizeSettingsForAdmin($settings),
            'flutterwaveServerConfigured' => Env::get('FLUTTERWAVE_SECRET_KEY', '') !== '',
            'flutterwaveCadEnvVerified' => Env::bool('FLUTTERWAVE_CAD_VERIFIED', false),
            'squareServerConfigured' => $creds['accessToken'] !== '',
            'squareLocationConfigured' => $creds['locationId'] !== '',
            'squareApplicationConfigured' => $creds['applicationId'] !== '',
            'subscribers' => $subscribers,
        ]);
    }

    public static function verifySquare(): void
    {
        Auth::requireAdmin(['Super Admin', 'Store Manager']);
        $settings = StoreHelpers::getWebsiteSettings();
        $creds = StoreHelpers::getEffectiveSquareCredentials($settings);
        $accessToken = $creds['accessToken'];
        $appId = $creds['applicationId'];
        $locationId = $creds['locationId'];
        $env = $creds['environment'];

        if ($accessToken === '' || $appId === '' || $locationId === '') {
            Response::json([
                'ok' => false,
                'checked' => false,
                'cadEligible' => false,
                'environment' => $env,
                'country' => null,
                'currency' => null,
                'status' => null,
                'locationName' => null,
                'location' => null,
                'error' => 'Square credentials are not fully configured (Access Token, Application ID, and Location ID are required).',
            ]);
        }

        $apiBase = $env === 'production' ? 'https://connect.squareup.com' : 'https://connect.squareupsandbox.com';
        $url = $apiBase . '/v2/locations/' . rawurlencode($locationId);
        $headers = [
            'Authorization: Bearer ' . $accessToken,
            'Square-Version: 2025-10-16',
            'Accept: application/json',
        ];

        $raw = false;
        $httpCode = 500;
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_TIMEOUT, 15);
            curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
            $raw = curl_exec($ch);
            $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
        } else {
            $ctx = stream_context_create(['http' => ['method' => 'GET', 'header' => implode("\r\n", $headers), 'timeout' => 15, 'ignore_errors' => true]]);
            $raw = @file_get_contents($url, false, $ctx);
            if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
                $httpCode = (int) $m[1];
            }
        }

        $data = is_string($raw) ? json_decode($raw, true) : null;
        $loc = is_array($data['location'] ?? null) ? $data['location'] : null;
        if ($httpCode < 200 || $httpCode >= 300 || $loc === null) {
            Response::json([
                'ok' => false,
                'checked' => true,
                'cadEligible' => false,
                'environment' => $env,
                'country' => null,
                'currency' => null,
                'status' => null,
                'locationName' => null,
                'location' => null,
                'error' => (string) ($data['errors'][0]['detail'] ?? 'Unable to verify Square location with Square API.'),
            ]);
        }

        $currency = strtoupper((string) ($loc['currency'] ?? ''));
        $status = strtoupper((string) ($loc['status'] ?? ''));
        $country = strtoupper((string) ($loc['country'] ?? ''));
        $caps = is_array($loc['capabilities'] ?? null) ? $loc['capabilities'] : [];
        $hasProcessing = count($caps) === 0 || in_array('CREDIT_CARD_PROCESSING', $caps, true);
        $cadEligible = $status === 'ACTIVE' && $currency === 'CAD' && $hasProcessing;

        Response::json([
            'ok' => $cadEligible,
            'checked' => true,
            'cadEligible' => $cadEligible,
            'environment' => $env,
            'country' => $country !== '' ? $country : null,
            'currency' => $currency !== '' ? $currency : null,
            'status' => $status !== '' ? $status : null,
            'locationName' => $loc['name'] ?? null,
            'location' => [
                'name' => $loc['name'] ?? null,
                'currency' => $currency !== '' ? $currency : null,
                'country' => $country !== '' ? $country : null,
                'status' => $status !== '' ? $status : null,
            ],
            'error' => $cadEligible ? null : "Square location ({$locationId}) is status={$status}, currency={$currency}. Active CAD location required.",
        ]);
    }

    public static function updateSettings(): void
    {
        $admin = Auth::requireAdmin(['Super Admin', 'Store Manager', 'Content Manager']);
        try {
            $b = Response::jsonBody();
            $incoming = $b['settings'] ?? null;
            if (!is_array($incoming)) {
                Response::error('Invalid settings payload', 400);
            }
            $current = StoreHelpers::getWebsiteSettings();

            $nextAppId = array_key_exists('square_application_id', $incoming)
                ? trim((string) ($incoming['square_application_id'] ?? ''))
                : trim((string) ($current['square_application_id'] ?? ''));
            $nextLocId = array_key_exists('square_location_id', $incoming)
                ? trim((string) ($incoming['square_location_id'] ?? ''))
                : trim((string) ($current['square_location_id'] ?? ''));
            $nextEnv = array_key_exists('square_environment', $incoming)
                ? (strtolower((string) ($incoming['square_environment'] ?? 'production')) === 'sandbox' ? 'sandbox' : 'production')
                : ((string) ($current['square_environment'] ?? 'production'));

            $clearToken = Mappers::asBool($incoming['clear_square_access_token'] ?? false);
            $newTokenInput = isset($incoming['square_access_token']) && is_string($incoming['square_access_token'])
                ? trim($incoming['square_access_token'])
                : '';

            $merged = array_merge($current, $incoming, [
                'currency' => 'CAD',
                'flutterwave_cad_verified' => Env::bool('FLUTTERWAVE_CAD_VERIFIED', false) && Mappers::asBool($incoming['flutterwave_cad_verified'] ?? false),
                'square_application_id' => $nextAppId,
                'square_application_id_cleared' => array_key_exists('square_application_id', $incoming) && $nextAppId === '',
                'square_location_id' => $nextLocId,
                'square_location_id_cleared' => array_key_exists('square_location_id', $incoming) && $nextLocId === '',
                'square_environment' => $nextEnv,
            ]);

            unset(
                $merged['square_access_token_configured'],
                $merged['square_access_token_masked'],
                $merged['clear_square_access_token']
            );

            if ($clearToken) {
                $merged['square_access_token'] = '';
                $merged['square_access_token_cleared'] = true;
            } elseif ($newTokenInput !== '') {
                $merged['square_access_token'] = $newTokenInput;
                $merged['square_access_token_cleared'] = false;
            } elseif (($current['square_access_token'] ?? '') !== '') {
                $merged['square_access_token'] = $current['square_access_token'];
            }

            $saved = StoreHelpers::saveWebsiteSettings($merged);
            Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'SETTINGS_UPDATED', 'website_settings', 'store_config');
            Response::json(['settings' => $saved]);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to save settings', 400);
        }
    }

    public static function listUsers(): void
    {
        Auth::requireAdmin(['Super Admin']);
        $rows = Database::query('SELECT id, email, name, role, is_active, last_login_at, created_at FROM admin_users ORDER BY created_at ASC');
        Response::json([
            'users' => array_map(static fn (array $u): array => array_merge($u, ['is_active' => Mappers::asBool($u['is_active'])]), $rows),
        ]);
    }

    public static function createUser(): void
    {
        $admin = Auth::requireAdmin(['Super Admin']);
        try {
            $b = Response::jsonBody();
            $email = strtolower(trim((string) ($b['email'] ?? '')));
            $name = trim((string) ($b['name'] ?? ''));
            $role = (string) ($b['role'] ?? 'Store Manager');
            $password = (string) ($b['password'] ?? '');

            if ($email === '' || $name === '' || strlen($password) < 8 || !in_array($role, Auth::ALL_ADMIN_ROLES, true)) {
                Response::error('Valid email, name, role, and 8+ char password required.', 400);
            }

            $existing = Database::queryOne('SELECT id FROM admin_users WHERE email = ?', [$email]);
            if ($existing !== null) {
                Response::error('An admin user with this email already exists.', 409);
            }

            $id = Mappers::uuid('adm');
            Database::execute(
                'INSERT INTO admin_users (id, email, name, role, password_hash, is_active) VALUES (?, ?, ?, ?, ?, 1)',
                [$id, $email, $name, $role, Auth::passwordHash($password)]
            );
            Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'ADMIN_USER_CREATED', 'admin_user', $id, ['email' => $email, 'role' => $role]);

            Response::json(['id' => $id, 'email' => $email, 'name' => $name, 'role' => $role, 'is_active' => true], 201);
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Failed to create admin user', 400);
        }
    }

    public static function updateUser(string $id): void
    {
        $admin = Auth::requireAdmin(['Super Admin']);
        $b = Response::jsonBody();
        $role = (string) ($b['role'] ?? '');
        $isActive = Mappers::asBool($b['is_active'] ?? false);

        if (!in_array($role, Auth::ALL_ADMIN_ROLES, true)) {
            Response::error('Invalid role', 400);
        }
        if ($id === $admin['id'] && !$isActive) {
            Response::error('You cannot deactivate your own Super Admin account.', 400);
        }

        Database::execute('UPDATE admin_users SET role = ?, is_active = ? WHERE id = ?', [$role, $isActive ? 1 : 0, $id]);
        Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'ADMIN_USER_UPDATED', 'admin_user', $id, ['role' => $role, 'isActive' => $isActive]);
        Response::json(['updated' => true]);
    }

    public static function auditLogs(): void
    {
        Auth::requireAdmin(['Super Admin', 'Store Manager']);
        $rows = Database::query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100');
        Response::json(['logs' => $rows]);
    }

    public static function listContactMessages(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        $rows = Database::query('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 200');
        Response::json(['messages' => $rows]);
    }

    public static function updateContactMessage(string $id): void
    {
        $admin = Auth::requireAdmin(['Super Admin', 'Store Manager', 'Order Manager', 'Content Manager']);
        $b = Response::jsonBody();
        $status = trim((string) ($b['status'] ?? ''));
        $adminNotes = mb_substr(trim((string) ($b['admin_notes'] ?? '')), 0, 2000);

        if (!in_array($status, ['new', 'in_progress', 'resolved'], true)) {
            Response::error('Invalid status. Must be new, in_progress, or resolved.', 400);
        }

        $existing = Database::queryOne('SELECT id, reference_code FROM contact_messages WHERE id = ?', [$id]);
        if ($existing === null) {
            Response::error('Contact inquiry not found', 404);
        }

        Database::execute(
            'UPDATE contact_messages SET status = ?, admin_notes = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [$status, $adminNotes, $id]
        );
        Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'CONTACT_INQUIRY_UPDATED', 'contact_message', $id, [
            'reference_code' => $existing['reference_code'],
            'status' => $status,
        ]);

        $updated = Database::queryOne('SELECT * FROM contact_messages WHERE id = ?', [$id]);
        Response::json(['message' => $updated]);
    }

    public static function listEntitlements(): void
    {
        Auth::requireAdmin(Auth::ALL_ADMIN_ROLES);
        $rows = Database::query('SELECT module_key, module_name, description, is_unlocked, unlocked_by, unlocked_at FROM premium_entitlements ORDER BY module_name ASC');
        Response::json([
            'entitlements' => array_map(static fn (array $r): array => array_merge($r, [
                'is_unlocked' => Mappers::asBool($r['is_unlocked']),
            ]), $rows),
        ]);
    }

    public static function activateEntitlement(): void
    {
        $admin = Auth::requireAdmin(['Super Admin']);
        $b = Response::jsonBody();
        $devSecret = Env::get('CBJ_ENTITLEMENT_SECRET', '');
        $supplied = (string) ($b['entitlementKey'] ?? '');
        $moduleKey = (string) ($b['moduleKey'] ?? '');

        if ($devSecret === '' || $supplied === '') {
            Response::error('Premium modules are locked until activated by the developer after client payment verification.', 403);
        }

        if (!hash_equals($devSecret, $supplied)) {
            Auth::recordAuditLog('admin', $admin['id'], $admin['email'], 'ENTITLEMENT_ACTIVATION_DENIED', 'premium_entitlement', $moduleKey);
            Response::error('Invalid developer entitlement authorization key.', 403);
        }

        Database::execute(
            'UPDATE premium_entitlements SET is_unlocked = 1, unlocked_by = ?, unlocked_at = UTC_TIMESTAMP() WHERE module_key = ?',
            ['Developer Entitlement Key', $moduleKey]
        );
        Response::json(['unlocked' => true]);
    }
}
