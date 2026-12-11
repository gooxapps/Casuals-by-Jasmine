import crypto from 'node:crypto';
import { Router } from 'express';
import { asBool, db } from '../db/client.ts';
import { rateLimit } from '../auth.ts';
import {
  calculateShippingAndTax,
  getCollections,
  getHomepageSections,
  getWebsiteSettings,
  hydrateProducts,
  sanitizeSettingsForPublic,
  validateAndPriceCart,
} from '../services/storeHelpers.ts';
import { getCachedStorefront, setCachedStorefront } from '../services/cache.ts';

export const publicRouter = Router();

publicRouter.get('/storefront', async (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
    const cached = getCachedStorefront();
    if (cached) {
      res.json(cached);
      return;
    }

    const [settings, sections, collections, navRows, latestRaw, bestRaw, reviewRows, eventRows] =
      await Promise.all([
        getWebsiteSettings(),
        getHomepageSections(),
        getCollections(true),
        db.query<any>(
          'SELECT * FROM navigation_items WHERE is_visible = $1 ORDER BY display_order ASC',
          [true]
        ),
        db.query<any>(
          'SELECT * FROM products WHERE is_published = $1 ORDER BY created_at DESC LIMIT 10',
          [true]
        ),
        db.query<any>(
          `SELECT p.*, COALESCE(SUM(oi.quantity), 0) as units_sold
           FROM products p
           LEFT JOIN order_items oi ON oi.product_id = p.id
           LEFT JOIN orders o ON o.id = oi.order_id AND o.payment_status = 'Successful'
           WHERE p.is_published = $1
           GROUP BY p.id
           HAVING p.is_best_seller = $2 OR COALESCE(SUM(oi.quantity), 0) > 0
           ORDER BY units_sold DESC, p.created_at DESC
           LIMIT 5`,
          [true, true]
        ),
        db.query<any>(
          `SELECT r.*, p.name as product_name, p.slug as product_slug
           FROM reviews r
           JOIN products p ON p.id = r.product_id
           WHERE r.status = 'approved'
           ORDER BY r.created_at DESC
           LIMIT 6`
        ),
        db.query<any>(
          'SELECT * FROM events WHERE is_published = $1 ORDER BY event_date ASC LIMIT 6',
          [true]
        ),
      ]);

    const [newArrivals, bestSellers] = await Promise.all([
      hydrateProducts(latestRaw),
      hydrateProducts(bestRaw),
    ]);

    const payload = {
      settings: sanitizeSettingsForPublic(settings),
      sections,
      collections,
      navigation: navRows.map((n) => ({
        ...n,
        is_visible: asBool(n.is_visible),
        display_order: Number(n.display_order),
      })),
      newArrivals,
      bestSellers,
      reviews: reviewRows.map((r) => ({
        ...r,
        rating: Number(r.rating),
        is_verified_purchase: asBool(r.is_verified_purchase),
      })),
      events: eventRows.map((e) => ({
        ...e,
        is_published: asBool(e.is_published),
      })),
    };

    setCachedStorefront(payload, 30_000);
    res.json(payload);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load storefront' });
  }
});

publicRouter.get('/products', async (req, res) => {
  try {
    const search = String(req.query.q || '').trim().toLowerCase();
    const collectionSlug = String(req.query.collection || '').trim();
    const minPriceCents = req.query.minPrice ? Math.round(Number(req.query.minPrice) * 100) : null;
    const maxPriceCents = req.query.maxPrice ? Math.round(Number(req.query.maxPrice) * 100) : null;
    const sizeFilter = String(req.query.size || '').trim().toLowerCase();
    const colorFilter = String(req.query.color || '').trim().toLowerCase();
    const inStockOnly = req.query.inStock === 'true';
    const giftOnly = req.query.gift === 'true';
    const sort = String(req.query.sort || 'newest');
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(48, Math.max(1, parseInt(String(req.query.limit || '12'), 10) || 12));

    const rawProducts = await db.query<any>(
      'SELECT * FROM products WHERE is_published = $1 ORDER BY created_at DESC',
      [true]
    );
    let hydrated = await hydrateProducts(rawProducts);

    if (search) {
      hydrated = hydrated.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          p.description.toLowerCase().includes(search) ||
          p.sku.toLowerCase().includes(search)
      );
    }

    if (collectionSlug) {
      hydrated = hydrated.filter((p) => p.collections.some((c) => c.slug === collectionSlug));
    }

    if (giftOnly) {
      hydrated = hydrated.filter((p) => p.is_gift_eligible);
    }

    if (minPriceCents !== null && !Number.isNaN(minPriceCents)) {
      hydrated = hydrated.filter((p) => p.price_cents >= minPriceCents);
    }

    if (maxPriceCents !== null && !Number.isNaN(maxPriceCents)) {
      hydrated = hydrated.filter((p) => p.price_cents <= maxPriceCents);
    }

    if (sizeFilter) {
      hydrated = hydrated.filter((p) =>
        p.variants.some((v) => v.is_active && v.size.toLowerCase() === sizeFilter)
      );
    }

    if (colorFilter) {
      hydrated = hydrated.filter((p) =>
        p.variants.some((v) => v.is_active && v.color.toLowerCase() === colorFilter)
      );
    }

    if (inStockOnly) {
      hydrated = hydrated.filter((p) => p.total_stock > 0);
    }

    if (sort === 'price_asc') {
      hydrated.sort((a, b) => a.price_cents - b.price_cents);
    } else if (sort === 'price_desc') {
      hydrated.sort((a, b) => b.price_cents - a.price_cents);
    } else if (sort === 'popular') {
      hydrated.sort((a, b) => Number(b.is_best_seller) - Number(a.is_best_seller));
    } else {
      hydrated.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    }

    // Collect available facet options across published products
    const allSizes = Array.from(
      new Set(hydrated.flatMap((p) => p.variants.filter((v) => v.is_active).map((v) => v.size)))
    );
    const allColors = Array.from(
      new Set(hydrated.flatMap((p) => p.variants.filter((v) => v.is_active).map((v) => v.color)))
    );

    const total = hydrated.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    const items = hydrated.slice(offset, offset + limit);

    res.json({
      items,
      total,
      page,
      limit,
      totalPages,
      facets: { sizes: allSizes, colors: allColors },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load products' });
  }
});

publicRouter.get('/products/:slug', async (req, res) => {
  try {
    const raw = await db.queryOne<any>(
      'SELECT * FROM products WHERE slug = $1 AND is_published = $2',
      [req.params.slug, true]
    );
    if (!raw) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const [product] = await hydrateProducts([raw]);
    const reviews = await db.query<any>(
      `SELECT * FROM reviews WHERE product_id = $1 AND status = 'approved' ORDER BY created_at DESC`,
      [product.id]
    );

    // Related products from same collection(s)
    let related: any[] = [];
    if (product.collections.length > 0) {
      const colIds = product.collections.map((c) => c.id);
      const placeholders = colIds.map((_, i) => `$${i + 2}`).join(', ');
      const relRaw = await db.query<any>(
        `SELECT DISTINCT p.*
         FROM products p
         JOIN collection_products cp ON cp.product_id = p.id
         WHERE p.id != $1 AND p.is_published = TRUE AND cp.collection_id IN (${placeholders})
         LIMIT 4`,
        [product.id, ...colIds]
      );
      related = await hydrateProducts(relRaw);
    }

    res.json({
      product,
      reviews: reviews.map((r) => ({
        ...r,
        rating: Number(r.rating),
        is_verified_purchase: asBool(r.is_verified_purchase),
      })),
      related,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load product' });
  }
});

publicRouter.get('/collections', async (_req, res) => {
  try {
    const collections = await getCollections(true);
    res.json({ collections });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load collections' });
  }
});

publicRouter.get('/collections/:slug', async (req, res) => {
  try {
    const col = await db.queryOne<any>(
      'SELECT * FROM collections WHERE slug = $1 AND is_published = $2',
      [req.params.slug, true]
    );
    if (!col) {
      res.status(404).json({ error: 'Collection not found' });
      return;
    }
    const rawProducts = await db.query<any>(
      `SELECT p.* FROM products p
       JOIN collection_products cp ON cp.product_id = p.id
       WHERE cp.collection_id = $1 AND p.is_published = $2
       ORDER BY cp.display_order ASC, p.created_at DESC`,
      [col.id, true]
    );
    const products = await hydrateProducts(rawProducts);
    res.json({
      collection: {
        ...col,
        is_published: asBool(col.is_published),
        display_order: Number(col.display_order),
      },
      products,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load collection' });
  }
});

publicRouter.get('/pages/:slug', async (req, res) => {
  try {
    const page = await db.queryOne<any>(
      'SELECT * FROM pages WHERE slug = $1 AND is_published = $2',
      [req.params.slug, true]
    );
    if (!page) {
      res.status(404).json({ error: 'Page not found' });
      return;
    }
    res.json({ page: { ...page, is_published: asBool(page.is_published) } });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load page' });
  }
});

publicRouter.get('/events', async (_req, res) => {
  try {
    const rows = await db.query<any>(
      'SELECT * FROM events WHERE is_published = $1 ORDER BY event_date ASC',
      [true]
    );
    res.json({
      events: rows.map((e) => ({ ...e, is_published: asBool(e.is_published) })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load events' });
  }
});

publicRouter.get('/reviews', async (req, res) => {
  try {
    const productId = String(req.query.productId || '').trim();
    const rows = productId
      ? await db.query<any>(
          `SELECT r.*, p.name as product_name, p.slug as product_slug
           FROM reviews r
           JOIN products p ON p.id = r.product_id
           WHERE r.status = 'approved' AND r.product_id = $1
           ORDER BY r.created_at DESC`,
          [productId]
        )
      : await db.query<any>(
          `SELECT r.*, p.name as product_name, p.slug as product_slug
           FROM reviews r
           JOIN products p ON p.id = r.product_id
           WHERE r.status = 'approved'
           ORDER BY r.created_at DESC`
        );
    res.json({
      reviews: rows.map((r) => ({
        ...r,
        rating: Number(r.rating),
        is_verified_purchase: asBool(r.is_verified_purchase),
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load reviews' });
  }
});

publicRouter.post(
  '/newsletter',
  rateLimit({ windowMs: 60_000, max: 10, keyPrefix: 'newsletter' }),
  async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const consent = Boolean(req.body?.consent);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (!consent) {
        res.status(400).json({ error: 'Please confirm newsletter consent before subscribing.' });
        return;
      }
      const existing = await db.queryOne<{ id: string }>(
        'SELECT id FROM newsletter_subscribers WHERE email = $1',
        [email]
      );
      if (existing) {
        res.status(409).json({ error: 'This email address is already subscribed.' });
        return;
      }
      await db.execute(
        'INSERT INTO newsletter_subscribers (id, email, consent_given) VALUES ($1, $2, $3)',
        [`sub_${crypto.randomUUID()}`, email, true]
      );
      res.status(201).json({ message: 'Subscribed to Casuals by Jasmine updates.' });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Subscription failed' });
    }
  }
);

publicRouter.post('/shipping-tax-quote', async (req, res) => {
  try {
    const items = req.body?.items || [];
    const country = req.body?.country === 'US' ? 'US' : 'CA';
    const provinceState = String(req.body?.provinceState || '');
    const shippingZoneId = req.body?.shippingZoneId ? String(req.body.shippingZoneId) : undefined;

    const settings = await getWebsiteSettings();
    const { lines, subtotalCents } = await validateAndPriceCart(items);
    const quote = calculateShippingAndTax({
      settings,
      subtotalCents,
      country,
      provinceState,
      shippingZoneId,
    });

    res.json({
      currency: 'CAD',
      lines,
      subtotalCents,
      ...quote,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Unable to calculate quote' });
  }
});

publicRouter.post(
  '/contact',
  rateLimit({ windowMs: 60_000, max: 8, keyPrefix: 'contact' }),
  async (req, res) => {
    try {
      const fullName = String(req.body?.full_name || '').trim();
      const email = String(req.body?.email || '').trim().toLowerCase();
      const phone = String(req.body?.phone || '').trim().slice(0, 40);
      const subject = String(req.body?.subject || '').trim();
      const orderReference = String(req.body?.order_reference || '').trim().slice(0, 60);
      const message = String(req.body?.message || '').trim();

      if (fullName.length < 2 || fullName.length > 120) {
        res.status(400).json({ error: 'Please enter your full name (2–120 characters).' });
        return;
      }
      if (!email || email.length > 180 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (subject.length < 2 || subject.length > 120) {
        res.status(400).json({ error: 'Please select or enter an inquiry subject.' });
        return;
      }
      if (message.length < 10 || message.length > 3000) {
        res.status(400).json({ error: 'Please enter a message between 10 and 3,000 characters.' });
        return;
      }

      const id = `msg_${crypto.randomUUID()}`;
      const referenceCode = `CBJ-INQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      await db.execute(
        `INSERT INTO contact_messages
           (id, reference_code, full_name, email, phone, subject, order_reference, message, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, referenceCode, fullName, email, phone, subject, orderReference, message, 'new']
      );

      res.status(201).json({
        message: 'Thank you for contacting Casuals by Jasmine. Our team will respond shortly.',
        inquiry: {
          id,
          reference_code: referenceCode,
          full_name: fullName,
          email,
          subject,
          status: 'new',
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Unable to submit inquiry at this time.' });
    }
  }
);
