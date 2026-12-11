<?php
declare(strict_types=1);

namespace Cbj;

use Cbj\Config\Env;

final class Mappers
{
    public static function asBool(mixed $v): bool
    {
        return $v === true || $v === 1 || $v === '1' || $v === 'true';
    }

    public static function uuid(string $prefix = ''): string
    {
        $data = random_bytes(16);
        $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
        $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
        $uuid = vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
        return $prefix !== '' ? $prefix . '_' . $uuid : $uuid;
    }

    /**
     * @return array<string, mixed>
     */
    public static function defaultSettings(): array
    {
        return [
            'store_name' => 'Casuals by Jasmine',
            'short_name' => 'CBJ',
            'tagline' => 'Elegance. Confidence. Comfort.',
            'logo_url' => '/assets/aistudio/image_55b8d6d3.png',
            'favicon_url' => '/assets/aistudio/image_55b8d6d3.png',
            'primary_color' => '#D4145A',
            'secondary_color' => '#111111',
            'soft_pink_color' => '#FFF1F6',
            'currency' => 'CAD',
            'store_available' => true,
            'contact_email' => '',
            'contact_phone' => '',
            'whatsapp_number' => '',
            'whatsapp_intro_message' => 'Hello Casuals by Jasmine! I would like to inquire about an outfit.',
            'business_address' => 'Canada',
            'social_instagram' => '',
            'social_facebook' => '',
            'social_tiktok' => '',
            'social_youtube' => '',
            'announcement_enabled' => true,
            'announcement_text' => 'Free Shipping Across Canada & USA | Elegant African Fashion. Timeless Style.',
            'announcement_link' => '/shop',
            'announcement_bg' => '#D4145A',
            'announcement_text_color' => '#FFFFFF',
            'shipping_zones' => [
                [
                    'id' => 'sz_ca_door_to_door',
                    'country' => 'CA',
                    'country_name' => 'Canada',
                    'method_name' => 'Door-to-Door Home Delivery',
                    'description' => 'Direct doorstep courier delivery to your home or office across Canada',
                    'rate_cents' => 1500,
                    'free_threshold_cents' => 15000,
                    'estimated_delivery' => '3-5 Business Days',
                    'is_active' => true,
                ],
                [
                    'id' => 'sz_ca_same_day',
                    'country' => 'CA',
                    'country_name' => 'Canada',
                    'method_name' => 'Same-Day / Next-Day Door-to-Door',
                    'description' => 'Priority local door-to-door hand delivery for Greater Toronto & nearby areas',
                    'rate_cents' => 2200,
                    'free_threshold_cents' => 25000,
                    'estimated_delivery' => '1-2 Business Days',
                    'is_active' => true,
                ],
                [
                    'id' => 'sz_ca_express',
                    'country' => 'CA',
                    'country_name' => 'Canada',
                    'method_name' => 'Express Courier Delivery',
                    'description' => 'Priority tracked air courier straight to your door across Canada',
                    'rate_cents' => 2800,
                    'free_threshold_cents' => 30000,
                    'estimated_delivery' => '1-2 Business Days',
                    'is_active' => true,
                ],
                [
                    'id' => 'sz_ca_standard',
                    'country' => 'CA',
                    'country_name' => 'Canada',
                    'method_name' => 'Standard Tracked Parcel',
                    'description' => 'Affordable tracked ground shipping to your address or parcel locker',
                    'rate_cents' => 1200,
                    'free_threshold_cents' => 14000,
                    'estimated_delivery' => '5-7 Business Days',
                    'is_active' => true,
                ],
                [
                    'id' => 'sz_ca_pickup',
                    'country' => 'CA',
                    'country_name' => 'Canada',
                    'method_name' => 'Local Pickup (Boutique Pickup)',
                    'description' => 'Collect your order directly from Casuals by Jasmine (pickup time confirmed after checkout)',
                    'rate_cents' => 0,
                    'free_threshold_cents' => null,
                    'estimated_delivery' => 'Ready in 24 Hours',
                    'is_active' => true,
                ],
                [
                    'id' => 'sz_us_door_to_door',
                    'country' => 'US',
                    'country_name' => 'United States',
                    'method_name' => 'Door-to-Door Home Delivery (USA)',
                    'description' => 'Cross-border tracked courier straight to your US doorstep',
                    'rate_cents' => 2500,
                    'free_threshold_cents' => 25000,
                    'estimated_delivery' => '4-7 Business Days',
                    'is_active' => true,
                ],
                [
                    'id' => 'sz_us_express',
                    'country' => 'US',
                    'country_name' => 'United States',
                    'method_name' => 'Express Courier Delivery (USA)',
                    'description' => 'Fast tracked air shipping to your door across the United States',
                    'rate_cents' => 4000,
                    'free_threshold_cents' => 40000,
                    'estimated_delivery' => '2-3 Business Days',
                    'is_active' => true,
                ],
                [
                    'id' => 'sz_us_standard',
                    'country' => 'US',
                    'country_name' => 'United States',
                    'method_name' => 'Standard Tracked Parcel (USA)',
                    'description' => 'Reliable economy tracked shipping across the United States',
                    'rate_cents' => 2000,
                    'free_threshold_cents' => 22000,
                    'estimated_delivery' => '6-10 Business Days',
                    'is_active' => true,
                ],
            ],
            'tax_rules' => [
                [
                    'id' => 'tr_ca_gst_hst',
                    'country' => 'CA',
                    'region_code' => '*',
                    'region_name' => 'All Canadian Provinces',
                    'rate_basis_points' => 500,
                    'label' => 'GST / HST',
                    'is_active' => true,
                ],
            ],
            'flutterwave_enabled' => false,
            'flutterwave_cad_verified' => Env::bool('FLUTTERWAVE_CAD_VERIFIED', false),
            'flutterwave_public_key' => Env::get('FLUTTERWAVE_PUBLIC_KEY', ''),
            'square_enabled' => true,
            'square_application_id' => Env::get('SQUARE_APPLICATION_ID', 'sq0idp-u3VOYXwaRzvERP4uTb7LZA'),
            'square_location_id' => Env::get('SQUARE_LOCATION_ID', 'L9YE0DK6Q2NRS'),
            'square_environment' => Env::get('SQUARE_ENVIRONMENT', 'production'),
            'bank_transfer_enabled' => true,
            'bank_transfer_label' => 'Bank Transfer / Interac e-Transfer',
            'bank_name' => '',
            'bank_account_name' => 'Casuals by Jasmine',
            'bank_account_number' => '',
            'bank_routing_info' => '',
            'bank_etransfer_email' => '',
            'bank_transfer_instructions' => 'Please transfer the exact CAD total and include your Order Reference (CBJ-...) in the memo/note. Your order is confirmed once transfer is verified.',
            'pay_on_delivery_enabled' => true,
            'pay_on_delivery_label' => 'Pay on Delivery',
            'pay_on_delivery_instructions' => 'Pay with cash or mobile/card terminal when your order arrives at your doorstep. Please keep your Order Reference handy.',
            'whatsapp_enabled' => true,
            'seo_default_title' => 'Casuals by Jasmine (CBJ) — Elegant African Fashion',
            'seo_default_description' => 'Canadian-based African-inspired ready-to-wear fashion boutique. Elegance. Confidence. Comfort. Shipping across Canada & USA.',
            'seo_og_image' => '/assets/aistudio/image_55b8d6d3.png',
        ];
    }

    /**
     * @param array<int, array<string, mixed>> $rawProducts
     * @return array<int, array<string, mixed>>
     */
    public static function hydrateProducts(array $rawProducts): array
    {
        if (count($rawProducts) === 0) {
            return [];
        }

        $productIds = array_map(static fn (array $p): string => (string) $p['id'], $rawProducts);
        $placeholders = implode(', ', array_fill(0, count($productIds), '?'));

        $images = Database::query(
            "SELECT * FROM product_images WHERE product_id IN ({$placeholders}) ORDER BY display_order ASC",
            $productIds
        );
        $variants = Database::query(
            "SELECT * FROM product_variants WHERE product_id IN ({$placeholders}) ORDER BY size ASC, color ASC",
            $productIds
        );
        $colLinks = Database::query(
            "SELECT cp.product_id, c.id, c.slug, c.name
             FROM collection_products cp
             JOIN collections c ON c.id = cp.collection_id
             WHERE cp.product_id IN ({$placeholders})",
            $productIds
        );
        $reviewStats = Database::query(
            "SELECT product_id, COUNT(*) AS cnt, AVG(rating) AS avg_rating
             FROM reviews
             WHERE product_id IN ({$placeholders}) AND status = 'approved'
             GROUP BY product_id",
            $productIds
        );

        $imgMap = [];
        foreach ($images as $img) {
            $pid = (string) $img['product_id'];
            $imgMap[$pid][] = [
                'id' => (string) $img['id'],
                'product_id' => $pid,
                'url' => (string) $img['url'],
                'alt_text' => (string) ($img['alt_text'] ?? ''),
                'display_order' => (int) ($img['display_order'] ?? 0),
            ];
        }

        $varMap = [];
        foreach ($variants as $v) {
            $pid = (string) $v['product_id'];
            $varMap[$pid][] = [
                'id' => (string) $v['id'],
                'product_id' => $pid,
                'sku' => (string) $v['sku'],
                'size' => (string) $v['size'],
                'color' => (string) $v['color'],
                'color_hex' => (string) ($v['color_hex'] ?? '#111111'),
                'price_override_cents' => $v['price_override_cents'] !== null ? (int) $v['price_override_cents'] : null,
                'stock_quantity' => (int) ($v['stock_quantity'] ?? 0),
                'low_stock_threshold' => (int) ($v['low_stock_threshold'] ?? 3),
                'is_active' => self::asBool($v['is_active']),
            ];
        }

        $colMap = [];
        foreach ($colLinks as $cl) {
            $pid = (string) $cl['product_id'];
            $colMap[$pid][] = [
                'id' => (string) $cl['id'],
                'slug' => (string) $cl['slug'],
                'name' => (string) $cl['name'],
            ];
        }

        $revMap = [];
        foreach ($reviewStats as $r) {
            $revMap[(string) $r['product_id']] = [
                'count' => (int) ($r['cnt'] ?? 0),
                'avg' => round((float) ($r['avg_rating'] ?? 0), 1),
            ];
        }

        $out = [];
        foreach ($rawProducts as $p) {
            $pid = (string) $p['id'];
            $pVars = $varMap[$pid] ?? [];
            $totalStock = 0;
            foreach ($pVars as $pv) {
                if ($pv['is_active']) {
                    $totalStock += max(0, (int) $pv['stock_quantity']);
                }
            }
            $rev = $revMap[$pid] ?? ['count' => 0, 'avg' => 0];
            $out[] = [
                'id' => $pid,
                'slug' => (string) $p['slug'],
                'name' => (string) $p['name'],
                'sku' => (string) $p['sku'],
                'description' => (string) ($p['description'] ?? ''),
                'price_cents' => (int) $p['price_cents'],
                'compare_at_cents' => $p['compare_at_cents'] !== null ? (int) $p['compare_at_cents'] : null,
                'is_featured' => self::asBool($p['is_featured']),
                'is_best_seller' => self::asBool($p['is_best_seller']),
                'is_gift_eligible' => self::asBool($p['is_gift_eligible']),
                'is_published' => self::asBool($p['is_published']),
                'seo_title' => (string) ($p['seo_title'] ?? ''),
                'seo_description' => (string) ($p['seo_description'] ?? ''),
                'images' => $imgMap[$pid] ?? [],
                'variants' => $pVars,
                'collections' => $colMap[$pid] ?? [],
                'total_stock' => $totalStock,
                'review_count' => $rev['count'],
                'average_rating' => $rev['avg'],
                'created_at' => (string) ($p['created_at'] ?? ''),
                'updated_at' => (string) ($p['updated_at'] ?? ''),
            ];
        }

        return $out;
    }

    /**
     * @param array<string, mixed> $row
     * @param array<int, string>|null $productIds
     * @return array<string, mixed>
     */
    public static function mapCollection(array $row, ?int $productCount = null, ?array $productIds = null): array
    {
        $res = [
            'id' => (string) $row['id'],
            'slug' => (string) $row['slug'],
            'name' => (string) $row['name'],
            'description' => (string) ($row['description'] ?? ''),
            'image_url' => (string) ($row['image_url'] ?? ''),
            'seo_title' => (string) ($row['seo_title'] ?? ''),
            'seo_description' => (string) ($row['seo_description'] ?? ''),
            'display_order' => (int) ($row['display_order'] ?? 0),
            'is_published' => self::asBool($row['is_published']),
            'created_at' => (string) ($row['created_at'] ?? ''),
        ];
        if ($productCount !== null) {
            $res['product_count'] = $productCount;
        }
        if ($productIds !== null) {
            $res['productIds'] = $productIds;
        }
        return $res;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function mapReview(array $row): array
    {
        $res = [
            'id' => (string) $row['id'],
            'product_id' => (string) $row['product_id'],
            'customer_id' => $row['customer_id'] !== null ? (string) $row['customer_id'] : null,
            'author_name' => (string) $row['author_name'],
            'rating' => (int) $row['rating'],
            'title' => (string) ($row['title'] ?? ''),
            'body' => (string) $row['body'],
            'status' => (string) $row['status'],
            'is_verified_purchase' => self::asBool($row['is_verified_purchase']),
            'order_id' => $row['order_id'] !== null ? (string) $row['order_id'] : null,
            'created_at' => (string) ($row['created_at'] ?? ''),
        ];
        if (isset($row['product_name'])) {
            $res['product_name'] = (string) $row['product_name'];
        }
        if (isset($row['product_slug'])) {
            $res['product_slug'] = (string) $row['product_slug'];
        }
        return $res;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function mapEvent(array $row): array
    {
        return [
            'id' => (string) $row['id'],
            'slug' => (string) $row['slug'],
            'title' => (string) $row['title'],
            'description' => (string) ($row['description'] ?? ''),
            'event_date' => (string) $row['event_date'],
            'location' => (string) ($row['location'] ?? ''),
            'cover_image' => (string) ($row['cover_image'] ?? ''),
            'registration_url' => (string) ($row['registration_url'] ?? ''),
            'is_published' => self::asBool($row['is_published']),
            'created_at' => (string) ($row['created_at'] ?? ''),
        ];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function mapPage(array $row): array
    {
        return [
            'id' => (string) $row['id'],
            'slug' => (string) $row['slug'],
            'title' => (string) $row['title'],
            'content' => (string) ($row['content'] ?? ''),
            'seo_title' => (string) ($row['seo_title'] ?? ''),
            'seo_description' => (string) ($row['seo_description'] ?? ''),
            'is_published' => self::asBool($row['is_published']),
            'updated_at' => (string) ($row['updated_at'] ?? ''),
        ];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function mapNavigationItem(array $row): array
    {
        return [
            'id' => (string) $row['id'],
            'location' => (string) $row['location'],
            'label' => (string) $row['label'],
            'url' => (string) $row['url'],
            'parent_id' => $row['parent_id'] !== null ? (string) $row['parent_id'] : null,
            'display_order' => (int) ($row['display_order'] ?? 0),
            'is_visible' => self::asBool($row['is_visible']),
        ];
    }

    /**
     * @param array<string, mixed> $order
     * @param array<int, array<string, mixed>> $items
     * @return array<string, mixed>
     */
    public static function mapOrderRowToInvoice(array $order, array $items = []): array
    {
        return [
            'id' => (string) $order['id'],
            'invoice_number' => 'INV-' . (string) $order['order_reference'],
            'reference' => (string) $order['order_reference'],
            'issued_at' => (string) ($order['created_at'] ?? ''),
            'source' => 'order',
            'channel' => (string) $order['order_channel'],
            'payment_method' => (string) $order['payment_method'],
            'payment_status' => (string) $order['payment_status'],
            'order_status' => (string) $order['order_status'],
            'currency' => (string) ($order['currency'] ?: 'CAD'),
            'customer_name' => (string) $order['customer_name'],
            'customer_email' => (string) ($order['customer_email'] ?? ''),
            'customer_phone' => (string) ($order['customer_phone'] ?? ''),
            'address_line' => (string) ($order['address_line'] ?? ''),
            'city' => (string) ($order['city'] ?? ''),
            'province_state' => (string) ($order['province_state'] ?? ''),
            'country' => (string) ($order['country'] ?? ''),
            'postal_code' => (string) ($order['postal_code'] ?? ''),
            'shipping_method_name' => (string) ($order['shipping_method_name'] ?? ''),
            'notes' => (string) ($order['notes'] ?? ''),
            'subtotal_cents' => (int) ($order['subtotal_cents'] ?? 0),
            'shipping_cents' => (int) ($order['shipping_cents'] ?? 0),
            'tax_cents' => (int) ($order['tax_cents'] ?? 0),
            'total_cents' => (int) ($order['total_cents'] ?? 0),
            'items' => array_map(static function (array $it): array {
                $variantParts = array_filter([
                    (string) ($it['size'] ?? ''),
                    (string) ($it['color'] ?? ''),
                ]);
                return [
                    'description' => (string) $it['product_name'],
                    'variant' => count($variantParts) > 0 ? implode(' / ', $variantParts) : 'Standard',
                    'sku' => (string) ($it['sku'] ?? ''),
                    'quantity' => (int) ($it['quantity'] ?? 1),
                    'unit_price_cents' => (int) ($it['unit_price_cents'] ?? 0),
                    'line_total_cents' => (int) ($it['line_total_cents'] ?? 0),
                ];
            }, $items),
            'includePii' => true,
        ];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function mapCustomRowToInvoice(array $row): array
    {
        $parsedItems = json_decode((string) ($row['items_json'] ?? '[]'), true);
        if (!is_array($parsedItems)) {
            $parsedItems = [];
        }

        return [
            'id' => (string) $row['id'],
            'invoice_number' => (string) $row['invoice_number'],
            'reference' => (string) $row['invoice_number'],
            'issued_at' => (string) ($row['created_at'] ?? ''),
            'due_date' => (string) ($row['due_date'] ?? ''),
            'source' => 'custom',
            'channel' => 'studio',
            'payment_method' => 'invoice',
            'payment_status' => (string) $row['payment_status'],
            'order_status' => $row['payment_status'] === 'Successful' ? 'Paid' : (string) $row['payment_status'],
            'currency' => (string) ($row['currency'] ?: 'CAD'),
            'customer_name' => (string) $row['customer_name'],
            'customer_email' => (string) ($row['customer_email'] ?? ''),
            'customer_phone' => (string) ($row['customer_phone'] ?? ''),
            'address_line' => (string) ($row['address_line'] ?? ''),
            'city' => (string) ($row['city'] ?? ''),
            'province_state' => (string) ($row['province_state'] ?? ''),
            'country' => (string) ($row['country'] ?? ''),
            'postal_code' => (string) ($row['postal_code'] ?? ''),
            'notes' => (string) ($row['notes'] ?? ''),
            'subtotal_cents' => (int) ($row['subtotal_cents'] ?? 0),
            'shipping_cents' => (int) ($row['shipping_cents'] ?? 0),
            'tax_cents' => (int) ($row['tax_cents'] ?? 0),
            'total_cents' => (int) ($row['total_cents'] ?? 0),
            'items' => array_map(static fn (array $it): array => [
                'description' => (string) ($it['description'] ?? 'Custom Garment'),
                'variant' => (string) ($it['variant'] ?? 'Standard'),
                'sku' => isset($it['sku']) ? (string) $it['sku'] : '',
                'quantity' => max(1, (int) ($it['quantity'] ?? 1)),
                'unit_price_cents' => (int) ($it['unit_price_cents'] ?? 0),
                'line_total_cents' => (int) ($it['line_total_cents'] ?? 0),
            ], $parsedItems),
            'includePii' => true,
        ];
    }
}
