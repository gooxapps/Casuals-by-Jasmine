<?php
declare(strict_types=1);

namespace Cbj\Routes;

use Cbj\Database;
use Cbj\Mappers;
use Cbj\Response;
use Cbj\StoreHelpers;

final class PublicRoutes
{
    public static function storefront(): void
    {
        header('Cache-Control: public, max-age=15, stale-while-revalidate=60');

        $settings = StoreHelpers::getWebsiteSettings();
        $sections = StoreHelpers::getHomepageSections();
        $collections = StoreHelpers::getCollections(true);
        $navRows = Database::query(
            'SELECT * FROM navigation_items WHERE is_visible = 1 ORDER BY display_order ASC'
        );
        $latestRaw = Database::query(
            'SELECT * FROM products WHERE is_published = 1 ORDER BY created_at DESC LIMIT 10'
        );
        $bestRaw = Database::query(
            "SELECT p.*, COALESCE(SUM(oi.quantity), 0) AS units_sold
             FROM products p
             LEFT JOIN order_items oi ON oi.product_id = p.id
             LEFT JOIN orders o ON o.id = oi.order_id AND o.payment_status = 'Successful'
             WHERE p.is_published = 1
             GROUP BY p.id
             HAVING p.is_best_seller = 1 OR COALESCE(SUM(oi.quantity), 0) > 0
             ORDER BY units_sold DESC, p.created_at DESC
             LIMIT 5"
        );
        $reviewRows = Database::query(
            "SELECT r.*, p.name AS product_name, p.slug AS product_slug
             FROM reviews r
             JOIN products p ON p.id = r.product_id
             WHERE r.status = 'approved'
             ORDER BY r.created_at DESC
             LIMIT 6"
        );
        $eventRows = Database::query(
            'SELECT * FROM events WHERE is_published = 1 ORDER BY event_date ASC LIMIT 6'
        );

        Response::json([
            'settings' => StoreHelpers::sanitizeSettingsForPublic($settings),
            'sections' => $sections,
            'collections' => $collections,
            'navigation' => array_map([Mappers::class, 'mapNavigationItem'], $navRows),
            'newArrivals' => Mappers::hydrateProducts($latestRaw),
            'bestSellers' => Mappers::hydrateProducts($bestRaw),
            'reviews' => array_map([Mappers::class, 'mapReview'], $reviewRows),
            'events' => array_map([Mappers::class, 'mapEvent'], $eventRows),
        ]);
    }

    public static function products(): void
    {
        $search = strtolower(trim((string) ($_GET['q'] ?? '')));
        $collectionSlug = trim((string) ($_GET['collection'] ?? ''));
        $minPrice = isset($_GET['minPrice']) && $_GET['minPrice'] !== '' ? (int) round(((float) $_GET['minPrice']) * 100) : null;
        $maxPrice = isset($_GET['maxPrice']) && $_GET['maxPrice'] !== '' ? (int) round(((float) $_GET['maxPrice']) * 100) : null;
        $sizeFilter = strtolower(trim((string) ($_GET['size'] ?? '')));
        $colorFilter = strtolower(trim((string) ($_GET['color'] ?? '')));
        $inStockOnly = ($_GET['inStock'] ?? '') === 'true';
        $giftOnly = ($_GET['gift'] ?? '') === 'true';
        $sort = (string) ($_GET['sort'] ?? 'newest');
        $page = max(1, (int) ($_GET['page'] ?? 1));
        $limit = min(48, max(1, (int) ($_GET['limit'] ?? 12)));

        $rawProducts = Database::query('SELECT * FROM products WHERE is_published = 1 ORDER BY created_at DESC');
        $hydrated = Mappers::hydrateProducts($rawProducts);

        $filtered = array_values(array_filter($hydrated, static function (array $p) use (
            $search,
            $collectionSlug,
            $giftOnly,
            $minPrice,
            $maxPrice,
            $sizeFilter,
            $colorFilter,
            $inStockOnly
        ): bool {
            if ($search !== '') {
                $hay = strtolower($p['name'] . ' ' . $p['description'] . ' ' . $p['sku']);
                if (!str_contains($hay, $search)) {
                    return false;
                }
            }
            if ($collectionSlug !== '') {
                $foundCol = false;
                foreach ($p['collections'] as $c) {
                    if ($c['slug'] === $collectionSlug) {
                        $foundCol = true;
                        break;
                    }
                }
                if (!$foundCol) {
                    return false;
                }
            }
            if ($giftOnly && !$p['is_gift_eligible']) {
                return false;
            }
            if ($minPrice !== null && $p['price_cents'] < $minPrice) {
                return false;
            }
            if ($maxPrice !== null && $p['price_cents'] > $maxPrice) {
                return false;
            }
            if ($sizeFilter !== '') {
                $matchedSize = false;
                foreach ($p['variants'] as $v) {
                    if ($v['is_active'] && strtolower($v['size']) === $sizeFilter) {
                        $matchedSize = true;
                        break;
                    }
                }
                if (!$matchedSize) {
                    return false;
                }
            }
            if ($colorFilter !== '') {
                $matchedColor = false;
                foreach ($p['variants'] as $v) {
                    if ($v['is_active'] && strtolower($v['color']) === $colorFilter) {
                        $matchedColor = true;
                        break;
                    }
                }
                if (!$matchedColor) {
                    return false;
                }
            }
            if ($inStockOnly && $p['total_stock'] <= 0) {
                return false;
            }
            return true;
        }));

        usort($filtered, static function (array $a, array $b) use ($sort): int {
            if ($sort === 'price_asc') {
                return $a['price_cents'] <=> $b['price_cents'];
            }
            if ($sort === 'price_desc') {
                return $b['price_cents'] <=> $a['price_cents'];
            }
            if ($sort === 'popular') {
                return (int) $b['is_best_seller'] <=> (int) $a['is_best_seller'];
            }
            return strcmp((string) $b['created_at'], (string) $a['created_at']);
        });

        $sizesMap = [];
        $colorsMap = [];
        foreach ($filtered as $p) {
            foreach ($p['variants'] as $v) {
                if ($v['is_active']) {
                    $sizesMap[$v['size']] = true;
                    $colorsMap[$v['color']] = true;
                }
            }
        }

        $total = count($filtered);
        $totalPages = max(1, (int) ceil($total / $limit));
        $offset = ($page - 1) * $limit;
        $items = array_slice($filtered, $offset, $limit);

        Response::json([
            'items' => $items,
            'total' => $total,
            'page' => $page,
            'limit' => $limit,
            'totalPages' => $totalPages,
            'facets' => [
                'sizes' => array_keys($sizesMap),
                'colors' => array_keys($colorsMap),
            ],
        ]);
    }

    public static function productDetail(string $slug): void
    {
        $raw = Database::queryOne('SELECT * FROM products WHERE slug = ? AND is_published = 1', [$slug]);
        if ($raw === null) {
            Response::error('Product not found', 404);
        }

        $hydrated = Mappers::hydrateProducts([$raw]);
        $product = $hydrated[0];

        $reviews = Database::query(
            "SELECT * FROM reviews WHERE product_id = ? AND status = 'approved' ORDER BY created_at DESC",
            [$product['id']]
        );

        $related = [];
        if (count($product['collections']) > 0) {
            $colIds = array_map(static fn (array $c): string => (string) $c['id'], $product['collections']);
            $placeholders = implode(', ', array_fill(0, count($colIds), '?'));
            $relRaw = Database::query(
                "SELECT DISTINCT p.*
                 FROM products p
                 JOIN collection_products cp ON cp.product_id = p.id
                 WHERE p.id != ? AND p.is_published = 1 AND cp.collection_id IN ({$placeholders})
                 LIMIT 4",
                array_merge([$product['id']], $colIds)
            );
            $related = Mappers::hydrateProducts($relRaw);
        }

        Response::json([
            'product' => $product,
            'reviews' => array_map([Mappers::class, 'mapReview'], $reviews),
            'related' => $related,
        ]);
    }

    public static function collections(): void
    {
        Response::json(['collections' => StoreHelpers::getCollections(true)]);
    }

    public static function collectionDetail(string $slug): void
    {
        $col = Database::queryOne('SELECT * FROM collections WHERE slug = ? AND is_published = 1', [$slug]);
        if ($col === null) {
            Response::error('Collection not found', 404);
        }
        $rawProducts = Database::query(
            'SELECT p.* FROM products p
             JOIN collection_products cp ON cp.product_id = p.id
             WHERE cp.collection_id = ? AND p.is_published = 1
             ORDER BY cp.display_order ASC, p.created_at DESC',
            [$col['id']]
        );
        Response::json([
            'collection' => Mappers::mapCollection($col),
            'products' => Mappers::hydrateProducts($rawProducts),
        ]);
    }

    public static function page(string $slug): void
    {
        $page = Database::queryOne('SELECT * FROM pages WHERE slug = ? AND is_published = 1', [$slug]);
        if ($page === null) {
            Response::error('Page not found', 404);
        }
        Response::json(['page' => Mappers::mapPage($page)]);
    }

    public static function events(): void
    {
        $rows = Database::query('SELECT * FROM events WHERE is_published = 1 ORDER BY event_date ASC');
        Response::json(['events' => array_map([Mappers::class, 'mapEvent'], $rows)]);
    }

    public static function reviews(): void
    {
        $productId = trim((string) ($_GET['productId'] ?? ''));
        $rows = $productId !== ''
            ? Database::query(
                "SELECT r.*, p.name AS product_name, p.slug AS product_slug
                 FROM reviews r
                 JOIN products p ON p.id = r.product_id
                 WHERE r.status = 'approved' AND r.product_id = ?
                 ORDER BY r.created_at DESC",
                [$productId]
            )
            : Database::query(
                "SELECT r.*, p.name AS product_name, p.slug AS product_slug
                 FROM reviews r
                 JOIN products p ON p.id = r.product_id
                 WHERE r.status = 'approved'
                 ORDER BY r.created_at DESC"
            );

        Response::json(['reviews' => array_map([Mappers::class, 'mapReview'], $rows)]);
    }

    public static function newsletter(): void
    {
        $body = Response::jsonBody();
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $consent = (bool) ($body['consent'] ?? false);

        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::error('Please provide a valid email address.', 400);
        }
        if (!$consent) {
            Response::error('Please confirm newsletter consent before subscribing.', 400);
        }

        $existing = Database::queryOne('SELECT id FROM newsletter_subscribers WHERE email = ?', [$email]);
        if ($existing !== null) {
            Response::error('This email address is already subscribed.', 409);
        }

        Database::execute(
            'INSERT INTO newsletter_subscribers (id, email, consent_given) VALUES (?, ?, 1)',
            [Mappers::uuid('sub'), $email]
        );
        Response::json(['message' => 'Subscribed to Casuals by Jasmine updates.'], 201);
    }

    public static function shippingTaxQuote(): void
    {
        try {
            $body = Response::jsonBody();
            $items = is_array($body['items'] ?? null) ? $body['items'] : [];
            $country = ($body['country'] ?? '') === 'US' ? 'US' : 'CA';
            $provinceState = (string) ($body['provinceState'] ?? '');
            $shippingZoneId = isset($body['shippingZoneId']) && $body['shippingZoneId'] !== ''
                ? (string) $body['shippingZoneId']
                : null;

            $settings = StoreHelpers::getWebsiteSettings();
            $priced = StoreHelpers::validateAndPriceCart($items);
            $quote = StoreHelpers::calculateShippingAndTax(
                $settings,
                $priced['subtotalCents'],
                $country,
                $provinceState,
                $shippingZoneId
            );

            Response::json(array_merge([
                'currency' => 'CAD',
                'lines' => $priced['lines'],
                'subtotalCents' => $priced['subtotalCents'],
            ], $quote));
        } catch (\Throwable $e) {
            Response::error($e->getMessage() ?: 'Unable to calculate quote', 400);
        }
    }

    public static function contact(): void
    {
        $body = Response::jsonBody();
        $fullName = trim((string) ($body['full_name'] ?? ''));
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $phone = substr(trim((string) ($body['phone'] ?? '')), 0, 40);
        $subject = trim((string) ($body['subject'] ?? ''));
        $orderReference = substr(trim((string) ($body['order_reference'] ?? '')), 0, 60);
        $message = trim((string) ($body['message'] ?? ''));

        if (mb_strlen($fullName) < 2 || mb_strlen($fullName) > 120) {
            Response::error('Please enter your full name (2-120 characters).', 400);
        }
        if ($email === '' || strlen($email) > 180 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::error('Please provide a valid email address.', 400);
        }
        if (mb_strlen($subject) < 2 || mb_strlen($subject) > 120) {
            Response::error('Please select or enter an inquiry subject.', 400);
        }
        if (mb_strlen($message) < 10 || mb_strlen($message) > 3000) {
            Response::error('Please enter a message between 10 and 3,000 characters.', 400);
        }

        $id = Mappers::uuid('msg');
        $referenceCode = 'CBJ-INQ-' . strtoupper(bin2hex(random_bytes(3)));

        Database::execute(
            'INSERT INTO contact_messages (id, reference_code, full_name, email, phone, subject, order_reference, message, status, admin_notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$id, $referenceCode, $fullName, $email, $phone, $subject, $orderReference, $message, 'new', '']
        );

        Response::json([
            'message' => 'Thank you for contacting Casuals by Jasmine. Our team will respond shortly.',
            'inquiry' => [
                'id' => $id,
                'reference_code' => $referenceCode,
                'full_name' => $fullName,
                'email' => $email,
                'subject' => $subject,
                'status' => 'new',
            ],
        ], 201);
    }

    public static function robotsTxt(): void
    {
        $base = StoreHelpers::baseAppUrl();
        Response::text("User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: {$base}/sitemap.xml\n", 200, 'text/plain; charset=utf-8');
    }

    public static function sitemapXml(): void
    {
        $base = StoreHelpers::baseAppUrl();
        $collections = Database::query('SELECT slug FROM collections WHERE is_published = 1');
        $products = Database::query('SELECT slug FROM products WHERE is_published = 1');
        $pages = Database::query('SELECT slug FROM pages WHERE is_published = 1');

        $urls = ['/', '/shop', '/collections', '/events', '/reviews', '/about', '/contact', '/faq'];
        foreach ($collections as $c) {
            $urls[] = '/collections/' . $c['slug'];
        }
        foreach ($products as $p) {
            $urls[] = '/products/' . $p['slug'];
        }
        foreach ($pages as $pg) {
            $urls[] = '/pages/' . $pg['slug'];
        }

        $itemsXml = '';
        foreach ($urls as $u) {
            $loc = htmlspecialchars($base . $u, ENT_XML1 | ENT_QUOTES, 'UTF-8');
            $itemsXml .= "  <url><loc>{$loc}</loc></url>\n";
        }
        $xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n{$itemsXml}</urlset>";
        Response::text($xml, 200, 'application/xml; charset=utf-8');
    }
}
