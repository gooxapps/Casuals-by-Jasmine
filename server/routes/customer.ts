import crypto from 'node:crypto';
import { Router } from 'express';
import { asBool, db } from '../db/client.ts';
import { hashPassword, verifyPassword } from '../db/seed.ts';
import {
  optionalCustomer,
  rateLimit,
  requireCustomer,
  signAuthToken,
  type RequestWithAuth,
} from '../auth.ts';
import { getWebsiteSettings } from '../services/storeHelpers.ts';
import { renderInvoicePdfBuffer } from '../services/invoicePdf.ts';

export const customerRouter = Router();

customerRouter.post(
  '/register',
  rateLimit({ windowMs: 60_000, max: 10, keyPrefix: 'cust-reg' }),
  async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const fullName = String(req.body?.fullName || '').trim();
      const phone = String(req.body?.phone || '').trim();
      const password = String(req.body?.password || '');

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Valid email address is required' });
        return;
      }
      if (!fullName) {
        res.status(400).json({ error: 'Full name is required' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters' });
        return;
      }

      const existing = await db.queryOne<{ id: string }>(
        'SELECT id FROM customers WHERE email = $1',
        [email]
      );
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }

      const id = `cus_${crypto.randomUUID()}`;
      await db.execute(
        `INSERT INTO customers (id, email, full_name, phone, password_hash, is_active)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, email, fullName, phone, hashPassword(password), true]
      );

      const token = signAuthToken({ sub: id, email, scope: 'customer' }, 7 * 24 * 3600);
      res.status(201).json({
        token,
        customer: { id, email, full_name: fullName, phone, is_active: true },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Registration failed' });
    }
  }
);

customerRouter.post(
  '/login',
  rateLimit({ windowMs: 60_000, max: 15, keyPrefix: 'cust-login' }),
  async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      const user = await db.queryOne<any>('SELECT * FROM customers WHERE email = $1', [email]);
      if (!user || !verifyPassword(password, user.password_hash)) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }
      if (!asBool(user.is_active)) {
        res.status(403).json({ error: 'This customer account is deactivated' });
        return;
      }

      const token = signAuthToken(
        { sub: user.id, email: user.email, scope: 'customer' },
        7 * 24 * 3600
      );
      res.json({
        token,
        customer: {
          id: user.id,
          email: user.email,
          full_name: user.full_name,
          phone: user.phone,
          is_active: true,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Login failed' });
    }
  }
);

customerRouter.post(
  '/reset-password',
  rateLimit({ windowMs: 60_000, max: 5, keyPrefix: 'cust-reset' }),
  async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');
      if (!email || !newPassword || newPassword.length < 8) {
        res.status(400).json({
          error: 'Email and a new password (min 8 chars) are required.',
        });
        return;
      }
      const user = await db.queryOne<any>('SELECT * FROM customers WHERE email = $1', [email]);
      if (!user || !verifyPassword(currentPassword, user.password_hash)) {
        res.status(401).json({
          error:
            'Current password verification failed. Note: automated password-reset emails require Email & Automation activation.',
        });
        return;
      }
      await db.execute('UPDATE customers SET password_hash = $1 WHERE id = $2', [
        hashPassword(newPassword),
        user.id,
      ]);
      res.json({ message: 'Password updated successfully.' });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Password update failed' });
    }
  }
);

customerRouter.get('/me', requireCustomer, async (req: RequestWithAuth, res) => {
  res.json({ customer: req.customerUser });
});

customerRouter.patch('/me', requireCustomer, async (req: RequestWithAuth, res) => {
  try {
    const fullName = String(req.body?.fullName || req.customerUser!.full_name).trim();
    const phone = String(req.body?.phone ?? req.customerUser!.phone).trim();
    if (!fullName) {
      res.status(400).json({ error: 'Full name cannot be empty' });
      return;
    }
    await db.execute('UPDATE customers SET full_name = $1, phone = $2 WHERE id = $3', [
      fullName,
      phone,
      req.customerUser!.id,
    ]);
    res.json({
      customer: { ...req.customerUser!, full_name: fullName, phone },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to update profile' });
  }
});

customerRouter.get('/addresses', requireCustomer, async (req: RequestWithAuth, res) => {
  const rows = await db.query<any>(
    'SELECT * FROM customer_addresses WHERE customer_id = $1 ORDER BY is_default DESC, created_at DESC',
    [req.customerUser!.id]
  );
  res.json({
    addresses: rows.map((r) => ({ ...r, is_default: asBool(r.is_default) })),
  });
});

customerRouter.post('/addresses', requireCustomer, async (req: RequestWithAuth, res) => {
  try {
    const { label, fullName, phone, country, provinceState, city, addressLine, postalCode, isDefault } =
      req.body || {};
    if (!fullName || !country || !provinceState || !city || !addressLine || !postalCode) {
      res.status(400).json({ error: 'All address fields are required' });
      return;
    }
    const id = `addr_${crypto.randomUUID()}`;
    if (isDefault) {
      await db.execute('UPDATE customer_addresses SET is_default = $1 WHERE customer_id = $2', [
        false,
        req.customerUser!.id,
      ]);
    }
    await db.execute(
      `INSERT INTO customer_addresses
       (id, customer_id, label, full_name, phone, country, province_state, city, address_line, postal_code, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        id,
        req.customerUser!.id,
        String(label || 'Home').trim(),
        String(fullName).trim(),
        String(phone || '').trim(),
        country === 'US' ? 'US' : 'CA',
        String(provinceState).trim(),
        String(city).trim(),
        String(addressLine).trim(),
        String(postalCode).trim(),
        Boolean(isDefault),
      ]
    );
    const created = await db.queryOne<any>('SELECT * FROM customer_addresses WHERE id = $1', [id]);
    res.status(201).json({ address: { ...created, is_default: asBool(created.is_default) } });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to save address' });
  }
});

customerRouter.delete('/addresses/:id', requireCustomer, async (req: RequestWithAuth, res) => {
  await db.execute('DELETE FROM customer_addresses WHERE id = $1 AND customer_id = $2', [
    req.params.id,
    req.customerUser!.id,
  ]);
  res.json({ deleted: true });
});

customerRouter.get('/orders', requireCustomer, async (req: RequestWithAuth, res) => {
  const orders = await db.query<any>(
    'SELECT * FROM orders WHERE customer_id = $1 ORDER BY created_at DESC',
    [req.customerUser!.id]
  );
  const enriched = await Promise.all(
    orders.map(async (o) => {
      const items = await db.query<any>('SELECT * FROM order_items WHERE order_id = $1', [o.id]);
      return {
        ...o,
        subtotal_cents: Number(o.subtotal_cents),
        shipping_cents: Number(o.shipping_cents),
        tax_cents: Number(o.tax_cents),
        total_cents: Number(o.total_cents),
        items,
      };
    })
  );
  res.json({ orders: enriched });
});

customerRouter.get('/orders/:reference', optionalCustomer, async (req: RequestWithAuth, res) => {
  const order = await db.queryOne<any>('SELECT * FROM orders WHERE order_reference = $1', [
    req.params.reference,
  ]);
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  const items = await db.query<any>('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
  // Only return full PII if customer owns the order; otherwise return safe receipt summary
  const isOwner = req.customerUser && order.customer_id === req.customerUser.id;
  res.json({
    order: {
      id: order.id,
      order_reference: order.order_reference,
      customer_name: order.customer_name,
      country: order.country,
      province_state: order.province_state,
      city: order.city,
      ...(isOwner
        ? {
            customer_email: order.customer_email,
            customer_phone: order.customer_phone,
            address_line: order.address_line,
            postal_code: order.postal_code,
          }
        : {}),
      currency: order.currency,
      subtotal_cents: Number(order.subtotal_cents),
      shipping_cents: Number(order.shipping_cents),
      tax_cents: Number(order.tax_cents),
      total_cents: Number(order.total_cents),
      shipping_method_name: order.shipping_method_name,
      order_channel: order.order_channel,
      payment_method: order.payment_method,
      payment_status: order.payment_status,
      order_status: order.order_status,
      created_at: order.created_at,
      items,
    },
  });
});

customerRouter.get('/orders/:reference/invoice.pdf', optionalCustomer, async (req: RequestWithAuth, res) => {
  try {
    const order = await db.queryOne<any>('SELECT * FROM orders WHERE order_reference = $1', [
      req.params.reference,
    ]);
    if (!order) {
      res.status(404).json({ error: 'Order invoice not found' });
      return;
    }

    const items = await db.query<any>('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
    const isOwner = Boolean(req.customerUser && order.customer_id === req.customerUser.id);
    const settings = await getWebsiteSettings();

    const pdfBuffer = await renderInvoicePdfBuffer(
      {
        invoice_number: `INV-${order.order_reference}`,
        reference: order.order_reference,
        issued_at: order.created_at,
        source: 'order',
        channel: order.order_channel,
        payment_method: order.payment_method,
        payment_status: order.payment_status,
        order_status: order.order_status,
        currency: order.currency || 'CAD',
        customer_name: order.customer_name,
        customer_email: isOwner ? order.customer_email : undefined,
        customer_phone: isOwner ? order.customer_phone : undefined,
        address_line: isOwner ? order.address_line : undefined,
        city: order.city,
        province_state: order.province_state,
        country: order.country,
        postal_code: isOwner ? order.postal_code : undefined,
        shipping_method_name: order.shipping_method_name,
        subtotal_cents: Number(order.subtotal_cents || 0),
        shipping_cents: Number(order.shipping_cents || 0),
        tax_cents: Number(order.tax_cents || 0),
        total_cents: Number(order.total_cents || 0),
        items: items.map((it) => ({
          description: it.product_name,
          variant: [it.size, it.color].filter(Boolean).join(' / ') || 'Standard',
          sku: it.sku,
          quantity: Number(it.quantity || 1),
          unit_price_cents: Number(it.unit_price_cents || 0),
          line_total_cents: Number(it.line_total_cents || 0),
        })),
        includePii: isOwner,
      },
      settings
    );

    const safeRef = String(order.order_reference).replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="CBJ-Invoice-${safeRef}.pdf"`);
    res.setHeader('Content-Length', String(pdfBuffer.length));
    res.send(pdfBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to generate invoice PDF' });
  }
});

customerRouter.get('/wishlist', requireCustomer, async (req: RequestWithAuth, res) => {
  const rows = await db.query<{ product_id: string }>(
    'SELECT product_id FROM wishlists WHERE customer_id = $1',
    [req.customerUser!.id]
  );
  res.json({ productIds: rows.map((r) => r.product_id) });
});

customerRouter.post('/wishlist', requireCustomer, async (req: RequestWithAuth, res) => {
  const productId = String(req.body?.productId || '').trim();
  if (!productId) {
    res.status(400).json({ error: 'productId is required' });
    return;
  }
  const existing = await db.queryOne<{ id: string }>(
    'SELECT id FROM wishlists WHERE customer_id = $1 AND product_id = $2',
    [req.customerUser!.id, productId]
  );
  if (!existing) {
    await db.execute(
      'INSERT INTO wishlists (id, customer_id, product_id) VALUES ($1, $2, $3)',
      [`wsh_${crypto.randomUUID()}`, req.customerUser!.id, productId]
    );
  }
  res.status(201).json({ added: true });
});

customerRouter.delete('/wishlist/:productId', requireCustomer, async (req: RequestWithAuth, res) => {
  await db.execute('DELETE FROM wishlists WHERE customer_id = $1 AND product_id = $2', [
    req.customerUser!.id,
    req.params.productId,
  ]);
  res.json({ removed: true });
});

customerRouter.post(
  '/reviews',
  requireCustomer,
  rateLimit({ windowMs: 60_000, max: 5, keyPrefix: 'cust-review' }),
  async (req: RequestWithAuth, res) => {
    try {
      const productId = String(req.body?.productId || '').trim();
      const rating = Math.round(Number(req.body?.rating));
      const title = String(req.body?.title || '').trim();
      const body = String(req.body?.body || '').trim();

      if (!productId || !Number.isFinite(rating) || rating < 1 || rating > 5 || body.length < 5) {
        res.status(400).json({
          error: 'Product, rating (1–5), and review text (min 5 characters) are required.',
        });
        return;
      }

      const product = await db.queryOne<{ id: string }>(
        'SELECT id FROM products WHERE id = $1 AND is_published = $2',
        [productId, true]
      );
      if (!product) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }

      // Check REAL order records for verified purchase status
      const verifiedOrder = await db.queryOne<{ id: string }>(
        `SELECT o.id
         FROM orders o
         JOIN order_items oi ON oi.order_id = o.id
         WHERE o.customer_id = $1
           AND oi.product_id = $2
           AND (o.payment_status = 'Successful' OR o.order_status IN ('Paid', 'Processing', 'Shipped', 'Delivered'))
         ORDER BY o.created_at DESC
         LIMIT 1`,
        [req.customerUser!.id, productId]
      );

      const id = `rev_${crypto.randomUUID()}`;
      await db.execute(
        `INSERT INTO reviews (id, product_id, customer_id, author_name, rating, title, body, status, is_verified_purchase, order_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          id,
          productId,
          req.customerUser!.id,
          req.customerUser!.full_name,
          rating,
          title,
          body,
          'pending',
          Boolean(verifiedOrder),
          verifiedOrder?.id || null,
        ]
      );

      res.status(201).json({
        message: 'Thank you! Your review has been submitted and is awaiting moderation.',
        is_verified_purchase: Boolean(verifiedOrder),
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to submit review' });
    }
  }
);
