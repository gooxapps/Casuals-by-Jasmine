import { asBool, db } from '../db/client.ts';
import { DEFAULT_SETTINGS } from '../db/seed.ts';
import type {
  Collection,
  HomepageSection,
  Product,
  ProductImage,
  ProductVariant,
  WebsiteSettings,
} from '../../src/types/store.ts';
import { computeTaxCents } from '../../src/utils/currency.ts';

export function sanitizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${Date.now()}`;
}

export function isSafeUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/')) return true;
  if (
    /^data:image\/(png|jpeg|jpg|pjpeg|jfif|webp|gif|avif|bmp|x-ms-bmp|x-icon|vnd\.microsoft\.icon|tiff|heic|heif);base64,[A-Za-z0-9+/=]+$/i.test(
      url
    )
  ) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function getWebsiteSettings(): Promise<WebsiteSettings> {
  const row = await db.queryOne<{ value_json: string }>(
    'SELECT value_json FROM website_settings WHERE key = $1',
    ['store_config']
  );
  if (!row) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(row.value_json);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      // Always reflect server env verification state safely
      flutterwave_cad_verified:
        process.env.FLUTTERWAVE_CAD_VERIFIED === 'true' && Boolean(parsed.flutterwave_cad_verified),
      flutterwave_public_key:
        parsed.flutterwave_public_key || process.env.FLUTTERWAVE_PUBLIC_KEY || '',
      square_application_id:
        process.env.SQUARE_APPLICATION_ID || parsed.square_application_id || '',
      square_location_id:
        process.env.SQUARE_LOCATION_ID || parsed.square_location_id || 'L9YE0DK6Q2NRS',
      square_environment:
        process.env.SQUARE_ENVIRONMENT || parsed.square_environment || 'production',
      square_enabled:
        Boolean(parsed.square_enabled) || Boolean(process.env.SQUARE_ACCESS_TOKEN),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveWebsiteSettings(settings: WebsiteSettings): Promise<WebsiteSettings> {
  await db.execute(
    `INSERT INTO website_settings (key, value_json, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = NOW()`,
    ['store_config', JSON.stringify(settings)]
  );
  return getWebsiteSettings();
}

export async function getHomepageSections(): Promise<HomepageSection[]> {
  const rows = await db.query<{
    id: string;
    section_key: string;
    title: string;
    is_visible: any;
    display_order: number;
    config_json: string;
  }>('SELECT * FROM homepage_sections ORDER BY display_order ASC');

  return rows.map((r) => ({
    id: r.id,
    section_key: r.section_key,
    title: r.title,
    is_visible: asBool(r.is_visible),
    display_order: Number(r.display_order),
    config: (() => {
      try {
        return JSON.parse(r.config_json || '{}');
      } catch {
        return {};
      }
    })(),
  }));
}

export async function getCollections(publishedOnly = true): Promise<Collection[]> {
  const sql = publishedOnly
    ? 'SELECT * FROM collections WHERE is_published = $1 ORDER BY display_order ASC, name ASC'
    : 'SELECT * FROM collections ORDER BY display_order ASC, name ASC';
  const rows = publishedOnly ? await db.query<any>(sql, [true]) : await db.query<any>(sql);

  const counts = await db.query<{ collection_id: string; cnt: number | string }>(
    `SELECT cp.collection_id, COUNT(*) as cnt
     FROM collection_products cp
     JOIN products p ON p.id = cp.product_id
     WHERE p.is_published = $1
     GROUP BY cp.collection_id`,
    [true]
  );
  const countMap = new Map(counts.map((c) => [c.collection_id, Number(c.cnt)]));

  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    image_url: r.image_url,
    seo_title: r.seo_title,
    seo_description: r.seo_description,
    display_order: Number(r.display_order),
    is_published: asBool(r.is_published),
    product_count: countMap.get(r.id) || 0,
    created_at: r.created_at,
  }));
}

export async function hydrateProducts(rawProducts: any[]): Promise<Product[]> {
  if (rawProducts.length === 0) return [];
  const productIds = rawProducts.map((p) => p.id);
  const placeholders = productIds.map((_, idx) => `$${idx + 1}`).join(', ');

  const [images, variants, colLinks, reviewStats] = await Promise.all([
    db.query<ProductImage>(
      `SELECT * FROM product_images WHERE product_id IN (${placeholders}) ORDER BY display_order ASC`,
      productIds
    ),
    db.query<any>(
      `SELECT * FROM product_variants WHERE product_id IN (${placeholders}) ORDER BY size ASC, color ASC`,
      productIds
    ),
    db.query<{ product_id: string; id: string; slug: string; name: string }>(
      `SELECT cp.product_id, c.id, c.slug, c.name
       FROM collection_products cp
       JOIN collections c ON c.id = cp.collection_id
       WHERE cp.product_id IN (${placeholders})`,
      productIds
    ),
    db.query<{ product_id: string; cnt: number | string; avg_rating: number | string }>(
      `SELECT product_id, COUNT(*) as cnt, AVG(rating) as avg_rating
       FROM reviews
       WHERE product_id IN (${placeholders}) AND status = 'approved'
       GROUP BY product_id`,
      productIds
    ),
  ]);

  const imgMap = new Map<string, ProductImage[]>();
  for (const img of images) {
    const list = imgMap.get(img.product_id) || [];
    list.push(img);
    imgMap.set(img.product_id, list);
  }

  const varMap = new Map<string, ProductVariant[]>();
  for (const v of variants) {
    const list = varMap.get(v.product_id) || [];
    list.push({
      id: v.id,
      product_id: v.product_id,
      sku: v.sku,
      size: v.size,
      color: v.color,
      color_hex: v.color_hex,
      price_override_cents:
        v.price_override_cents !== null && v.price_override_cents !== undefined
          ? Number(v.price_override_cents)
          : null,
      stock_quantity: Number(v.stock_quantity),
      low_stock_threshold: Number(v.low_stock_threshold),
      is_active: asBool(v.is_active),
    });
    varMap.set(v.product_id, list);
  }

  const colMap = new Map<string, { id: string; slug: string; name: string }[]>();
  for (const cl of colLinks) {
    const list = colMap.get(cl.product_id) || [];
    list.push({ id: cl.id, slug: cl.slug, name: cl.name });
    colMap.set(cl.product_id, list);
  }

  const revMap = new Map<string, { count: number; avg: number }>();
  for (const r of reviewStats) {
    revMap.set(r.product_id, {
      count: Number(r.cnt),
      avg: Number(Number(r.avg_rating || 0).toFixed(1)),
    });
  }

  return rawProducts.map((p) => {
    const pVariants = varMap.get(p.id) || [];
    const totalStock = pVariants
      .filter((v) => v.is_active)
      .reduce((acc, v) => acc + Math.max(0, v.stock_quantity), 0);
    const rev = revMap.get(p.id);
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      sku: p.sku,
      description: p.description,
      price_cents: Number(p.price_cents),
      compare_at_cents:
        p.compare_at_cents !== null && p.compare_at_cents !== undefined
          ? Number(p.compare_at_cents)
          : null,
      is_featured: asBool(p.is_featured),
      is_best_seller: asBool(p.is_best_seller),
      is_gift_eligible: asBool(p.is_gift_eligible),
      is_published: asBool(p.is_published),
      seo_title: p.seo_title,
      seo_description: p.seo_description,
      images: imgMap.get(p.id) || [],
      variants: pVariants,
      collections: colMap.get(p.id) || [],
      total_stock: totalStock,
      review_count: rev?.count || 0,
      average_rating: rev?.avg || 0,
      created_at: p.created_at,
      updated_at: p.updated_at,
    };
  });
}

export interface QuoteInputItem {
  productId: string;
  variantId: string;
  quantity: number;
}

export interface AuthoritativeCartLine {
  productId: string;
  variantId: string;
  productName: string;
  sku: string;
  size: string;
  color: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  imageUrl: string;
  availableStock: number;
}

export async function validateAndPriceCart(
  items: QuoteInputItem[]
): Promise<{ lines: AuthoritativeCartLine[]; subtotalCents: number }> {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Cart is empty');
  }

  const lines: AuthoritativeCartLine[] = [];
  let subtotalCents = 0;

  for (const item of items) {
    const qty = Math.floor(Number(item.quantity));
    if (!item.variantId || !Number.isFinite(qty) || qty <= 0) {
      throw new Error('Invalid cart item quantity');
    }

    const variant = await db.queryOne<any>(
      `SELECT pv.*, p.name as product_name, p.price_cents as base_price_cents, p.is_published
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.id = $1`,
      [item.variantId]
    );

    if (!variant || !asBool(variant.is_published) || !asBool(variant.is_active)) {
      throw new Error('One or more selected products are no longer available');
    }

    const availableStock = Number(variant.stock_quantity);
    if (availableStock < qty) {
      throw new Error(
        `Insufficient stock for ${variant.product_name} (${variant.size} / ${variant.color}). Available: ${availableStock}`
      );
    }

    const img = await db.queryOne<{ url: string }>(
      'SELECT url FROM product_images WHERE product_id = $1 ORDER BY display_order ASC LIMIT 1',
      [variant.product_id]
    );

    const unitPriceCents =
      variant.price_override_cents !== null && variant.price_override_cents !== undefined
        ? Number(variant.price_override_cents)
        : Number(variant.base_price_cents);

    const lineTotalCents = unitPriceCents * qty;
    subtotalCents += lineTotalCents;

    lines.push({
      productId: variant.product_id,
      variantId: variant.id,
      productName: variant.product_name,
      sku: variant.sku,
      size: variant.size,
      color: variant.color,
      quantity: qty,
      unitPriceCents,
      lineTotalCents,
      imageUrl: img?.url || '',
      availableStock,
    });
  }

  return { lines, subtotalCents };
}

export function calculateShippingAndTax(params: {
  settings: WebsiteSettings;
  subtotalCents: number;
  country: 'CA' | 'US';
  provinceState: string;
  shippingZoneId?: string;
}) {
  const activeZones = params.settings.shipping_zones.filter(
    (z) => z.is_active && z.country === params.country
  );
  const fallbackZone = {
    id: params.country === 'CA' ? 'sz_ca_standard' : 'sz_us_standard',
    country: params.country,
    country_name: params.country === 'CA' ? 'Canada' : 'United States',
    method_name: params.country === 'CA' ? 'Canada Standard Shipping' : 'United States Standard Shipping',
    description: 'Delivered via Express Courier',
    rate_cents: params.country === 'CA' ? 1500 : 2500,
    free_threshold_cents: params.country === 'CA' ? 15000 : 25000,
    estimated_delivery: params.country === 'CA' ? '3-5 Business Days' : '4-7 Business Days',
    is_active: true,
  };
  const zonesToUse = activeZones.length > 0 ? activeZones : [fallbackZone];
  const chosenZone =
    zonesToUse.find((z) => z.id === params.shippingZoneId) || zonesToUse[0] || null;

  let shippingCents = 0;
  let shippingMethodName = 'To be confirmed by store';
  if (chosenZone) {
    shippingMethodName = chosenZone.method_name;
    if (
      chosenZone.free_threshold_cents !== null &&
      chosenZone.free_threshold_cents !== undefined &&
      params.subtotalCents >= chosenZone.free_threshold_cents
    ) {
      shippingCents = 0;
    } else {
      shippingCents = chosenZone.rate_cents;
    }
  }

  const regionClean = params.provinceState.trim().toUpperCase();
  const matchedTaxRule =
    params.settings.tax_rules.find(
      (t) =>
        t.is_active &&
        t.country === params.country &&
        (t.region_code.toUpperCase() === regionClean ||
          t.region_name.toUpperCase() === regionClean)
    ) ||
    params.settings.tax_rules.find(
      (t) => t.is_active && t.country === params.country && t.region_code === '*'
    ) ||
    null;

  const taxCents = matchedTaxRule
    ? computeTaxCents(params.subtotalCents + shippingCents, matchedTaxRule.rate_basis_points)
    : 0;

  return {
    availableZones: zonesToUse,
    chosenZone,
    shippingCents,
    shippingMethodName,
    taxRule: matchedTaxRule,
    taxCents,
    totalCents: params.subtotalCents + shippingCents + taxCents,
  };
}
