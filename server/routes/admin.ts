import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { Router } from 'express';
import { asBool, db, withTransaction } from '../db/client.ts';
import { hashPassword, verifyPassword } from '../db/seed.ts';
import {
  clearAdminSessionCookie,
  createAdminSessionRecord,
  extractAdminTokenFromRequest,
  rateLimit,
  recordAuditLog,
  requireAdmin,
  resolveAdminFromRequest,
  revokeAdminSessionToken,
  setAdminSessionCookie,
  type RequestWithAuth,
} from '../auth.ts';
import {
  getCollections,
  getEffectiveSquareCredentials,
  getHomepageSections,
  getWebsiteSettings,
  hydrateProducts,
  isSafeUrl,
  sanitizeSettingsForAdmin,
  sanitizeSlug,
  saveWebsiteSettings,
} from '../services/storeHelpers.ts';
import type { AdminRole } from '../../src/types/store.ts';
import { renderInvoicePdfBuffer, type InvoicePdfData } from '../services/invoicePdf.ts';
import { getSquareServerStatus, verifySquareLocationCad } from '../services/square.ts';
import { invalidateStorefrontCache } from '../services/cache.ts';

export const adminRouter = Router();

adminRouter.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const origJson = res.json.bind(res);
    res.json = ((body: any) => {
      if (res.statusCode < 400) {
        invalidateStorefrontCache();
      }
      return origJson(body);
    }) as any;
    res.on('finish', () => {
      if (res.statusCode < 400) {
        invalidateStorefrontCache();
      }
    });
  }
  next();
});

const UPLOAD_DIR = path.resolve(process.cwd(), 'public', 'uploads');

const ALLOWED_EXT = new Set([
  '.jpg',
  '.jpeg',
  '.jfif',
  '.png',
  '.webp',
  '.gif',
  '.avif',
  '.bmp',
  '.ico',
  '.tiff',
  '.tif',
  '.heic',
  '.heif',
  '.svg',
]);

const EXT_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/pjpeg': '.jpg',
  'image/jfif': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'image/x-ms-bmp': '.bmp',
  'image/x-icon': '.ico',
  'image/vnd.microsoft.icon': '.ico',
  'image/tiff': '.tiff',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/svg+xml': '.svg',
};

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.tiff': 'image/tiff',
  '.tif': 'image/tiff',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.svg': 'image/svg+xml',
};

function detectImageFormatFromBuffer(buf: Buffer): { ext: string; mime: string } | null {
  if (!buf || buf.length < 4) return null;
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }
  // PNG
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png' };
  }
  // GIF
  const head6 = buf.subarray(0, 6).toString('ascii');
  if (head6 === 'GIF87a' || head6 === 'GIF89a') {
    return { ext: '.gif', mime: 'image/gif' };
  }
  // WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }
  // BMP
  if (buf[0] === 0x42 && buf[1] === 0x4d) {
    return { ext: '.bmp', mime: 'image/bmp' };
  }
  // ICO / CUR
  if (buf[0] === 0x00 && buf[1] === 0x00 && (buf[2] === 0x01 || buf[2] === 0x02) && buf[3] === 0x00) {
    return { ext: '.ico', mime: 'image/x-icon' };
  }
  // TIFF
  if (
    (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
    (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
  ) {
    return { ext: '.tiff', mime: 'image/tiff' };
  }
  // ISO BMFF (AVIF / HEIC / HEIF)
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brandWindow = buf.subarray(8, Math.min(buf.length, 32)).toString('ascii').toLowerCase();
    if (brandWindow.includes('avif') || brandWindow.includes('avis')) {
      return { ext: '.avif', mime: 'image/avif' };
    }
    if (
      brandWindow.includes('heic') ||
      brandWindow.includes('heix') ||
      brandWindow.includes('hevc') ||
      brandWindow.includes('hevx')
    ) {
      return { ext: '.heic', mime: 'image/heic' };
    }
    if (brandWindow.includes('mif1') || brandWindow.includes('msf1') || brandWindow.includes('heif')) {
      return { ext: '.heif', mime: 'image/heif' };
    }
  }
  // SVG
  const textHead = buf.subarray(0, Math.min(buf.length, 512)).toString('utf-8').replace(/^\uFEFF/, '').trimStart().toLowerCase();
  if (textHead.startsWith('<svg') || (textHead.startsWith('<?xml') && textHead.includes('<svg'))) {
    return { ext: '.svg', mime: 'image/svg+xml' };
  }
  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (
      mime.startsWith('image/') ||
      ALLOWED_EXT.has(ext) ||
      mime === '' ||
      mime === 'application/octet-stream'
    ) {
      cb(null, true);
      return;
    }
    cb(
      new Error(
        'Please choose a valid image file (JPG, PNG, WebP, GIF, AVIF, SVG, HEIC, HEIF, TIFF, BMP, or ICO).'
      )
    );
  },
});

const handleUploadSingle = (req: any, res: any, next: any) => {
  upload.single('file')(req, res, (err: any) => {
    if (err) {
      const message =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Image exceeds the 25MB limit. Please choose a smaller image.'
          : err.message || 'Image upload failed.';
      res.status(400).json({ error: message });
      return;
    }
    next();
  });
};

const ALL_ROLES: AdminRole[] = [
  'Super Admin',
  'Store Manager',
  'Product Manager',
  'Order Manager',
  'Content Manager',
];

// ---------- Admin First-Run Bootstrap & Auth ----------

adminRouter.get('/bootstrap-status', async (_req, res) => {
  const countRow = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM admin_users'
  );
  const needsSetup = Number(countRow?.cnt || 0) === 0 && !process.env.ADMIN_BOOTSTRAP_PASSWORD;
  res.json({ needsSetup });
});

adminRouter.post(
  '/bootstrap',
  rateLimit({ windowMs: 60_000, max: 5, keyPrefix: 'adm-boot' }),
  async (req, res) => {
    try {
      if (process.env.ADMIN_BOOTSTRAP_PASSWORD) {
        res.status(403).json({ error: 'Bootstrap disabled because ADMIN_BOOTSTRAP_PASSWORD is set.' });
        return;
      }
      const email = String(req.body?.email || '').trim().toLowerCase();
      const name = String(req.body?.name || '').trim();
      const password = String(req.body?.password || '');

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Valid email address is required.' });
        return;
      }
      if (!name) {
        res.status(400).json({ error: 'Full name is required.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const id = `adm_${crypto.randomUUID()}`;
      await withTransaction(async (tx) => {
        const existing = await tx.queryOne<{ cnt: number | string }>(
          'SELECT COUNT(*) as cnt FROM admin_users'
        );
        if (Number(existing?.cnt || 0) > 0) {
          throw new Error('Admin account has already been claimed.');
        }
        await tx.execute(
          `INSERT INTO admin_users (id, email, name, role, password_hash, is_active, last_login_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
          [id, email, name, 'Super Admin', hashPassword(password), true]
        );
      });

      await recordAuditLog({
        actorType: 'admin',
        actorId: id,
        actorEmail: email,
        action: 'SUPER_ADMIN_CLAIMED',
        resourceType: 'admin_user',
        resourceId: id,
        ipAddress: req.ip || '',
      });

      const token = await createAdminSessionRecord(id);
      setAdminSessionCookie(res, token, req);
      res.status(201).json({
        token,
        admin: { id, email, name, role: 'Super Admin', is_active: true },
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Bootstrap failed' });
    }
  }
);

adminRouter.post(
  '/login',
  rateLimit({ windowMs: 60_000, max: 12, keyPrefix: 'adm-login' }),
  async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      const user = await db.queryOne<any>('SELECT * FROM admin_users WHERE email = $1', [email]);
      if (!user || !verifyPassword(password, user.password_hash)) {
        res.status(401).json({ error: 'Invalid admin credentials' });
        return;
      }
      if (!asBool(user.is_active)) {
        res.status(403).json({ error: 'Admin account is disabled' });
        return;
      }

      await db.execute('UPDATE admin_users SET last_login_at = NOW() WHERE id = $1', [user.id]);
      const token = await createAdminSessionRecord(user.id);
      setAdminSessionCookie(res, token, req);

      await recordAuditLog({
        actorType: 'admin',
        actorId: user.id,
        actorEmail: user.email,
        action: 'ADMIN_LOGIN',
        resourceType: 'admin_user',
        resourceId: user.id,
        ipAddress: req.ip || '',
      });

      res.json({
        token,
        admin: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          is_active: true,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Admin login failed' });
    }
  }
);

adminRouter.get('/session', async (req, res) => {
  try {
    const resolved = await resolveAdminFromRequest(req);
    if (!resolved) {
      res.json({ authenticated: false, admin: null, token: null });
      return;
    }
    // Keep persistent cookie fresh whenever the admin returns
    setAdminSessionCookie(res, resolved.token, req);
    res.json({
      authenticated: true,
      admin: { ...resolved.admin, is_active: true },
      token: resolved.token,
    });
  } catch {
    res.json({ authenticated: false, admin: null, token: null });
  }
});

adminRouter.post('/logout', async (req, res) => {
  try {
    const resolved = await resolveAdminFromRequest(req);
    const extracted = extractAdminTokenFromRequest(req);
    if (extracted?.token) {
      await revokeAdminSessionToken(extracted.token);
    }
    if (resolved) {
      await recordAuditLog({
        actorType: 'admin',
        actorId: resolved.admin.id,
        actorEmail: resolved.admin.email,
        action: 'ADMIN_LOGOUT',
        resourceType: 'admin_user',
        resourceId: resolved.admin.id,
        ipAddress: req.ip || '',
      }).catch(() => {});
    }
  } finally {
    clearAdminSessionCookie(res, req);
    res.json({ ok: true });
  }
});

adminRouter.get('/me', requireAdmin(ALL_ROLES), (req: RequestWithAuth, res) => {
  res.json({ admin: req.adminUser });
});

// ---------- A. Dashboard Overview ----------

adminRouter.get('/overview', requireAdmin(ALL_ROLES), async (_req, res) => {
  try {
    const [
      ordersCount,
      paidRevenue,
      pendingOrders,
      completedOrders,
      customersCount,
      productsCount,
      lowStockRows,
      recentOrders,
      paidOrdersTimeline,
    ] = await Promise.all([
      db.queryOne<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM orders'),
      db.queryOne<{ total: number | string }>(
        `SELECT COALESCE(SUM(total_cents), 0) as total FROM orders WHERE payment_status = 'Successful'`
      ),
      db.queryOne<{ cnt: number | string }>(
        `SELECT COUNT(*) as cnt FROM orders WHERE order_status IN ('Awaiting Payment', 'Payment Pending', 'Processing')`
      ),
      db.queryOne<{ cnt: number | string }>(
        `SELECT COUNT(*) as cnt FROM orders WHERE order_status IN ('Delivered', 'Shipped', 'Paid')`
      ),
      db.queryOne<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM customers'),
      db.queryOne<{ cnt: number | string }>(
        'SELECT COUNT(*) as cnt FROM products WHERE is_published = $1',
        [true]
      ),
      db.query<any>(
        `SELECT pv.id, pv.sku, pv.size, pv.color, pv.stock_quantity, pv.low_stock_threshold, p.name as product_name
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         WHERE pv.is_active = $1 AND pv.stock_quantity <= pv.low_stock_threshold
         ORDER BY pv.stock_quantity ASC
         LIMIT 10`,
        [true]
      ),
      db.query<any>('SELECT * FROM orders ORDER BY created_at DESC LIMIT 8'),
      db.query<{ day: string; revenue_cents: number | string; order_count: number | string }>(
        `SELECT SUBSTR(CAST(created_at AS TEXT), 1, 10) as day,
                COALESCE(SUM(total_cents), 0) as revenue_cents,
                COUNT(*) as order_count
         FROM orders
         WHERE payment_status = 'Successful'
         GROUP BY SUBSTR(CAST(created_at AS TEXT), 1, 10)
         ORDER BY day ASC
         LIMIT 14`
      ),
    ]);

    res.json({
      metrics: {
        totalOrders: Number(ordersCount?.cnt || 0),
        verifiedRevenueCents: Number(paidRevenue?.total || 0),
        pendingOrders: Number(pendingOrders?.cnt || 0),
        completedOrders: Number(completedOrders?.cnt || 0),
        totalCustomers: Number(customersCount?.cnt || 0),
        publishedProducts: Number(productsCount?.cnt || 0),
        lowStockCount: lowStockRows.length,
      },
      lowStockVariants: lowStockRows.map((v) => ({
        ...v,
        stock_quantity: Number(v.stock_quantity),
        low_stock_threshold: Number(v.low_stock_threshold),
      })),
      recentOrders: recentOrders.map((o) => ({
        ...o,
        total_cents: Number(o.total_cents),
      })),
      revenueSeries: paidOrdersTimeline.map((r) => ({
        day: r.day,
        revenueCents: Number(r.revenue_cents),
        orderCount: Number(r.order_count),
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load dashboard overview' });
  }
});

// ---------- B. Products & Variants ----------

const PRODUCT_ROLES: AdminRole[] = ['Super Admin', 'Store Manager', 'Product Manager'];

adminRouter.get('/products', requireAdmin(ALL_ROLES), async (_req, res) => {
  const raw = await db.query<any>('SELECT * FROM products ORDER BY created_at DESC');
  const products = await hydrateProducts(raw);
  res.json({ products });
});

adminRouter.post('/products', requireAdmin(PRODUCT_ROLES), async (req: RequestWithAuth, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const sku = String(b.sku || '').trim();
    const priceCents = Math.round(Number(b.price_cents));
    if (!name || !sku || !Number.isFinite(priceCents) || priceCents < 0) {
      res.status(400).json({ error: 'Product name, SKU, and valid CAD price are required.' });
      return;
    }

    const existingSku = await db.queryOne<{ id: string }>(
      'SELECT id FROM products WHERE sku = $1',
      [sku]
    );
    if (existingSku) {
      res.status(409).json({
        error: `A product with SKU "${sku}" already exists. Please use a unique SKU or edit the existing product.`,
      });
      return;
    }

    const baseSlug = sanitizeSlug(b.slug || name);
    const existingSlug = await db.queryOne<{ id: string }>(
      'SELECT id FROM products WHERE slug = $1',
      [baseSlug]
    );
    const slug = existingSlug ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;
    const id = `prd_${crypto.randomUUID()}`;

    await withTransaction(async (tx) => {
      await tx.execute(
        `INSERT INTO products (
          id, slug, name, sku, description, price_cents, compare_at_cents,
          is_featured, is_best_seller, is_gift_eligible, is_published, seo_title, seo_description
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          id,
          slug,
          name,
          sku,
          String(b.description || ''),
          priceCents,
          b.compare_at_cents ? Math.round(Number(b.compare_at_cents)) : null,
          Boolean(b.is_featured),
          Boolean(b.is_best_seller),
          Boolean(b.is_gift_eligible),
          b.is_published !== false,
          String(b.seo_title || `${name} — Casuals by Jasmine (CBJ)`),
          String(b.seo_description || b.description || '').slice(0, 160),
        ]
      );

      const images: { url: string; alt_text?: string }[] = Array.isArray(b.images) ? b.images : [];
      for (let i = 0; i < images.length; i++) {
        const img = images[i];
        if (!img?.url || !isSafeUrl(img.url)) continue;
        await tx.execute(
          `INSERT INTO product_images (id, product_id, url, alt_text, display_order)
           VALUES ($1, $2, $3, $4, $5)`,
          [`img_${crypto.randomUUID()}`, id, img.url, String(img.alt_text || name), i]
        );
      }

      const collectionIds: string[] = Array.isArray(b.collectionIds) ? b.collectionIds : [];
      for (let i = 0; i < collectionIds.length; i++) {
        await tx.execute(
          `INSERT INTO collection_products (collection_id, product_id, display_order)
           VALUES ($1, $2, $3)`,
          [collectionIds[i], id, i]
        );
      }

      const variants: any[] =
        Array.isArray(b.variants) && b.variants.length > 0
          ? b.variants
          : [
              {
                sku: `${sku}-OS`,
                size: 'One Size',
                color: 'Signature',
                color_hex: '#D4145A',
                stock_quantity: 0,
                low_stock_threshold: 3,
              },
            ];

      for (const v of variants) {
        const varId = `var_${crypto.randomUUID()}`;
        const qty = Math.max(0, Math.floor(Number(v.stock_quantity || 0)));
        await tx.execute(
          `INSERT INTO product_variants (
            id, product_id, sku, size, color, color_hex, price_override_cents, stock_quantity, low_stock_threshold, is_active
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            varId,
            id,
            String(v.sku || `${sku}-${v.size || 'S'}-${crypto.randomBytes(2).toString('hex')}`),
            String(v.size || 'Standard'),
            String(v.color || 'Default'),
            String(v.color_hex || '#111111'),
            v.price_override_cents ? Math.round(Number(v.price_override_cents)) : null,
            qty,
            Math.max(0, Math.floor(Number(v.low_stock_threshold ?? 3))),
            v.is_active !== false,
          ]
        );
        if (qty > 0) {
          await tx.execute(
            `INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, actor_admin_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [
              `sm_${crypto.randomUUID()}`,
              varId,
              id,
              qty,
              0,
              qty,
              'Initial Stock',
              req.adminUser!.id,
            ]
          );
        }
      }
    });

    await recordAuditLog({
      actorType: 'admin',
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'PRODUCT_CREATED',
      resourceType: 'product',
      resourceId: id,
      details: { name, sku },
    });

    const createdRaw = await db.queryOne<any>('SELECT * FROM products WHERE id = $1', [id]);
    const [product] = await hydrateProducts([createdRaw]);
    res.status(201).json({ product });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to create product' });
  }
});

adminRouter.put('/products/:id', requireAdmin(PRODUCT_ROLES), async (req: RequestWithAuth, res) => {
  try {
    const productId = req.params.id;
    const existing = await db.queryOne<any>('SELECT * FROM products WHERE id = $1', [productId]);
    if (!existing) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const b = req.body || {};
    const name = String(b.name || existing.name).trim();
    const sku = String(b.sku || existing.sku).trim();
    const priceCents =
      b.price_cents !== undefined ? Math.round(Number(b.price_cents)) : Number(existing.price_cents);

    await withTransaction(async (tx) => {
      await tx.execute(
        `UPDATE products SET
          name = $1, sku = $2, description = $3, price_cents = $4, compare_at_cents = $5,
          is_featured = $6, is_best_seller = $7, is_gift_eligible = $8, is_published = $9,
          seo_title = $10, seo_description = $11, updated_at = NOW()
         WHERE id = $12`,
        [
          name,
          sku,
          String(b.description ?? existing.description),
          priceCents,
          b.compare_at_cents ? Math.round(Number(b.compare_at_cents)) : null,
          Boolean(b.is_featured),
          Boolean(b.is_best_seller),
          Boolean(b.is_gift_eligible),
          Boolean(b.is_published),
          String(b.seo_title ?? existing.seo_title),
          String(b.seo_description ?? existing.seo_description),
          productId,
        ]
      );

      if (Array.isArray(b.images)) {
        await tx.execute('DELETE FROM product_images WHERE product_id = $1', [productId]);
        for (let i = 0; i < b.images.length; i++) {
          const img = b.images[i];
          if (!img?.url || !isSafeUrl(img.url)) continue;
          await tx.execute(
            `INSERT INTO product_images (id, product_id, url, alt_text, display_order)
             VALUES ($1, $2, $3, $4, $5)`,
            [`img_${crypto.randomUUID()}`, productId, img.url, String(img.alt_text || name), i]
          );
        }
      }

      if (Array.isArray(b.collectionIds)) {
        await tx.execute('DELETE FROM collection_products WHERE product_id = $1', [productId]);
        for (let i = 0; i < b.collectionIds.length; i++) {
          await tx.execute(
            `INSERT INTO collection_products (collection_id, product_id, display_order)
             VALUES ($1, $2, $3)`,
            [b.collectionIds[i], productId, i]
          );
        }
      }

      if (Array.isArray(b.variants)) {
        for (const v of b.variants) {
          if (v.id) {
            await tx.execute(
              `UPDATE product_variants SET
                sku = $1, size = $2, color = $3, color_hex = $4,
                price_override_cents = $5, low_stock_threshold = $6, is_active = $7
               WHERE id = $8 AND product_id = $9`,
              [
                String(v.sku),
                String(v.size),
                String(v.color),
                String(v.color_hex || '#111111'),
                v.price_override_cents ? Math.round(Number(v.price_override_cents)) : null,
                Math.max(0, Math.floor(Number(v.low_stock_threshold ?? 3))),
                v.is_active !== false,
                v.id,
                productId,
              ]
            );
          } else {
            const newVarId = `var_${crypto.randomUUID()}`;
            const qty = Math.max(0, Math.floor(Number(v.stock_quantity || 0)));
            await tx.execute(
              `INSERT INTO product_variants (
                id, product_id, sku, size, color, color_hex, price_override_cents, stock_quantity, low_stock_threshold, is_active
              ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
              [
                newVarId,
                productId,
                String(v.sku || `${sku}-${v.size}-${crypto.randomBytes(2).toString('hex')}`),
                String(v.size || 'Standard'),
                String(v.color || 'Default'),
                String(v.color_hex || '#111111'),
                v.price_override_cents ? Math.round(Number(v.price_override_cents)) : null,
                qty,
                Math.max(0, Math.floor(Number(v.low_stock_threshold ?? 3))),
                v.is_active !== false,
              ]
            );
          }
        }
      }
    });

    await recordAuditLog({
      actorType: 'admin',
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'PRODUCT_UPDATED',
      resourceType: 'product',
      resourceId: productId,
    });

    const updatedRaw = await db.queryOne<any>('SELECT * FROM products WHERE id = $1', [productId]);
    const [product] = await hydrateProducts([updatedRaw]);
    res.json({ product });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update product' });
  }
});

adminRouter.delete('/products/:id', requireAdmin(PRODUCT_ROLES), async (req: RequestWithAuth, res) => {
  try {
    const productId = req.params.id;
    const orderRef = await db.queryOne<{ id: string }>(
      'SELECT id FROM order_items WHERE product_id = $1 LIMIT 1',
      [productId]
    );
    if (orderRef) {
      // Archive instead of breaking order history FK
      await db.execute('UPDATE products SET is_published = $1, updated_at = NOW() WHERE id = $2', [
        false,
        productId,
      ]);
      res.json({ archived: true, message: 'Product has existing orders and was unpublished.' });
      return;
    }
    await db.execute('DELETE FROM products WHERE id = $1', [productId]);
    await recordAuditLog({
      actorType: 'admin',
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'PRODUCT_DELETED',
      resourceType: 'product',
      resourceId: productId,
    });
    res.json({ deleted: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to delete product' });
  }
});

// ---------- C. Collections ----------

adminRouter.get('/collections', requireAdmin(ALL_ROLES), async (_req, res) => {
  const [collections, links] = await Promise.all([
    getCollections(false),
    db.query<{ collection_id: string; product_id: string }>(
      'SELECT collection_id, product_id FROM collection_products ORDER BY display_order ASC'
    ),
  ]);
  const map = new Map<string, string[]>();
  for (const l of links) {
    const arr = map.get(l.collection_id) || [];
    arr.push(l.product_id);
    map.set(l.collection_id, arr);
  }
  res.json({
    collections: collections.map((c) => ({
      ...c,
      productIds: map.get(c.id) || [],
    })),
  });
});

adminRouter.post('/collections', requireAdmin(PRODUCT_ROLES), async (req: RequestWithAuth, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Collection name is required' });
      return;
    }
    const slug = sanitizeSlug(b.slug || name);
    const id = `col_${crypto.randomUUID()}`;
    await withTransaction(async (tx) => {
      await tx.execute(
        `INSERT INTO collections (id, slug, name, description, image_url, seo_title, seo_description, display_order, is_published)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          id,
          slug,
          name,
          String(b.description || ''),
          isSafeUrl(String(b.image_url || '')) ? String(b.image_url || '') : '',
          String(b.seo_title || `${name} — Casuals by Jasmine (CBJ)`),
          String(b.seo_description || b.description || ''),
          Math.floor(Number(b.display_order || 0)),
          b.is_published !== false,
        ]
      );
      if (Array.isArray(b.productIds)) {
        for (let i = 0; i < b.productIds.length; i++) {
          await tx.execute(
            'INSERT INTO collection_products (collection_id, product_id, display_order) VALUES ($1, $2, $3)',
            [id, String(b.productIds[i]), i]
          );
        }
      }
    });
    res.status(201).json({ id, slug });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to create collection' });
  }
});

adminRouter.put('/collections/:id', requireAdmin(PRODUCT_ROLES), async (req, res) => {
  try {
    const b = req.body || {};
    await withTransaction(async (tx) => {
      await tx.execute(
        `UPDATE collections SET
          name = $1, slug = $2, description = $3, image_url = $4,
          seo_title = $5, seo_description = $6, display_order = $7, is_published = $8
         WHERE id = $9`,
        [
          String(b.name || '').trim(),
          sanitizeSlug(b.slug || b.name),
          String(b.description || ''),
          isSafeUrl(String(b.image_url || '')) ? String(b.image_url || '') : '',
          String(b.seo_title || ''),
          String(b.seo_description || ''),
          Math.floor(Number(b.display_order || 0)),
          Boolean(b.is_published),
          req.params.id,
        ]
      );
      if (Array.isArray(b.productIds)) {
        await tx.execute('DELETE FROM collection_products WHERE collection_id = $1', [req.params.id]);
        for (let i = 0; i < b.productIds.length; i++) {
          await tx.execute(
            'INSERT INTO collection_products (collection_id, product_id, display_order) VALUES ($1, $2, $3)',
            [req.params.id, String(b.productIds[i]), i]
          );
        }
      }
    });
    res.json({ updated: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update collection' });
  }
});

adminRouter.delete('/collections/:id', requireAdmin(PRODUCT_ROLES), async (req, res) => {
  await db.execute('DELETE FROM collections WHERE id = $1', [req.params.id]);
  res.json({ deleted: true });
});

// ---------- D. Orders & Auditable Manual Payment Confirmation ----------

const ORDER_ROLES: AdminRole[] = ['Super Admin', 'Store Manager', 'Order Manager'];

adminRouter.get('/orders', requireAdmin(ORDER_ROLES), async (req, res) => {
  const status = String(req.query.status || '').trim();
  const channel = String(req.query.channel || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  let rows = await db.query<any>('SELECT * FROM orders ORDER BY created_at DESC');
  if (status) rows = rows.filter((r) => r.order_status === status);
  if (channel) rows = rows.filter((r) => r.order_channel === channel);
  if (q) {
    rows = rows.filter(
      (r) =>
        r.order_reference.toLowerCase().includes(q) ||
        r.customer_name.toLowerCase().includes(q) ||
        r.customer_email.toLowerCase().includes(q)
    );
  }

  const enriched = await Promise.all(
    rows.map(async (o) => {
      const items = await db.query<any>('SELECT * FROM order_items WHERE order_id = $1', [o.id]);
      const payments = await db.query<any>('SELECT * FROM payments WHERE order_id = $1', [o.id]);
      return {
        ...o,
        subtotal_cents: Number(o.subtotal_cents),
        shipping_cents: Number(o.shipping_cents),
        tax_cents: Number(o.tax_cents),
        total_cents: Number(o.total_cents),
        items,
        payments,
      };
    })
  );

  res.json({ orders: enriched });
});

adminRouter.patch('/orders/:id', requireAdmin(ORDER_ROLES), async (req: RequestWithAuth, res) => {
  try {
    const order = await db.queryOne<any>('SELECT * FROM orders WHERE id = $1', [req.params.id]);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const nextStatus = req.body?.order_status ? String(req.body.order_status) : order.order_status;
    const internalNotes =
      req.body?.internal_notes !== undefined ? String(req.body.internal_notes) : order.internal_notes;

    // Prevent bypassing verified payment to mark order Paid via generic status dropdown
    if (nextStatus === 'Paid' && order.payment_status !== 'Successful') {
      res.status(400).json({
        error:
          'Orders without a verified payment cannot be marked Paid directly. Use the auditable Manual Payment Confirmation action if offline funds have been reconciled.',
      });
      return;
    }

    await db.execute(
      'UPDATE orders SET order_status = $1, internal_notes = $2, updated_at = NOW() WHERE id = $3',
      [nextStatus, internalNotes, order.id]
    );

    await recordAuditLog({
      actorType: 'admin',
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'ORDER_STATUS_UPDATED',
      resourceType: 'order',
      resourceId: order.order_reference,
      details: { previousStatus: order.order_status, nextStatus },
    });

    res.json({ updated: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update order' });
  }
});

adminRouter.post(
  '/orders/:id/manual-payment-confirm',
  requireAdmin(['Super Admin', 'Store Manager']),
  async (req: RequestWithAuth, res) => {
    try {
      const reason = String(req.body?.reason || '').trim();
      const referenceNote = String(req.body?.referenceNote || '').trim();
      if (reason.length < 5) {
        res.status(400).json({
          error: 'An audit reason (e.g. Interac e-Transfer reference) is required for manual payment confirmation.',
        });
        return;
      }

      const order = await db.queryOne<any>('SELECT * FROM orders WHERE id = $1', [req.params.id]);
      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      if (order.payment_status === 'Successful') {
        res.status(400).json({ error: 'Order payment is already marked Successful.' });
        return;
      }

      await withTransaction(async (tx) => {
        const items = await tx.query<any>('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
        for (const item of items) {
          const v = await tx.queryOne<{ stock_quantity: number }>(
            'SELECT stock_quantity FROM product_variants WHERE id = $1',
            [item.variant_id]
          );
          const prev = Number(v?.stock_quantity || 0);
          if (prev < Number(item.quantity)) {
            throw new Error(`Insufficient stock for ${item.product_name} (${item.size}/${item.color}).`);
          }
          const next = prev - Number(item.quantity);
          await tx.execute('UPDATE product_variants SET stock_quantity = $1 WHERE id = $2', [
            next,
            item.variant_id,
          ]);
          await tx.execute(
            `INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, reference_id, actor_admin_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [
              `sm_${crypto.randomUUID()}`,
              item.variant_id,
              item.product_id,
              -Number(item.quantity),
              prev,
              next,
              'Manual Payment Confirmed Sale',
              order.order_reference,
              req.adminUser!.id,
            ]
          );
        }

        await tx.execute(
          `INSERT INTO payments (id, order_id, provider, transaction_reference, provider_transaction_id, amount_cents, currency, status, raw_payload, verified_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW())`,
          [
            `pay_${crypto.randomUUID()}`,
            order.id,
            'manual_admin_audit',
            `MAN-${order.order_reference}-${Date.now()}`,
            referenceNote || 'ADMIN_MANUAL',
            Number(order.total_cents),
            order.currency,
            'Successful',
            JSON.stringify({ reason, referenceNote, adminId: req.adminUser!.id }),
          ]
        );

        await tx.execute(
          `UPDATE orders SET payment_status = 'Successful', order_status = 'Paid', updated_at = NOW() WHERE id = $1`,
          [order.id]
        );
      });

      await recordAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.id,
        actorEmail: req.adminUser!.email,
        action: 'MANUAL_PAYMENT_CONFIRMED',
        resourceType: 'order',
        resourceId: order.order_reference,
        details: { reason, referenceNote, amountCents: Number(order.total_cents) },
      });

      res.json({ confirmed: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Manual confirmation failed' });
    }
  }
);

adminRouter.get('/orders/export/csv', requireAdmin(ORDER_ROLES), async (_req, res) => {
  const rows = await db.query<any>('SELECT * FROM orders ORDER BY created_at DESC');
  const header =
    'Order Reference,Date,Customer Name,Customer Email,Channel,Payment Method,Payment Status,Order Status,Subtotal CAD,Shipping CAD,Tax CAD,Total CAD,Country,Province/State,City\n';
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((o) =>
    [
      o.order_reference,
      o.created_at,
      o.customer_name,
      o.customer_email,
      o.order_channel,
      o.payment_method,
      o.payment_status,
      o.order_status,
      (Number(o.subtotal_cents) / 100).toFixed(2),
      (Number(o.shipping_cents) / 100).toFixed(2),
      (Number(o.tax_cents) / 100).toFixed(2),
      (Number(o.total_cents) / 100).toFixed(2),
      o.country,
      o.province_state,
      o.city,
    ]
      .map(esc)
      .join(',')
  );

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="cbj-orders-export.csv"');
  res.send(header + lines.join('\n'));
});

// ---------- D2. PDF Invoice Generator & Invoice Management ----------

function mapOrderRowToInvoice(o: any, items: any[] = []): InvoicePdfData & { id: string } {
  return {
    id: o.id,
    invoice_number: `INV-${o.order_reference}`,
    reference: o.order_reference,
    issued_at: o.created_at,
    source: 'order',
    channel: o.order_channel,
    payment_method: o.payment_method,
    payment_status: o.payment_status,
    order_status: o.order_status,
    currency: o.currency || 'CAD',
    customer_name: o.customer_name,
    customer_email: o.customer_email,
    customer_phone: o.customer_phone,
    address_line: o.address_line,
    city: o.city,
    province_state: o.province_state,
    country: o.country,
    postal_code: o.postal_code,
    shipping_method_name: o.shipping_method_name,
    notes: o.notes,
    subtotal_cents: Number(o.subtotal_cents || 0),
    shipping_cents: Number(o.shipping_cents || 0),
    tax_cents: Number(o.tax_cents || 0),
    total_cents: Number(o.total_cents || 0),
    items: items.map((it) => ({
      description: it.product_name,
      variant: [it.size, it.color].filter(Boolean).join(' / ') || 'Standard',
      sku: it.sku,
      quantity: Number(it.quantity || 1),
      unit_price_cents: Number(it.unit_price_cents || 0),
      line_total_cents: Number(it.line_total_cents || 0),
    })),
    includePii: true,
  };
}

function mapCustomRowToInvoice(c: any): InvoicePdfData & { id: string } {
  let parsedItems: any[] = [];
  try {
    parsedItems = JSON.parse(c.items_json || '[]');
  } catch {
    parsedItems = [];
  }
  return {
    id: c.id,
    invoice_number: c.invoice_number,
    reference: c.invoice_number,
    issued_at: c.created_at,
    due_date: c.due_date || '',
    source: 'custom',
    channel: 'studio',
    payment_method: 'invoice',
    payment_status: c.payment_status,
    order_status: c.payment_status === 'Successful' ? 'Paid' : c.payment_status,
    currency: c.currency || 'CAD',
    customer_name: c.customer_name,
    customer_email: c.customer_email,
    customer_phone: c.customer_phone,
    address_line: c.address_line,
    city: c.city,
    province_state: c.province_state,
    country: c.country,
    postal_code: c.postal_code,
    notes: c.notes,
    subtotal_cents: Number(c.subtotal_cents || 0),
    shipping_cents: Number(c.shipping_cents || 0),
    tax_cents: Number(c.tax_cents || 0),
    total_cents: Number(c.total_cents || 0),
    items: parsedItems.map((it) => ({
      description: String(it.description || 'Custom Garment'),
      variant: String(it.variant || 'Standard'),
      sku: it.sku ? String(it.sku) : '',
      quantity: Math.max(1, Number(it.quantity || 1)),
      unit_price_cents: Number(it.unit_price_cents || 0),
      line_total_cents: Number(it.line_total_cents || 0),
    })),
    includePii: true,
  };
}

adminRouter.get('/invoices', requireAdmin(ORDER_ROLES), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const status = String(req.query.status || '').trim();
    const source = String(req.query.source || '').trim();

    const [orders, customRows] = await Promise.all([
      db.query<any>('SELECT * FROM orders ORDER BY created_at DESC'),
      db.query<any>('SELECT * FROM custom_invoices ORDER BY created_at DESC'),
    ]);

    const orderInvoices = await Promise.all(
      orders.map(async (o) => {
        const items = await db.query<any>('SELECT * FROM order_items WHERE order_id = $1', [o.id]);
        return mapOrderRowToInvoice(o, items);
      })
    );
    const customInvoices = customRows.map(mapCustomRowToInvoice);

    const allCombined = [...orderInvoices, ...customInvoices].sort((a, b) =>
      String(b.issued_at).localeCompare(String(a.issued_at))
    );

    const filtered = allCombined.filter((inv) => {
      if (source && inv.source !== source) return false;
      if (status && inv.payment_status !== status) return false;
      if (q) {
        const hay = `${inv.invoice_number} ${inv.reference} ${inv.customer_name} ${inv.customer_email || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const paidList = allCombined.filter((i) => i.payment_status === 'Successful');
    const pendingList = allCombined.filter((i) => i.payment_status === 'Pending');

    res.json({
      invoices: filtered,
      summary: {
        totalInvoices: allCombined.length,
        paidInvoices: paidList.length,
        pendingInvoices: pendingList.length,
        totalPaidCents: paidList.reduce((sum, i) => sum + Number(i.total_cents || 0), 0),
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load invoices' });
  }
});

adminRouter.post(
  '/invoices',
  requireAdmin(['Super Admin', 'Store Manager', 'Order Manager']),
  async (req: RequestWithAuth, res) => {
    try {
      const b = req.body || {};
      const customerName = String(b.customer_name || '').trim();
      if (!customerName) {
        res.status(400).json({ error: 'Customer name is required.' });
        return;
      }

      const rawItems = Array.isArray(b.items) ? b.items : [];
      if (rawItems.length === 0) {
        res.status(400).json({ error: 'At least one invoice line item is required.' });
        return;
      }

      const normalizedItems: Array<{
        description: string;
        variant: string;
        quantity: number;
        unit_price_cents: number;
        line_total_cents: number;
      }> = rawItems.map((it: any) => {
        const description = String(it?.description || '').trim();
        const variant = String(it?.variant || 'Standard').trim();
        const quantity = Math.max(1, Math.round(Number(it?.quantity || 1)));
        const unitPriceCents = Math.max(0, Math.round(Number(it?.unit_price_cents || 0)));
        if (!description) {
          throw new Error('Each line item requires a description.');
        }
        return {
          description,
          variant,
          quantity,
          unit_price_cents: unitPriceCents,
          line_total_cents: quantity * unitPriceCents,
        };
      });

      const subtotalCents = normalizedItems.reduce(
        (acc: number, it) => acc + it.line_total_cents,
        0
      );
      const shippingCents = Math.max(0, Math.round(Number(b.shipping_cents || 0)));
      const taxCents = Math.max(0, Math.round(Number(b.tax_cents || 0)));
      const totalCents = subtotalCents + shippingCents + taxCents;

      const allowedStatus = ['Pending', 'Successful', 'Refunded'];
      const paymentStatus = allowedStatus.includes(String(b.payment_status || ''))
        ? String(b.payment_status)
        : 'Pending';

      const id = `cinv_${crypto.randomUUID()}`;
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const invoiceNumber = `INV-CBJ-${stamp}-${suffix}`;

      await db.execute(
        `INSERT INTO custom_invoices
         (id, invoice_number, customer_name, customer_email, customer_phone, country, province_state, city, address_line, postal_code, currency, items_json, subtotal_cents, shipping_cents, tax_cents, total_cents, payment_status, due_date, notes, created_by_admin_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
        [
          id,
          invoiceNumber,
          customerName,
          String(b.customer_email || '').trim().toLowerCase(),
          String(b.customer_phone || '').trim(),
          b.country === 'US' ? 'US' : 'CA',
          String(b.province_state || '').trim(),
          String(b.city || '').trim(),
          String(b.address_line || '').trim(),
          String(b.postal_code || '').trim(),
          'CAD',
          JSON.stringify(normalizedItems),
          subtotalCents,
          shippingCents,
          taxCents,
          totalCents,
          paymentStatus,
          String(b.due_date || '').trim(),
          String(b.notes || '').trim(),
          req.adminUser!.id,
        ]
      );

      await recordAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.id,
        actorEmail: req.adminUser!.email,
        action: 'INVOICE_GENERATED',
        resourceType: 'custom_invoice',
        resourceId: invoiceNumber,
        details: { customerName, totalCents, paymentStatus },
      });

      const created = await db.queryOne<any>('SELECT * FROM custom_invoices WHERE id = $1', [id]);
      res.status(201).json({ invoice: mapCustomRowToInvoice(created) });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to generate invoice' });
    }
  }
);

adminRouter.patch(
  '/invoices/custom/:id',
  requireAdmin(['Super Admin', 'Store Manager', 'Order Manager']),
  async (req: RequestWithAuth, res) => {
    const paymentStatus = String(req.body?.payment_status || '');
    if (!['Pending', 'Successful', 'Refunded'].includes(paymentStatus)) {
      res.status(400).json({ error: 'Invalid payment status' });
      return;
    }
    await db.execute(
      'UPDATE custom_invoices SET payment_status = $1, updated_at = NOW() WHERE id = $2',
      [paymentStatus, req.params.id]
    );
    await recordAuditLog({
      actorType: 'admin',
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'CUSTOM_INVOICE_UPDATED',
      resourceType: 'custom_invoice',
      resourceId: req.params.id,
      details: { paymentStatus },
    });
    res.json({ updated: true });
  }
);

adminRouter.delete(
  '/invoices/custom/:id',
  requireAdmin(['Super Admin', 'Store Manager']),
  async (req: RequestWithAuth, res) => {
    await db.execute('DELETE FROM custom_invoices WHERE id = $1', [req.params.id]);
    await recordAuditLog({
      actorType: 'admin',
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'CUSTOM_INVOICE_DELETED',
      resourceType: 'custom_invoice',
      resourceId: req.params.id,
    });
    res.json({ deleted: true });
  }
);

adminRouter.get('/invoices/export/csv', requireAdmin(ORDER_ROLES), async (_req, res) => {
  const [orders, customRows] = await Promise.all([
    db.query<any>('SELECT * FROM orders ORDER BY created_at DESC'),
    db.query<any>('SELECT * FROM custom_invoices ORDER BY created_at DESC'),
  ]);
  const all = [
    ...orders.map((o) => mapOrderRowToInvoice(o, [])),
    ...customRows.map(mapCustomRowToInvoice),
  ].sort((a, b) => String(b.issued_at).localeCompare(String(a.issued_at)));

  const header =
    'Invoice Number,Source,Reference,Issued At,Customer Name,Customer Email,Payment Status,Subtotal CAD,Shipping CAD,Tax CAD,Total CAD\n';
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = all.map((inv) =>
    [
      inv.invoice_number,
      inv.source,
      inv.reference,
      inv.issued_at,
      inv.customer_name,
      inv.customer_email || '',
      inv.payment_status,
      (inv.subtotal_cents / 100).toFixed(2),
      (inv.shipping_cents / 100).toFixed(2),
      (inv.tax_cents / 100).toFixed(2),
      (inv.total_cents / 100).toFixed(2),
    ]
      .map(esc)
      .join(',')
  );

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="cbj-invoices-archive.csv"');
  res.send(header + lines.join('\n'));
});

adminRouter.get('/invoices/:kind/:id/pdf', requireAdmin(ORDER_ROLES), async (req, res) => {
  try {
    const kind = req.params.kind === 'custom' ? 'custom' : 'order';
    const id = req.params.id;
    let invoice: InvoicePdfData | null = null;

    if (kind === 'custom') {
      const row = await db.queryOne<any>('SELECT * FROM custom_invoices WHERE id = $1', [id]);
      if (row) invoice = mapCustomRowToInvoice(row);
    } else {
      const order = await db.queryOne<any>(
        'SELECT * FROM orders WHERE id = $1 OR order_reference = $1',
        [id]
      );
      if (order) {
        const items = await db.query<any>('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
        invoice = mapOrderRowToInvoice(order, items);
      }
    }

    if (!invoice) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }

    const settings = await getWebsiteSettings();
    const pdfBuffer = await renderInvoicePdfBuffer(invoice, settings);
    const safeFile = invoice.invoice_number.replace(/[^a-zA-Z0-9._-]/g, '_');
    const disposition = req.query.inline === '1' ? 'inline' : 'attachment';

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeFile}.pdf"`);
    res.setHeader('Content-Length', String(pdfBuffer.length));
    res.send(pdfBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to generate PDF invoice' });
  }
});

// ---------- E. Customers ----------

adminRouter.get('/customers', requireAdmin(['Super Admin', 'Store Manager', 'Order Manager']), async (_req, res) => {
  const rows = await db.query<any>(
    `SELECT c.id, c.email, c.full_name, c.phone, c.is_active, c.created_at,
            COUNT(o.id) as order_count,
            COALESCE(SUM(CASE WHEN o.payment_status = 'Successful' THEN o.total_cents ELSE 0 END), 0) as total_spent_cents
     FROM customers c
     LEFT JOIN orders o ON o.customer_id = c.id
     GROUP BY c.id
     ORDER BY c.created_at DESC`
  );
  res.json({
    customers: rows.map((c) => ({
      ...c,
      is_active: asBool(c.is_active),
      order_count: Number(c.order_count),
      total_spent_cents: Number(c.total_spent_cents),
    })),
  });
});

adminRouter.get('/customers/:id', requireAdmin(['Super Admin', 'Store Manager', 'Order Manager']), async (req, res) => {
  const customer = await db.queryOne<any>(
    'SELECT id, email, full_name, phone, is_active, created_at FROM customers WHERE id = $1',
    [req.params.id]
  );
  if (!customer) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  const [addresses, orders] = await Promise.all([
    db.query<any>('SELECT * FROM customer_addresses WHERE customer_id = $1 ORDER BY is_default DESC', [
      customer.id,
    ]),
    db.query<any>(
      'SELECT * FROM orders WHERE customer_id = $1 OR customer_email = $2 ORDER BY created_at DESC',
      [customer.id, customer.email]
    ),
  ]);
  const enrichedOrders = await Promise.all(
    orders.map(async (o) => ({
      ...o,
      subtotal_cents: Number(o.subtotal_cents),
      shipping_cents: Number(o.shipping_cents),
      tax_cents: Number(o.tax_cents),
      total_cents: Number(o.total_cents),
      items: await db.query<any>('SELECT * FROM order_items WHERE order_id = $1', [o.id]),
    }))
  );
  res.json({
    customer: { ...customer, is_active: asBool(customer.is_active) },
    addresses: addresses.map((a) => ({ ...a, is_default: asBool(a.is_default) })),
    orders: enrichedOrders,
  });
});

adminRouter.patch('/customers/:id', requireAdmin(['Super Admin', 'Store Manager']), async (req: RequestWithAuth, res) => {
  const isActive = Boolean(req.body?.is_active);
  await db.execute('UPDATE customers SET is_active = $1 WHERE id = $2', [isActive, req.params.id]);
  await recordAuditLog({
    actorType: 'admin',
    actorId: req.adminUser!.id,
    actorEmail: req.adminUser!.email,
    action: isActive ? 'CUSTOMER_ACTIVATED' : 'CUSTOMER_DEACTIVATED',
    resourceType: 'customer',
    resourceId: req.params.id,
  });
  res.json({ updated: true });
});

// ---------- F. Inventory & Stock Movements ----------

adminRouter.get('/inventory', requireAdmin(ALL_ROLES), async (_req, res) => {
  const [variants, movements] = await Promise.all([
    db.query<any>(
      `SELECT pv.*, p.name as product_name, p.slug as product_slug
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       ORDER BY pv.stock_quantity ASC, p.name ASC`
    ),
    db.query<any>(
      `SELECT sm.*, p.name as product_name, pv.sku as variant_sku, pv.size, pv.color
       FROM stock_movements sm
       JOIN products p ON p.id = sm.product_id
       JOIN product_variants pv ON pv.id = sm.variant_id
       ORDER BY sm.created_at DESC
       LIMIT 50`
    ),
  ]);

  res.json({
    variants: variants.map((v) => ({
      ...v,
      stock_quantity: Number(v.stock_quantity),
      low_stock_threshold: Number(v.low_stock_threshold),
      is_active: asBool(v.is_active),
    })),
    movements,
  });
});

adminRouter.post('/inventory/adjust', requireAdmin(PRODUCT_ROLES), async (req: RequestWithAuth, res) => {
  try {
    const variantId = String(req.body?.variantId || '');
    const delta = Math.round(Number(req.body?.delta));
    const reason = String(req.body?.reason || 'Manual Adjustment').trim();

    if (!variantId || !Number.isFinite(delta) || delta === 0) {
      res.status(400).json({ error: 'Variant and non-zero stock delta are required.' });
      return;
    }

    await withTransaction(async (tx) => {
      const v = await tx.queryOne<any>('SELECT * FROM product_variants WHERE id = $1', [variantId]);
      if (!v) throw new Error('Variant not found');
      const prev = Number(v.stock_quantity);
      const next = prev + delta;
      if (next < 0) throw new Error('Resulting stock cannot be negative.');

      await tx.execute('UPDATE product_variants SET stock_quantity = $1 WHERE id = $2', [
        next,
        variantId,
      ]);
      await tx.execute(
        `INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, actor_admin_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          `sm_${crypto.randomUUID()}`,
          variantId,
          v.product_id,
          delta,
          prev,
          next,
          reason,
          req.adminUser!.id,
        ]
      );
    });

    await recordAuditLog({
      actorType: 'admin',
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'INVENTORY_ADJUSTED',
      resourceType: 'variant',
      resourceId: variantId,
      details: { delta, reason },
    });

    res.json({ adjusted: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Stock adjustment failed' });
  }
});

// ---------- G. Reviews ----------

const CONTENT_ROLES: AdminRole[] = ['Super Admin', 'Store Manager', 'Content Manager'];

adminRouter.get('/reviews', requireAdmin(ALL_ROLES), async (_req, res) => {
  const rows = await db.query<any>(
    `SELECT r.*, p.name as product_name, p.slug as product_slug
     FROM reviews r
     JOIN products p ON p.id = r.product_id
     ORDER BY r.created_at DESC`
  );
  res.json({
    reviews: rows.map((r) => ({
      ...r,
      rating: Number(r.rating),
      is_verified_purchase: asBool(r.is_verified_purchase),
    })),
  });
});

adminRouter.patch('/reviews/:id', requireAdmin(CONTENT_ROLES), async (req, res) => {
  const status = String(req.body?.status || '');
  if (!['pending', 'approved', 'rejected', 'hidden'].includes(status)) {
    res.status(400).json({ error: 'Invalid review status' });
    return;
  }
  await db.execute('UPDATE reviews SET status = $1 WHERE id = $2', [status, req.params.id]);
  res.json({ updated: true });
});

adminRouter.delete('/reviews/:id', requireAdmin(CONTENT_ROLES), async (req, res) => {
  await db.execute('DELETE FROM reviews WHERE id = $1', [req.params.id]);
  res.json({ deleted: true });
});

// ---------- H. Events ----------

adminRouter.get('/events', requireAdmin(ALL_ROLES), async (_req, res) => {
  const rows = await db.query<any>('SELECT * FROM events ORDER BY event_date ASC');
  res.json({ events: rows.map((e) => ({ ...e, is_published: asBool(e.is_published) })) });
});

adminRouter.post('/events', requireAdmin(CONTENT_ROLES), async (req, res) => {
  try {
    const b = req.body || {};
    const title = String(b.title || '').trim();
    const eventDate = String(b.event_date || '').trim();
    if (!title || !eventDate) {
      res.status(400).json({ error: 'Event title and date are required' });
      return;
    }
    const id = `evt_${crypto.randomUUID()}`;
    const slug = sanitizeSlug(`${title}-${Date.now().toString().slice(-4)}`);
    await db.execute(
      `INSERT INTO events (id, slug, title, description, event_date, location, cover_image, registration_url, is_published)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        id,
        slug,
        title,
        String(b.description || ''),
        eventDate,
        String(b.location || ''),
        isSafeUrl(String(b.cover_image || '')) ? String(b.cover_image || '') : '',
        isSafeUrl(String(b.registration_url || '')) ? String(b.registration_url || '') : '',
        Boolean(b.is_published),
      ]
    );
    res.status(201).json({ id, slug });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to create event' });
  }
});

adminRouter.put('/events/:id', requireAdmin(CONTENT_ROLES), async (req, res) => {
  const b = req.body || {};
  await db.execute(
    `UPDATE events SET title = $1, description = $2, event_date = $3, location = $4, cover_image = $5, registration_url = $6, is_published = $7
     WHERE id = $8`,
    [
      String(b.title || '').trim(),
      String(b.description || ''),
      String(b.event_date || ''),
      String(b.location || ''),
      isSafeUrl(String(b.cover_image || '')) ? String(b.cover_image || '') : '',
      isSafeUrl(String(b.registration_url || '')) ? String(b.registration_url || '') : '',
      Boolean(b.is_published),
      req.params.id,
    ]
  );
  res.json({ updated: true });
});

adminRouter.delete('/events/:id', requireAdmin(CONTENT_ROLES), async (req, res) => {
  await db.execute('DELETE FROM events WHERE id = $1', [req.params.id]);
  res.json({ deleted: true });
});

// ---------- I. Pages, Homepage & Navigation ----------

adminRouter.get('/pages', requireAdmin(ALL_ROLES), async (_req, res) => {
  const rows = await db.query<any>('SELECT * FROM pages ORDER BY title ASC');
  res.json({ pages: rows.map((p) => ({ ...p, is_published: asBool(p.is_published) })) });
});

adminRouter.post('/pages', requireAdmin(CONTENT_ROLES), async (req, res) => {
  try {
    const b = req.body || {};
    const title = String(b.title || '').trim();
    const slug = sanitizeSlug(b.slug || title);
    if (!title) {
      res.status(400).json({ error: 'Page title is required' });
      return;
    }
    const id = `page_${crypto.randomUUID()}`;
    await db.execute(
      `INSERT INTO pages (id, slug, title, content, seo_title, seo_description, is_published)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        id,
        slug,
        title,
        String(b.content || ''),
        String(b.seo_title || `${title} — Casuals by Jasmine`),
        String(b.seo_description || ''),
        b.is_published !== false,
      ]
    );
    res.status(201).json({ id, slug });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to create page' });
  }
});

adminRouter.put('/pages/:id', requireAdmin(CONTENT_ROLES), async (req, res) => {
  const b = req.body || {};
  await db.execute(
    `UPDATE pages SET title = $1, slug = $2, content = $3, seo_title = $4, seo_description = $5, is_published = $6, updated_at = NOW()
     WHERE id = $7`,
    [
      String(b.title || '').trim(),
      sanitizeSlug(b.slug || b.title),
      String(b.content || ''),
      String(b.seo_title || ''),
      String(b.seo_description || ''),
      Boolean(b.is_published),
      req.params.id,
    ]
  );
  res.json({ updated: true });
});

adminRouter.delete('/pages/:id', requireAdmin(CONTENT_ROLES), async (req, res) => {
  await db.execute('DELETE FROM pages WHERE id = $1', [req.params.id]);
  res.json({ deleted: true });
});

adminRouter.get('/homepage', requireAdmin(ALL_ROLES), async (_req, res) => {
  const sections = await getHomepageSections();
  res.json({ sections });
});

adminRouter.put('/homepage', requireAdmin(CONTENT_ROLES), async (req: RequestWithAuth, res) => {
  try {
    const sections = Array.isArray(req.body?.sections) ? req.body.sections : [];
    for (const s of sections) {
      await db.execute(
        `UPDATE homepage_sections SET title = $1, is_visible = $2, display_order = $3, config_json = $4, updated_at = NOW()
         WHERE id = $5`,
        [
          String(s.title || ''),
          Boolean(s.is_visible),
          Math.floor(Number(s.display_order || 0)),
          JSON.stringify(s.config || {}),
          s.id,
        ]
      );
    }
    await recordAuditLog({
      actorType: 'admin',
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'HOMEPAGE_UPDATED',
      resourceType: 'homepage',
      resourceId: 'sections',
    });
    res.json({ sections: await getHomepageSections() });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update homepage' });
  }
});

adminRouter.get('/navigation', requireAdmin(ALL_ROLES), async (_req, res) => {
  const rows = await db.query<any>(
    'SELECT * FROM navigation_items ORDER BY location ASC, display_order ASC'
  );
  res.json({
    items: rows.map((r) => ({
      ...r,
      is_visible: asBool(r.is_visible),
      display_order: Number(r.display_order),
    })),
  });
});

adminRouter.put('/navigation', requireAdmin(CONTENT_ROLES), async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  await withTransaction(async (tx) => {
    await tx.execute('DELETE FROM navigation_items');
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.label || !it.url || !isSafeUrl(it.url)) continue;
      await tx.execute(
        `INSERT INTO navigation_items (id, location, label, url, parent_id, display_order, is_visible)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          it.id || `nav_${crypto.randomUUID()}`,
          it.location || 'header',
          String(it.label).trim(),
          String(it.url).trim(),
          it.parent_id || null,
          Number(it.display_order ?? i + 1),
          it.is_visible !== false,
        ]
      );
    }
  });
  res.json({ updated: true });
});

// ---------- J. Website Settings & Newsletter Subscribers ----------

adminRouter.get('/settings', requireAdmin(ALL_ROLES), async (_req, res) => {
  const [settings, subscribers] = await Promise.all([
    getWebsiteSettings(),
    db.query<any>('SELECT * FROM newsletter_subscribers ORDER BY created_at DESC'),
  ]);
  const sqCreds = getEffectiveSquareCredentials(settings);
  res.json({
    settings: sanitizeSettingsForAdmin(settings),
    flutterwaveServerConfigured: Boolean(process.env.FLUTTERWAVE_SECRET_KEY),
    flutterwaveCadEnvVerified: process.env.FLUTTERWAVE_CAD_VERIFIED === 'true',
    squareServerConfigured: Boolean(sqCreds.accessToken),
    squareLocationConfigured: Boolean(sqCreds.locationId),
    squareApplicationConfigured: Boolean(sqCreds.applicationId),
    squareWebhookKeyConfigured: Boolean(sqCreds.webhookSignatureKey),
    subscribers,
  });
});

async function handleVerifySquareConnection(req: RequestWithAuth, res: any) {
  const settings = await getWebsiteSettings();
  const creds = getEffectiveSquareCredentials(settings);
  const body = (req.method === 'POST' && req.body && typeof req.body === 'object') ? req.body : {};

  const overrideEnv =
    typeof body.square_environment === 'string' && body.square_environment.trim() !== ''
      ? body.square_environment.trim()
      : creds.environment;
  const overrideToken =
    typeof body.square_access_token === 'string' && body.square_access_token.trim() !== ''
      ? body.square_access_token.trim()
      : body.clear_square_access_token
      ? ''
      : creds.accessToken;
  const overrideLoc =
    body.square_location_id !== undefined
      ? String(body.square_location_id || '').trim()
      : creds.locationId;
  const overrideAppId =
    body.square_application_id !== undefined
      ? String(body.square_application_id || '').trim()
      : creds.applicationId;

  const result = await verifySquareLocationCad(true, {
    applicationId: overrideAppId,
    locationId: overrideLoc,
    environment: overrideEnv,
    accessToken: overrideToken,
  });

  res.json({
    ...result,
    ok: result.cadEligible,
    environment: overrideEnv.toLowerCase() === 'sandbox' ? 'sandbox' : 'production',
    location: result.locationName || result.locationId
      ? {
          id: result.locationId,
          name: result.locationName,
          currency: result.currency,
          country: result.country,
          status: result.status,
        }
      : null,
  });
}

adminRouter.get('/square/verify', requireAdmin(['Super Admin', 'Store Manager']), handleVerifySquareConnection);
adminRouter.post('/square/verify', requireAdmin(['Super Admin', 'Store Manager']), handleVerifySquareConnection);

adminRouter.put(
  '/settings',
  requireAdmin(['Super Admin', 'Store Manager', 'Content Manager']),
  async (req: RequestWithAuth, res) => {
    try {
      const incoming = req.body?.settings;
      if (!incoming || typeof incoming !== 'object') {
        res.status(400).json({ error: 'Invalid settings payload' });
        return;
      }
      const current = await getWebsiteSettings();

      const nextAppId =
        incoming.square_application_id !== undefined
          ? String(incoming.square_application_id || '').trim()
          : String(current.square_application_id || '').trim();
      const nextLocId =
        incoming.square_location_id !== undefined
          ? String(incoming.square_location_id || '').trim()
          : String(current.square_location_id || '').trim();
      const nextEnv =
        incoming.square_environment !== undefined
          ? String(incoming.square_environment || 'production').toLowerCase() === 'sandbox'
            ? 'sandbox'
            : 'production'
          : current.square_environment || 'production';

      const clearToken = Boolean(incoming.clear_square_access_token);
      const newTokenInput =
        typeof incoming.square_access_token === 'string'
          ? incoming.square_access_token.trim()
          : '';

      const clearWebhookKey = Boolean(incoming.clear_square_webhook_signature_key);
      const newWebhookKeyInput =
        typeof incoming.square_webhook_signature_key === 'string'
          ? incoming.square_webhook_signature_key.trim()
          : '';

      const merged: Record<string, any> = {
        ...current,
        ...incoming,
        currency: 'CAD' as const,
        flutterwave_cad_verified:
          process.env.FLUTTERWAVE_CAD_VERIFIED === 'true' && Boolean(incoming.flutterwave_cad_verified),
        square_application_id: nextAppId,
        square_application_id_cleared: incoming.square_application_id !== undefined && nextAppId === '',
        square_location_id: nextLocId,
        square_location_id_cleared: incoming.square_location_id !== undefined && nextLocId === '',
        square_environment: nextEnv,
      };

      delete merged.square_access_token_configured;
      delete merged.square_access_token_masked;
      delete merged.clear_square_access_token;
      delete merged.square_webhook_signature_key_configured;
      delete merged.square_webhook_signature_key_masked;
      delete merged.clear_square_webhook_signature_key;

      if (clearToken) {
        merged.square_access_token = '';
        merged.square_access_token_cleared = true;
      } else if (newTokenInput !== '') {
        merged.square_access_token = newTokenInput;
        merged.square_access_token_cleared = false;
      } else if (current.square_access_token) {
        merged.square_access_token = current.square_access_token;
      }

      if (clearWebhookKey) {
        merged.square_webhook_signature_key = '';
        merged.square_webhook_signature_key_cleared = true;
      } else if (newWebhookKeyInput !== '') {
        merged.square_webhook_signature_key = newWebhookKeyInput;
        merged.square_webhook_signature_key_cleared = false;
      } else if (current.square_webhook_signature_key) {
        merged.square_webhook_signature_key = current.square_webhook_signature_key;
      }

      const saved = await saveWebsiteSettings(merged as any);
      await recordAuditLog({
        actorType: 'admin',
        actorId: req.adminUser!.id,
        actorEmail: req.adminUser!.email,
        action: 'SETTINGS_UPDATED',
        resourceType: 'website_settings',
        resourceId: 'store_config',
      });
      res.json({ settings: saved });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to save settings' });
    }
  }
);

// ---------- K. Media Library ----------

adminRouter.get('/media', requireAdmin(ALL_ROLES), async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  let rows = await db.query<any>('SELECT * FROM media_assets ORDER BY created_at DESC');
  if (q) {
    rows = rows.filter(
      (m) =>
        m.filename.toLowerCase().includes(q) ||
        m.alt_text.toLowerCase().includes(q) ||
        m.folder.toLowerCase().includes(q)
    );
  }
  res.json({ media: rows });
});

adminRouter.post(
  '/media/upload',
  requireAdmin(['Super Admin', 'Store Manager', 'Product Manager', 'Content Manager']),
  handleUploadSingle,
  async (req: RequestWithAuth, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No image file received. Please select an image and try again.' });
        return;
      }

      let fileBuffer = req.file.buffer;
      const detected = detectImageFormatFromBuffer(fileBuffer);
      const rawMime = String(req.file.mimetype || '').toLowerCase();
      const origExt = path.extname(req.file.originalname || '').toLowerCase();

      if (!detected && !rawMime.startsWith('image/') && !ALLOWED_EXT.has(origExt)) {
        res.status(400).json({
          error:
            'The selected file does not appear to be a supported image (JPG, PNG, WebP, GIF, AVIF, SVG, HEIC, HEIF, TIFF, BMP, or ICO).',
        });
        return;
      }

      const ext =
        detected?.ext ||
        EXT_MAP[rawMime] ||
        (ALLOWED_EXT.has(origExt) ? origExt : '') ||
        (rawMime.startsWith('image/') ? `.${rawMime.split('/')[1].replace(/[^a-z0-9]/g, '') || 'jpg'}` : '.jpg');
      const resolvedMime =
        detected?.mime ||
        (rawMime.startsWith('image/') ? rawMime : '') ||
        MIME_BY_EXT[ext] ||
        'image/jpeg';

      if (ext === '.svg' || resolvedMime === 'image/svg+xml') {
        const sanitizedSvg = fileBuffer
          .toString('utf-8')
          .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
          .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
          .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
          .replace(/javascript:/gi, '');
        fileBuffer = Buffer.from(sanitizedSvg, 'utf-8');
      }

      const uniqueName = `cbj-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
      const blobToken = process.env.BLOB_READ_WRITE_TOKEN;

      let url = '';
      if (blobToken) {
        const blobRes = await fetch(
          `https://blob.vercel-storage.com/${encodeURIComponent(uniqueName)}`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${blobToken}`,
              'x-api-version': '7',
              'content-type': resolvedMime,
            },
            body: new Uint8Array(fileBuffer),
          }
        );
        if (!blobRes.ok) {
          const errText = await blobRes.text();
          throw new Error(`Vercel Blob upload failed: ${errText.slice(0, 140)}`);
        }
        const blobData = (await blobRes.json()) as { url?: string };
        if (!blobData?.url) {
          throw new Error('Vercel Blob did not return an asset URL.');
        }
        url = blobData.url;
      } else {
        try {
          fs.mkdirSync(UPLOAD_DIR, { recursive: true });
          fs.writeFileSync(path.join(UPLOAD_DIR, uniqueName), fileBuffer);
          url = `/uploads/${uniqueName}`;
        } catch (fsErr: any) {
          // Graceful fallback if deployed on a read-only FS without BLOB_READ_WRITE_TOKEN
          if (fileBuffer.length <= 3.5 * 1024 * 1024 && resolvedMime !== 'image/svg+xml') {
            url = `data:${resolvedMime};base64,${fileBuffer.toString('base64')}`;
          } else {
            throw new Error(
              fsErr?.message ||
                'Storage is read-only. Configure BLOB_READ_WRITE_TOKEN or upload an image under 3.5MB.'
            );
          }
        }
      }

      const id = `med_${crypto.randomUUID()}`;
      const origName = req.file.originalname && req.file.originalname !== 'blob'
        ? req.file.originalname
        : uniqueName;
      const altText = String(req.body?.alt_text || origName).trim();
      const folder = String(req.body?.folder || 'uploads').trim();

      await db.execute(
        `INSERT INTO media_assets (id, filename, url, mime_type, size_bytes, alt_text, folder)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, origName, url, resolvedMime, fileBuffer.length, altText, folder]
      );

      const created = await db.queryOne<any>('SELECT * FROM media_assets WHERE id = $1', [id]);
      res.status(201).json({ asset: created });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Upload failed' });
    }
  }
);

adminRouter.patch('/media/:id', requireAdmin(ALL_ROLES), async (req, res) => {
  await db.execute('UPDATE media_assets SET alt_text = $1, folder = $2 WHERE id = $3', [
    String(req.body?.alt_text || ''),
    String(req.body?.folder || 'general'),
    req.params.id,
  ]);
  res.json({ updated: true });
});

adminRouter.delete('/media/:id', requireAdmin(['Super Admin', 'Store Manager']), async (req, res) => {
  const asset = await db.queryOne<any>('SELECT * FROM media_assets WHERE id = $1', [req.params.id]);
  if (!asset) {
    res.status(404).json({ error: 'Media asset not found' });
    return;
  }
  if (asset.url.startsWith('/uploads/')) {
    const fileName = path.basename(asset.url);
    const resolved = path.resolve(UPLOAD_DIR, fileName);
    try {
      if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    } catch {
      // Ignore read-only filesystem errors in serverless environments
    }
  } else if (asset.url.startsWith('https://') && process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      await fetch('https://blob.vercel-storage.com/delete', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`,
          'x-api-version': '7',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ urls: [asset.url] }),
      });
    } catch {
      // Ignore remote cleanup errors
    }
  }
  await db.execute('DELETE FROM media_assets WHERE id = $1', [req.params.id]);
  res.json({ deleted: true });
});

// ---------- L. Admin Users, Roles & Audit Logs ----------

adminRouter.get('/users', requireAdmin(['Super Admin']), async (_req, res) => {
  const rows = await db.query<any>(
    'SELECT id, email, name, role, is_active, last_login_at, created_at FROM admin_users ORDER BY created_at ASC'
  );
  res.json({ users: rows.map((u) => ({ ...u, is_active: asBool(u.is_active) })) });
});

adminRouter.post('/users', requireAdmin(['Super Admin']), async (req: RequestWithAuth, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim();
    const role = String(req.body?.role || 'Store Manager') as AdminRole;
    const password = String(req.body?.password || '');

    if (!email || !name || password.length < 8 || !ALL_ROLES.includes(role)) {
      res.status(400).json({ error: 'Valid email, name, role, and 8+ char password required.' });
      return;
    }

    const existing = await db.queryOne<{ id: string }>(
      'SELECT id FROM admin_users WHERE email = $1',
      [email]
    );
    if (existing) {
      res.status(409).json({ error: 'An admin user with this email already exists.' });
      return;
    }

    const id = `adm_${crypto.randomUUID()}`;
    await db.execute(
      `INSERT INTO admin_users (id, email, name, role, password_hash, is_active)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [id, email, name, role, hashPassword(password), true]
    );

    await recordAuditLog({
      actorType: 'admin',
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'ADMIN_USER_CREATED',
      resourceType: 'admin_user',
      resourceId: id,
      details: { email, role },
    });

    res.status(201).json({ id, email, name, role, is_active: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to create admin user' });
  }
});

adminRouter.patch('/users/:id', requireAdmin(['Super Admin']), async (req: RequestWithAuth, res) => {
  const role = String(req.body?.role || '') as AdminRole;
  const isActive = Boolean(req.body?.is_active);
  if (!ALL_ROLES.includes(role)) {
    res.status(400).json({ error: 'Invalid role' });
    return;
  }
  if (req.params.id === req.adminUser!.id && !isActive) {
    res.status(400).json({ error: 'You cannot deactivate your own Super Admin account.' });
    return;
  }
  await db.execute('UPDATE admin_users SET role = $1, is_active = $2 WHERE id = $3', [
    role,
    isActive,
    req.params.id,
  ]);
  await recordAuditLog({
    actorType: 'admin',
    actorId: req.adminUser!.id,
    actorEmail: req.adminUser!.email,
    action: 'ADMIN_USER_UPDATED',
    resourceType: 'admin_user',
    resourceId: req.params.id,
    details: { role, isActive },
  });
  res.json({ updated: true });
});

adminRouter.get('/audit-logs', requireAdmin(['Super Admin', 'Store Manager']), async (_req, res) => {
  const rows = await db.query<any>('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100');
  res.json({ logs: rows });
});

// ---------- L2. Customer Contact Inquiries ----------

adminRouter.get('/contact-messages', requireAdmin(ALL_ROLES), async (_req, res) => {
  const rows = await db.query<any>(
    'SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 200'
  );
  res.json({ messages: rows });
});

adminRouter.patch(
  '/contact-messages/:id',
  requireAdmin(['Super Admin', 'Store Manager', 'Order Manager', 'Content Manager']),
  async (req: RequestWithAuth, res) => {
    const allowedStatuses = new Set(['new', 'in_progress', 'resolved']);
    const status = String(req.body?.status || '').trim();
    const adminNotes = String(req.body?.admin_notes ?? '').trim().slice(0, 2000);

    if (!allowedStatuses.has(status)) {
      res.status(400).json({ error: 'Invalid status. Must be new, in_progress, or resolved.' });
      return;
    }

    const existing = await db.queryOne<{ id: string; reference_code: string }>(
      'SELECT id, reference_code FROM contact_messages WHERE id = $1',
      [req.params.id]
    );
    if (!existing) {
      res.status(404).json({ error: 'Contact inquiry not found' });
      return;
    }

    await db.execute(
      'UPDATE contact_messages SET status = $1, admin_notes = $2, updated_at = NOW() WHERE id = $3',
      [status, adminNotes, req.params.id]
    );

    await recordAuditLog({
      actorType: 'admin',
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'CONTACT_INQUIRY_UPDATED',
      resourceType: 'contact_message',
      resourceId: req.params.id,
      details: { reference_code: existing.reference_code, status },
    });

    const updated = await db.queryOne<any>('SELECT * FROM contact_messages WHERE id = $1', [
      req.params.id,
    ]);
    res.json({ message: updated });
  }
);

// ---------- M. Developer-Controlled Premium Entitlements ----------

adminRouter.get('/entitlements', requireAdmin(ALL_ROLES), async (_req, res) => {
  const rows = await db.query<any>(
    'SELECT module_key, module_name, description, is_unlocked, unlocked_by, unlocked_at FROM premium_entitlements ORDER BY module_name ASC'
  );
  res.json({
    entitlements: rows.map((r) => ({ ...r, is_unlocked: asBool(r.is_unlocked) })),
  });
});

adminRouter.post('/entitlements/activate', requireAdmin(['Super Admin']), async (req: RequestWithAuth, res) => {
  const devSecret = process.env.CBJ_ENTITLEMENT_SECRET;
  const supplied = String(req.body?.entitlementKey || '');
  const moduleKey = String(req.body?.moduleKey || '');

  if (!devSecret || !supplied) {
    res.status(403).json({
      error:
        'Premium modules are locked until activated by the developer after client payment verification.',
    });
    return;
  }

  const sBuf = Buffer.from(supplied, 'utf-8');
  const dBuf = Buffer.from(devSecret, 'utf-8');
  if (sBuf.length !== dBuf.length || !crypto.timingSafeEqual(sBuf, dBuf)) {
    await recordAuditLog({
      actorType: 'admin',
      actorId: req.adminUser!.id,
      actorEmail: req.adminUser!.email,
      action: 'ENTITLEMENT_ACTIVATION_DENIED',
      resourceType: 'premium_entitlement',
      resourceId: moduleKey,
    });
    res.status(403).json({ error: 'Invalid developer entitlement authorization key.' });
    return;
  }

  await db.execute(
    `UPDATE premium_entitlements SET is_unlocked = $1, unlocked_by = $2, unlocked_at = NOW() WHERE module_key = $3`,
    [true, 'Developer Entitlement Key', moduleKey]
  );
  res.json({ unlocked: true });
});
