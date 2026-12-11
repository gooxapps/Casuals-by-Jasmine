import crypto from 'node:crypto';
import { Router } from 'express';
import { db, withTransaction, type DbRunner } from '../db/client.ts';
import { optionalCustomer, rateLimit, recordAuditLog, type RequestWithAuth } from '../auth.ts';
import {
  calculateShippingAndTax,
  getEffectiveSquareCredentials,
  getWebsiteSettings,
  validateAndPriceCart,
} from '../services/storeHelpers.ts';
import {
  createSquarePaymentLink,
  fetchSquareOrder,
  fetchSquarePayment,
  fetchSquarePaymentLink,
  resolveActiveSquareLocationId,
  verifySquareWebhookSignature,
} from '../services/square.ts';
import { formatCAD } from '../../src/utils/currency.ts';

export const checkoutRouter = Router();

function generateOrderReference(): string {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  const stamp = String(Date.now()).slice(-4);
  return `CBJ-${stamp}${rand}`;
}

function validateCheckoutPayload(body: any) {
  const customerName = String(body?.customerName || '').trim();
  const customerEmail = String(body?.customerEmail || '').trim().toLowerCase();
  const customerPhone = String(body?.customerPhone || '').trim();
  const country: 'CA' | 'US' = body?.country === 'US' ? 'US' : 'CA';
  const provinceState = String(body?.provinceState || '').trim();
  const city = String(body?.city || '').trim();
  const addressLine = String(body?.addressLine || '').trim();
  const postalCode = String(body?.postalCode || '').trim();
  const notes = String(body?.notes || '').trim();
  const shippingZoneId = body?.shippingZoneId ? String(body.shippingZoneId) : undefined;
  const items = body?.items || [];

  if (!customerName || !customerEmail || !customerPhone || !provinceState || !city || !addressLine || !postalCode) {
    throw new Error('Please complete all required customer and delivery address fields.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  return {
    customerName,
    customerEmail,
    customerPhone,
    country,
    provinceState,
    city,
    addressLine,
    postalCode,
    notes,
    shippingZoneId,
    items,
  };
}

function resolveFrontendOrigin(req: RequestWithAuth): string {
  const candidates = [
    typeof req.body?.returnBaseUrl === 'string' ? req.body.returnBaseUrl.trim() : '',
    typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '',
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // ignore invalid URL
    }
  }

  const envUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;
  return `${req.protocol}://${req.get('host')}`;
}

async function reserveOrderStock(
  tx: DbRunner,
  orderReference: string,
  items: Array<{ variantId: string; productId: string; productName: string; size: string; color: string; quantity: number }>,
  reason = 'Reserved for Square Checkout'
) {
  for (const item of items) {
    const qty = Math.max(1, Math.floor(Number(item.quantity)));
    const v = await tx.queryOne<{ stock_quantity: number }>(
      'SELECT stock_quantity FROM product_variants WHERE id = $1',
      [item.variantId]
    );
    const prevStock = Number(v?.stock_quantity ?? 0);
    if (!v || prevStock < qty) {
      throw new Error(`Insufficient stock for ${item.productName} (${item.size} / ${item.color}).`);
    }
    const newStock = prevStock - qty;
    await tx.execute('UPDATE product_variants SET stock_quantity = $1 WHERE id = $2', [
      newStock,
      item.variantId,
    ]);
    await tx.execute(
      `INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, reference_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        `sm_${crypto.randomUUID()}`,
        item.variantId,
        item.productId,
        -qty,
        prevStock,
        newStock,
        reason,
        orderReference,
      ]
    );
  }
}

async function restoreReservedStock(orderId: string, orderReference: string, reason: string) {
  await withTransaction(async (tx) => {
    const movement = await tx.queryOne<{ net_delta: number | string }>(
      'SELECT COALESCE(SUM(delta), 0) as net_delta FROM stock_movements WHERE reference_id = $1',
      [orderReference]
    );
    const netDelta = Number(movement?.net_delta || 0);
    if (netDelta >= 0) {
      return; // No active reservation to restore (idempotent)
    }

    const items = await tx.query<any>('SELECT * FROM order_items WHERE order_id = $1', [orderId]);
    for (const item of items) {
      const qty = Math.max(1, Math.floor(Number(item.quantity)));
      const v = await tx.queryOne<{ stock_quantity: number }>(
        'SELECT stock_quantity FROM product_variants WHERE id = $1',
        [item.variant_id]
      );
      const prevStock = Number(v?.stock_quantity ?? 0);
      const newStock = prevStock + qty;
      await tx.execute('UPDATE product_variants SET stock_quantity = $1 WHERE id = $2', [
        newStock,
        item.variant_id,
      ]);
      await tx.execute(
        `INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, reference_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          `sm_${crypto.randomUUID()}`,
          item.variant_id,
          item.product_id,
          qty,
          prevStock,
          newStock,
          reason,
          orderReference,
        ]
      );
    }
  });
}

async function createWhatsappOrderFromRequest(req: RequestWithAuth) {
  const payload = validateCheckoutPayload(req.body);
  const settings = await getWebsiteSettings();
  if (settings.whatsapp_enabled === false) {
    throw new Error('WhatsApp ordering is currently disabled.');
  }
  const { lines, subtotalCents } = await validateAndPriceCart(payload.items);
  const pricing = calculateShippingAndTax({
    settings,
    subtotalCents,
    country: payload.country,
    provinceState: payload.provinceState,
    shippingZoneId: payload.shippingZoneId,
  });

  const orderId = `ord_${crypto.randomUUID()}`;
  const orderReference = generateOrderReference();

  await withTransaction(async (tx) => {
    for (const line of lines) {
      const v = await tx.queryOne<{ stock_quantity: number }>(
        'SELECT stock_quantity FROM product_variants WHERE id = $1',
        [line.variantId]
      );
      if (!v || Number(v.stock_quantity) < line.quantity) {
        throw new Error(`Insufficient stock for ${line.productName} (${line.size} / ${line.color}).`);
      }
    }

    await tx.execute(
      `INSERT INTO orders (
        id, order_reference, customer_id, customer_name, customer_email, customer_phone,
        country, province_state, city, address_line, postal_code, notes,
        currency, subtotal_cents, shipping_cents, tax_cents, total_cents,
        shipping_method_name, order_channel, payment_method, payment_status, order_status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
      [
        orderId,
        orderReference,
        req.customerUser?.id || null,
        payload.customerName,
        payload.customerEmail,
        payload.customerPhone,
        payload.country,
        payload.provinceState,
        payload.city,
        payload.addressLine,
        payload.postalCode,
        payload.notes,
        'CAD',
        subtotalCents,
        pricing.shippingCents,
        pricing.taxCents,
        pricing.totalCents,
        pricing.shippingMethodName,
        'whatsapp',
        'whatsapp',
        'Pending',
        'Awaiting Payment',
      ]
    );

    for (const line of lines) {
      await tx.execute(
        `INSERT INTO order_items (
          id, order_id, product_id, variant_id, product_name, sku, size, color,
          quantity, unit_price_cents, line_total_cents, image_url
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          `oi_${crypto.randomUUID()}`,
          orderId,
          line.productId,
          line.variantId,
          line.productName,
          line.sku,
          line.size,
          line.color,
          line.quantity,
          line.unitPriceCents,
          line.lineTotalCents,
          line.imageUrl,
        ]
      );
    }
  });

  const itemLines = lines
    .map(
      (l, i) =>
        `${i + 1}. ${l.productName} | Size: ${l.size} | Colour: ${l.color} | Qty: ${l.quantity} x ${formatCAD(
          l.unitPriceCents
        )} = ${formatCAD(l.lineTotalCents)}`
    )
    .join('\n');

  const message = [
    `Hello Casuals by Jasmine (CBJ), I would like to place an order:`,
    ``,
    `Order Reference: ${orderReference}`,
    `Customer: ${payload.customerName}`,
    `Phone: ${payload.customerPhone}`,
    `Email: ${payload.customerEmail}`,
    ``,
    `Items:`,
    itemLines,
    ``,
    `Subtotal: ${formatCAD(subtotalCents)}`,
    `Shipping (${pricing.shippingMethodName}): ${
      pricing.chosenZone ? formatCAD(pricing.shippingCents) : 'To be confirmed'
    }`,
    `Estimated Taxes: ${pricing.taxRule ? formatCAD(pricing.taxCents) : 'To be confirmed'}`,
    `Total: ${formatCAD(pricing.totalCents)}`,
    ``,
    `Delivery Address:`,
    `${payload.addressLine}, ${payload.city}, ${payload.provinceState}, ${payload.country} ${payload.postalCode}`,
    payload.notes ? `Notes: ${payload.notes}` : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  const digits = settings.whatsapp_number.replace(/\D/g, '');
  const whatsappUrl = digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
    : null;

  return {
    success: true,
    paymentMethod: 'whatsapp',
    orderReference,
    orderId,
    totalCents: pricing.totalCents,
    whatsappConfigured: Boolean(digits),
    whatsappUrl,
    whatsappMessage: message,
  };
}

checkoutRouter.post(
  '/orders/whatsapp',
  optionalCustomer,
  rateLimit({ windowMs: 60_000, max: 15, keyPrefix: 'wa-order' }),
  async (req: RequestWithAuth, res) => {
    try {
      const result = await createWhatsappOrderFromRequest(req);
      res.status(201).json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to create WhatsApp order' });
    }
  }
);

async function createOfflinePaymentOrder(params: {
  req: RequestWithAuth;
  paymentMethod: 'bank_transfer' | 'pay_on_delivery';
  initialOrderStatus: 'Awaiting Payment' | 'Processing';
  paymentReferenceNote?: string;
}) {
  const { req, paymentMethod, initialOrderStatus, paymentReferenceNote } = params;
  const payload = validateCheckoutPayload(req.body);
  const settings = await getWebsiteSettings();

  if (paymentMethod === 'bank_transfer' && !settings.bank_transfer_enabled) {
    throw new Error('Bank transfer payment is currently disabled.');
  }
  if (paymentMethod === 'pay_on_delivery' && !settings.pay_on_delivery_enabled) {
    throw new Error('Pay on delivery is currently disabled.');
  }

  const { lines, subtotalCents } = await validateAndPriceCart(payload.items);
  const pricing = calculateShippingAndTax({
    settings,
    subtotalCents,
    country: payload.country,
    provinceState: payload.provinceState,
    shippingZoneId: payload.shippingZoneId,
  });

  const orderId = `ord_${crypto.randomUUID()}`;
  const orderReference = generateOrderReference();
  const cleanRefNote = String(paymentReferenceNote || '').trim().slice(0, 160);

  await withTransaction(async (tx) => {
    for (const line of lines) {
      const v = await tx.queryOne<{ stock_quantity: number }>(
        'SELECT stock_quantity FROM product_variants WHERE id = $1',
        [line.variantId]
      );
      if (!v || Number(v.stock_quantity) < line.quantity) {
        throw new Error(`Insufficient stock for ${line.productName} (${line.size} / ${line.color}).`);
      }
    }

    await tx.execute(
      `INSERT INTO orders (
        id, order_reference, customer_id, customer_name, customer_email, customer_phone,
        country, province_state, city, address_line, postal_code, notes,
        currency, subtotal_cents, shipping_cents, tax_cents, total_cents,
        shipping_method_name, order_channel, payment_method, payment_status, order_status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
      [
        orderId,
        orderReference,
        req.customerUser?.id || null,
        payload.customerName,
        payload.customerEmail,
        payload.customerPhone,
        payload.country,
        payload.provinceState,
        payload.city,
        payload.addressLine,
        payload.postalCode,
        payload.notes,
        'CAD',
        subtotalCents,
        pricing.shippingCents,
        pricing.taxCents,
        pricing.totalCents,
        pricing.shippingMethodName,
        'online',
        paymentMethod,
        'Pending',
        initialOrderStatus,
      ]
    );

    for (const line of lines) {
      await tx.execute(
        `INSERT INTO order_items (
          id, order_id, product_id, variant_id, product_name, sku, size, color,
          quantity, unit_price_cents, line_total_cents, image_url
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          `oi_${crypto.randomUUID()}`,
          orderId,
          line.productId,
          line.variantId,
          line.productName,
          line.sku,
          line.size,
          line.color,
          line.quantity,
          line.unitPriceCents,
          line.lineTotalCents,
          line.imageUrl,
        ]
      );
    }

    await tx.execute(
      `INSERT INTO payments (id, order_id, provider, transaction_reference, provider_transaction_id, amount_cents, currency, status, raw_payload)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        `pay_${crypto.randomUUID()}`,
        orderId,
        paymentMethod,
        orderReference,
        cleanRefNote || null,
        pricing.totalCents,
        'CAD',
        'Pending',
        JSON.stringify({ paymentMethod, senderReferenceNote: cleanRefNote }),
      ]
    );
  });

  return {
    success: true,
    orderReference,
    orderId,
    totalCents: pricing.totalCents,
    paymentMethod,
  };
}

checkoutRouter.post(
  '/orders/bank-transfer',
  optionalCustomer,
  rateLimit({ windowMs: 60_000, max: 15, keyPrefix: 'bank-order' }),
  async (req: RequestWithAuth, res) => {
    try {
      const result = await createOfflinePaymentOrder({
        req,
        paymentMethod: 'bank_transfer',
        initialOrderStatus: 'Awaiting Payment',
        paymentReferenceNote: req.body?.paymentReferenceNote,
      });
      res.status(201).json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to place bank transfer order' });
    }
  }
);

checkoutRouter.post(
  '/orders/pay-on-delivery',
  optionalCustomer,
  rateLimit({ windowMs: 60_000, max: 15, keyPrefix: 'pod-order' }),
  async (req: RequestWithAuth, res) => {
    try {
      const result = await createOfflinePaymentOrder({
        req,
        paymentMethod: 'pay_on_delivery',
        initialOrderStatus: 'Processing',
      });
      res.status(201).json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to place Pay on Delivery order' });
    }
  }
);

// ---------- Flutterwave Payments ----------

checkoutRouter.post(
  '/payments/flutterwave/initialize',
  optionalCustomer,
  rateLimit({ windowMs: 60_000, max: 10, keyPrefix: 'flw-init' }),
  async (req: RequestWithAuth, res) => {
    try {
      const secretKey = process.env.FLUTTERWAVE_SECRET_KEY;
      const cadVerifiedEnv = process.env.FLUTTERWAVE_CAD_VERIFIED === 'true';
      const settings = await getWebsiteSettings();

      if (!secretKey || !cadVerifiedEnv || !settings.flutterwave_enabled || !settings.flutterwave_cad_verified) {
        res.status(400).json({
          error:
            'Online card checkout via Flutterwave is currently disabled until CAD settlement eligibility and server keys are verified in Admin > Website Settings.',
        });
        return;
      }

      const payload = validateCheckoutPayload(req.body);
      const { lines, subtotalCents } = await validateAndPriceCart(payload.items);
      const pricing = calculateShippingAndTax({
        settings,
        subtotalCents,
        country: payload.country,
        provinceState: payload.provinceState,
        shippingZoneId: payload.shippingZoneId,
      });

      const orderId = `ord_${crypto.randomUUID()}`;
      const orderReference = generateOrderReference();

      await withTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO orders (
            id, order_reference, customer_id, customer_name, customer_email, customer_phone,
            country, province_state, city, address_line, postal_code, notes,
            currency, subtotal_cents, shipping_cents, tax_cents, total_cents,
            shipping_method_name, order_channel, payment_method, payment_status, order_status
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
          [
            orderId,
            orderReference,
            req.customerUser?.id || null,
            payload.customerName,
            payload.customerEmail,
            payload.customerPhone,
            payload.country,
            payload.provinceState,
            payload.city,
            payload.addressLine,
            payload.postalCode,
            payload.notes,
            'CAD',
            subtotalCents,
            pricing.shippingCents,
            pricing.taxCents,
            pricing.totalCents,
            pricing.shippingMethodName,
            'online',
            'flutterwave',
            'Pending',
            'Payment Pending',
          ]
        );

        for (const line of lines) {
          await tx.execute(
            `INSERT INTO order_items (
              id, order_id, product_id, variant_id, product_name, sku, size, color,
              quantity, unit_price_cents, line_total_cents, image_url
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
            [
              `oi_${crypto.randomUUID()}`,
              orderId,
              line.productId,
              line.variantId,
              line.productName,
              line.sku,
              line.size,
              line.color,
              line.quantity,
              line.unitPriceCents,
              line.lineTotalCents,
              line.imageUrl,
            ]
          );
        }

        await tx.execute(
          `INSERT INTO payments (id, order_id, provider, transaction_reference, amount_cents, currency, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            `pay_${crypto.randomUUID()}`,
            orderId,
            'flutterwave',
            orderReference,
            pricing.totalCents,
            'CAD',
            'Pending',
          ]
        );
      });

      const appUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
      const flwResponse = await fetch('https://api.flutterwave.com/v3/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tx_ref: orderReference,
          amount: (pricing.totalCents / 100).toFixed(2),
          currency: 'CAD',
          redirect_url: `${appUrl}/order-confirmation/${orderReference}`,
          customer: {
            email: payload.customerEmail,
            phonenumber: payload.customerPhone,
            name: payload.customerName,
          },
          customizations: {
            title: 'Casuals by Jasmine (CBJ)',
            description: `Order ${orderReference}`,
          },
        }),
      });

      const flwData = (await flwResponse.json()) as any;
      if (!flwResponse.ok || flwData?.status !== 'success' || !flwData?.data?.link) {
        res.status(502).json({
          error: flwData?.message || 'Unable to initialize Flutterwave checkout session.',
        });
        return;
      }

      res.status(201).json({
        orderReference,
        paymentLink: flwData.data.link,
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Payment initialization failed' });
    }
  }
);

async function verifyAndSettleFlutterwaveTx(
  transactionId: string,
  expectedTxRef?: string
): Promise<{ status: string; orderReference: string }> {
  const secretKey = process.env.FLUTTERWAVE_SECRET_KEY;
  if (!secretKey) {
    throw new Error('Flutterwave secret key is not configured on the server.');
  }

  const verifyResp = await fetch(
    `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`,
    {
      headers: { Authorization: `Bearer ${secretKey}` },
    }
  );
  const verifyJson = (await verifyResp.json()) as any;
  const txData = verifyJson?.data;
  if (!verifyResp.ok || verifyJson?.status !== 'success' || !txData) {
    throw new Error('Unable to verify transaction with Flutterwave.');
  }

  const txRef = String(txData.tx_ref || '');
  if (expectedTxRef && txRef !== expectedTxRef) {
    throw new Error('Transaction reference mismatch.');
  }

  const order = await db.queryOne<any>('SELECT * FROM orders WHERE order_reference = $1', [txRef]);
  if (!order) {
    throw new Error('Associated order record not found.');
  }

  const paidCents = Math.round(Number(txData.amount || 0) * 100);
  const currencyMatch = String(txData.currency || '').toUpperCase() === 'CAD';
  const amountValid = paidCents >= Number(order.total_cents);
  const txSuccess = String(txData.status || '').toLowerCase() === 'successful';

  if (!txSuccess || !currencyMatch || !amountValid) {
    await db.execute(
      `UPDATE payments SET status = 'Failed', provider_transaction_id = $1, raw_payload = $2 WHERE transaction_reference = $3`,
      [String(txData.id || ''), JSON.stringify(txData), txRef]
    );
    await db.execute(
      `UPDATE orders SET payment_status = 'Failed', updated_at = NOW() WHERE id = $1 AND payment_status != 'Successful'`,
      [order.id]
    );
    return { status: 'Failed', orderReference: txRef };
  }

  await withTransaction(async (tx) => {
    const freshOrder = await tx.queryOne<any>('SELECT * FROM orders WHERE id = $1', [order.id]);
    if (!freshOrder || freshOrder.payment_status === 'Successful') {
      return;
    }

    await tx.execute(
      `UPDATE payments
       SET status = 'Successful', provider_transaction_id = $1, raw_payload = $2, verified_at = NOW()
       WHERE transaction_reference = $3`,
      [String(txData.id || ''), JSON.stringify(txData), txRef]
    );

    await tx.execute(
      `UPDATE orders
       SET payment_status = 'Successful', order_status = 'Paid', updated_at = NOW()
       WHERE id = $1`,
      [order.id]
    );

    const items = await tx.query<any>('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
    for (const item of items) {
      const variant = await tx.queryOne<{ stock_quantity: number }>(
        'SELECT stock_quantity FROM product_variants WHERE id = $1',
        [item.variant_id]
      );
      const prevStock = Number(variant?.stock_quantity || 0);
      const newStock = Math.max(0, prevStock - Number(item.quantity));
      await tx.execute(
        'UPDATE product_variants SET stock_quantity = $1 WHERE id = $2',
        [newStock, item.variant_id]
      );
      await tx.execute(
        `INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, reference_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          `sm_${crypto.randomUUID()}`,
          item.variant_id,
          item.product_id,
          -Number(item.quantity),
          prevStock,
          newStock,
          'Verified Online Sale',
          order.order_reference,
        ]
      );
    }
  });

  return { status: 'Successful', orderReference: txRef };
}

checkoutRouter.get('/payments/flutterwave/verify', async (req, res) => {
  try {
    const transactionId = String(req.query.transaction_id || '').trim();
    const txRef = String(req.query.tx_ref || '').trim();
    if (!transactionId || !txRef) {
      res.status(400).json({ error: 'Missing transaction_id or tx_ref' });
      return;
    }
    const result = await verifyAndSettleFlutterwaveTx(transactionId, txRef);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Verification failed' });
  }
});

checkoutRouter.post('/webhooks/flutterwave', async (req, res) => {
  try {
    const expectedHash = process.env.FLUTTERWAVE_WEBHOOK_HASH;
    const signature = String(req.headers['verif-hash'] || '');
    if (!expectedHash || !signature) {
      res.status(401).json({ error: 'Missing webhook verification hash' });
      return;
    }
    const sigBuf = Buffer.from(signature, 'utf-8');
    const expBuf = Buffer.from(expectedHash, 'utf-8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }

    const eventId = String(req.body?.data?.id || '');
    if (!eventId) {
      res.status(400).json({ error: 'Invalid webhook payload' });
      return;
    }

    const existing = await db.queryOne<{ id: string }>(
      'SELECT id FROM webhook_events WHERE event_id = $1',
      [`flw_${eventId}`]
    );
    if (existing) {
      res.json({ received: true, duplicate: true });
      return;
    }

    const payloadHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(req.body || {}))
      .digest('hex');

    await db.execute(
      `INSERT INTO webhook_events (id, provider, event_id, payload_hash) VALUES ($1, $2, $3, $4)`,
      [`wh_${crypto.randomUUID()}`, 'flutterwave', `flw_${eventId}`, payloadHash]
    );

    const result = await verifyAndSettleFlutterwaveTx(eventId);
    await recordAuditLog({
      actorType: 'webhook',
      actorId: 'flutterwave',
      actorEmail: 'webhook@flutterwave',
      action: 'PAYMENT_WEBHOOK_PROCESSED',
      resourceType: 'order',
      resourceId: result.orderReference,
      details: { eventId, status: result.status },
    });

    res.json({ received: true, status: result.status });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Webhook error' });
  }
});

// ---------- Square Online Checkout Payment Links (Canada / CAD) ----------

async function verifyAndSettleSquarePayment(
  paymentId: string,
  orderReference: string,
  amountCents: number,
  currency: string,
  rawPayload: any
): Promise<{ status: string; orderReference: string }> {
  const order = await db.queryOne<any>('SELECT * FROM orders WHERE order_reference = $1', [orderReference]);
  if (!order) {
    throw new Error('Associated order record not found.');
  }

  const currencyMatch = String(currency || '').toUpperCase() === 'CAD';
  const amountValid = Number(amountCents) >= Number(order.total_cents);

  if (!currencyMatch || !amountValid) {
    await db.execute(
      `UPDATE payments SET status = 'Failed', provider_transaction_id = $1, raw_payload = $2 WHERE transaction_reference = $3`,
      [paymentId, JSON.stringify(rawPayload), orderReference]
    );
    await db.execute(
      `UPDATE orders SET payment_status = 'Failed', updated_at = NOW() WHERE id = $1 AND payment_status != 'Successful'`,
      [order.id]
    );
    return { status: 'Failed', orderReference };
  }

  await withTransaction(async (tx) => {
    const freshOrder = await tx.queryOne<any>('SELECT * FROM orders WHERE id = $1', [order.id]);
    if (!freshOrder || freshOrder.payment_status === 'Successful') {
      return; // Idempotent exit
    }

    await tx.execute(
      `UPDATE payments
       SET status = 'Successful', provider_transaction_id = $1, raw_payload = $2, verified_at = NOW()
       WHERE transaction_reference = $3`,
      [paymentId, JSON.stringify(rawPayload), orderReference]
    );

    await tx.execute(
      `UPDATE orders
       SET payment_status = 'Successful', order_status = 'Paid', updated_at = NOW()
       WHERE id = $1`,
      [order.id]
    );

    // Avoid double-deducting if stock was already reserved during checkout / retry
    const movement = await tx.queryOne<{ net_delta: number | string }>(
      'SELECT COALESCE(SUM(delta), 0) as net_delta FROM stock_movements WHERE reference_id = $1',
      [order.order_reference]
    );
    const netDelta = Number(movement?.net_delta || 0);
    if (netDelta >= 0) {
      const items = await tx.query<any>('SELECT * FROM order_items WHERE order_id = $1', [order.id]);
      for (const item of items) {
        const qty = Math.max(1, Math.floor(Number(item.quantity)));
        const variant = await tx.queryOne<{ stock_quantity: number }>(
          'SELECT stock_quantity FROM product_variants WHERE id = $1',
          [item.variant_id]
        );
        const prevStock = Number(variant?.stock_quantity || 0);
        const newStock = Math.max(0, prevStock - qty);
        await tx.execute('UPDATE product_variants SET stock_quantity = $1 WHERE id = $2', [
          newStock,
          item.variant_id,
        ]);
        await tx.execute(
          `INSERT INTO stock_movements (id, variant_id, product_id, delta, previous_stock, new_stock, reason, reference_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            `sm_${crypto.randomUUID()}`,
            item.variant_id,
            item.product_id,
            -qty,
            prevStock,
            newStock,
            'Verified Square Sale',
            order.order_reference,
          ]
        );
      }
    }
  });

  return { status: 'Successful', orderReference };
}

async function queryAndVerifySquareOrder(params: {
  order: any;
  environment: 'production' | 'sandbox';
  accessToken: string;
}): Promise<{
  paid: boolean;
  status: string;
  orderStatus: string;
  paymentId?: string;
  squareOrderId?: string;
  squareState?: string;
  message?: string;
}> {
  const { order, environment, accessToken } = params;
  let squareOrderId = String(order.square_order_id || '').trim();
  const paymentLinkId = String(order.square_payment_link_id || '').trim();

  if (!squareOrderId && paymentLinkId) {
    const link = await fetchSquarePaymentLink(paymentLinkId, { environment, accessToken });
    if (link?.order_id) {
      squareOrderId = String(link.order_id);
      await db.execute('UPDATE orders SET square_order_id = $1 WHERE id = $2', [
        squareOrderId,
        order.id,
      ]);
    }
  }

  if (!squareOrderId) {
    return {
      paid: false,
      status: order.payment_status,
      orderStatus: order.order_status,
      message: 'No Square checkout session is linked to this order yet.',
    };
  }

  const sqOrder = await fetchSquareOrder(squareOrderId, { environment, accessToken });
  if (!sqOrder) {
    return {
      paid: false,
      status: order.payment_status,
      orderStatus: order.order_status,
      squareOrderId,
      message: 'Unable to retrieve order status from Square right now.',
    };
  }

  const tenders: any[] = Array.isArray(sqOrder.tenders) ? sqOrder.tenders : [];
  const paymentIds = tenders
    .map((t) => String(t?.payment_id || t?.id || '').trim())
    .filter(Boolean);

  for (const pid of paymentIds) {
    const payment = await fetchSquarePayment(pid, { environment, accessToken });
    if (!payment) continue;
    if (String(payment.status || '').toUpperCase() === 'COMPLETED') {
      const amountCents = Number(payment.amount_money?.amount || 0);
      const currency = String(payment.amount_money?.currency || 'CAD');
      const settled = await verifyAndSettleSquarePayment(
        String(payment.id),
        order.order_reference,
        amountCents,
        currency,
        payment
      );
      if (settled.status === 'Successful') {
        return {
          paid: true,
          status: 'Successful',
          orderStatus: 'Paid',
          paymentId: String(payment.id),
          squareOrderId,
          squareState: String(sqOrder.state || 'COMPLETED'),
        };
      }
      return {
        paid: false,
        status: 'Failed',
        orderStatus: order.order_status,
        paymentId: String(payment.id),
        squareOrderId,
        squareState: String(sqOrder.state || ''),
        message: 'Square payment amount or currency did not match order total (CAD).',
      };
    }
  }

  return {
    paid: false,
    status: order.payment_status,
    orderStatus: order.order_status,
    squareOrderId,
    squareState: String(sqOrder.state || 'OPEN'),
    message: 'Payment has not been completed on Square yet.',
  };
}

checkoutRouter.post(
  '/checkout',
  optionalCustomer,
  rateLimit({ windowMs: 60_000, max: 15, keyPrefix: 'unified-checkout' }),
  async (req: RequestWithAuth, res) => {
    try {
      const paymentMethod = String(req.body?.paymentMethod || 'square').trim();

      if (paymentMethod === 'whatsapp') {
        const result = await createWhatsappOrderFromRequest(req);
        res.status(201).json(result);
        return;
      }

      if (paymentMethod === 'bank_transfer') {
        const result = await createOfflinePaymentOrder({
          req,
          paymentMethod: 'bank_transfer',
          initialOrderStatus: 'Awaiting Payment',
          paymentReferenceNote: req.body?.paymentReferenceNote,
        });
        res.status(201).json(result);
        return;
      }

      if (paymentMethod === 'pay_on_delivery') {
        const result = await createOfflinePaymentOrder({
          req,
          paymentMethod: 'pay_on_delivery',
          initialOrderStatus: 'Processing',
        });
        res.status(201).json(result);
        return;
      }

      if (paymentMethod !== 'square') {
        res.status(400).json({ error: `Unsupported payment method: ${paymentMethod}` });
        return;
      }

      const settings = await getWebsiteSettings();
      if (settings.square_enabled === false) {
        res.status(400).json({
          error: 'Square payments are currently disabled in Admin > Website Settings.',
        });
        return;
      }

      const sqCreds = getEffectiveSquareCredentials(settings);
      if (!sqCreds.accessToken) {
        res.status(400).json({
          error:
            'Square payment gateway is missing a Square Access Token. Configure it in Admin > Website Settings.',
        });
        return;
      }

      const payload = validateCheckoutPayload(req.body);
      const { lines, subtotalCents } = await validateAndPriceCart(payload.items);
      const pricing = calculateShippingAndTax({
        settings,
        subtotalCents,
        country: payload.country,
        provinceState: payload.provinceState,
        shippingZoneId: payload.shippingZoneId,
      });

      const locRes = await resolveActiveSquareLocationId({
        environment: sqCreds.environment,
        accessToken: sqCreds.accessToken,
        locationId: sqCreds.locationId,
      });
      if (!locRes.ok || !locRes.locationId) {
        res.status(400).json({
          error: locRes.error || 'Could not resolve an active CAD Square Location ID.',
        });
        return;
      }

      const orderId = `ord_${crypto.randomUUID()}`;
      const orderReference = generateOrderReference();
      const frontendOrigin = resolveFrontendOrigin(req);
      const redirectUrl = `${frontendOrigin}/order-confirmation/${encodeURIComponent(orderReference)}?method=square`;

      await withTransaction(async (tx) => {
        await reserveOrderStock(tx, orderReference, lines, 'Reserved for Square Checkout');

        await tx.execute(
          `INSERT INTO orders (
            id, order_reference, customer_id, customer_name, customer_email, customer_phone,
            country, province_state, city, address_line, postal_code, notes,
            currency, subtotal_cents, shipping_cents, tax_cents, total_cents,
            shipping_method_name, order_channel, payment_method, payment_status, order_status
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
          [
            orderId,
            orderReference,
            req.customerUser?.id || null,
            payload.customerName,
            payload.customerEmail,
            payload.customerPhone,
            payload.country,
            payload.provinceState,
            payload.city,
            payload.addressLine,
            payload.postalCode,
            payload.notes,
            'CAD',
            subtotalCents,
            pricing.shippingCents,
            pricing.taxCents,
            pricing.totalCents,
            pricing.shippingMethodName,
            'online',
            'square',
            'Pending',
            'Payment Pending',
          ]
        );

        for (const line of lines) {
          await tx.execute(
            `INSERT INTO order_items (
              id, order_id, product_id, variant_id, product_name, sku, size, color,
              quantity, unit_price_cents, line_total_cents, image_url
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
            [
              `oi_${crypto.randomUUID()}`,
              orderId,
              line.productId,
              line.variantId,
              line.productName,
              line.sku,
              line.size,
              line.color,
              line.quantity,
              line.unitPriceCents,
              line.lineTotalCents,
              line.imageUrl,
            ]
          );
        }

        await tx.execute(
          `INSERT INTO payments (id, order_id, provider, transaction_reference, amount_cents, currency, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            `pay_${crypto.randomUUID()}`,
            orderId,
            'square',
            orderReference,
            pricing.totalCents,
            'CAD',
            'Pending',
          ]
        );
      });

      let linkRes: Awaited<ReturnType<typeof createSquarePaymentLink>>;
      try {
        linkRes = await createSquarePaymentLink({
          environment: sqCreds.environment,
          accessToken: sqCreds.accessToken,
          locationId: locRes.locationId,
          idempotencyKey: orderReference,
          amountCents: pricing.totalCents,
          orderReference,
          customerEmail: payload.customerEmail,
          redirectUrl,
        });
      } catch (networkErr: any) {
        await restoreReservedStock(orderId, orderReference, 'Restored (Square Link Creation Failed)');
        await db.execute(
          `UPDATE orders SET payment_status = 'Failed', order_status = 'Cancelled', updated_at = NOW() WHERE id = $1`,
          [orderId]
        );
        await db.execute(
          `UPDATE payments SET status = 'Failed', raw_payload = $1 WHERE transaction_reference = $2`,
          [JSON.stringify({ error: networkErr?.message || 'Square network failure' }), orderReference]
        );
        res.status(502).json({
          error: networkErr?.message || 'Unable to connect to Square hosted checkout.',
        });
        return;
      }

      if (!linkRes.ok || !linkRes.checkoutUrl) {
        await restoreReservedStock(orderId, orderReference, 'Restored (Square Link Creation Failed)');
        await db.execute(
          `UPDATE orders SET payment_status = 'Failed', order_status = 'Cancelled', updated_at = NOW() WHERE id = $1`,
          [orderId]
        );
        await db.execute(
          `UPDATE payments SET status = 'Failed', raw_payload = $1 WHERE transaction_reference = $2`,
          [JSON.stringify(linkRes.raw || {}), orderReference]
        );
        res.status(502).json({
          error: linkRes.errorMessage || 'Unable to create Square payment link.',
        });
        return;
      }

      await db.execute(
        `UPDATE orders
         SET square_payment_link_id = $1, square_order_id = $2, updated_at = NOW()
         WHERE id = $3`,
        [linkRes.squarePaymentLinkId || null, linkRes.squareOrderId || null, orderId]
      );
      await db.execute(
        `UPDATE payments
         SET provider_transaction_id = $1, raw_payload = $2
         WHERE transaction_reference = $3`,
        [
          linkRes.squareOrderId || linkRes.squarePaymentLinkId || null,
          JSON.stringify(linkRes.raw || {}),
          orderReference,
        ]
      );

      res.status(201).json({
        success: true,
        orderReference,
        orderId,
        totalCents: pricing.totalCents,
        paymentMethod: 'square',
        checkoutUrl: linkRes.checkoutUrl,
        squarePaymentLinkId: linkRes.squarePaymentLinkId,
        squareOrderId: linkRes.squareOrderId || null,
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Checkout initialization failed' });
    }
  }
);

checkoutRouter.post(
  '/orders/:orderReference/verify-square',
  optionalCustomer,
  rateLimit({ windowMs: 60_000, max: 30, keyPrefix: 'sq-verify' }),
  async (req: RequestWithAuth, res) => {
    try {
      const orderReference = String(req.params.orderReference || '').trim();
      const order = await db.queryOne<any>('SELECT * FROM orders WHERE order_reference = $1', [
        orderReference,
      ]);
      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      if (order.payment_status === 'Successful') {
        res.json({
          paid: true,
          alreadyPaid: true,
          status: 'Successful',
          orderStatus: order.order_status,
          orderReference,
        });
        return;
      }

      if (order.payment_method !== 'square') {
        res.status(400).json({ error: 'This order does not use Square payment.' });
        return;
      }

      const settings = await getWebsiteSettings();
      const sqCreds = getEffectiveSquareCredentials(settings);
      if (!sqCreds.accessToken) {
        res.status(400).json({ error: 'Square Access Token is not configured on the server.' });
        return;
      }

      const result = await queryAndVerifySquareOrder({
        order,
        environment: sqCreds.environment,
        accessToken: sqCreds.accessToken,
      });

      res.json({
        ...result,
        orderReference,
        canRetry: !result.paid,
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Square payment verification failed' });
    }
  }
);

checkoutRouter.post(
  '/orders/:orderReference/retry-square',
  optionalCustomer,
  rateLimit({ windowMs: 60_000, max: 15, keyPrefix: 'sq-retry' }),
  async (req: RequestWithAuth, res) => {
    try {
      const orderReference = String(req.params.orderReference || '').trim();
      const order = await db.queryOne<any>('SELECT * FROM orders WHERE order_reference = $1', [
        orderReference,
      ]);
      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      if (order.payment_status === 'Successful') {
        res.json({
          paid: true,
          alreadyPaid: true,
          orderReference,
        });
        return;
      }

      if (order.payment_method !== 'square') {
        res.status(400).json({ error: 'Only Square orders can be retried with Square.' });
        return;
      }

      const settings = await getWebsiteSettings();
      if (settings.square_enabled === false) {
        res.status(400).json({ error: 'Square payments are currently disabled in Admin Settings.' });
        return;
      }

      const sqCreds = getEffectiveSquareCredentials(settings);
      if (!sqCreds.accessToken) {
        res.status(400).json({ error: 'Square Access Token is not configured on the server.' });
        return;
      }

      // Guard against duplicate charge: verify if payment actually completed on Square already
      if (order.square_order_id || order.square_payment_link_id) {
        const existingCheck = await queryAndVerifySquareOrder({
          order,
          environment: sqCreds.environment,
          accessToken: sqCreds.accessToken,
        });
        if (existingCheck.paid) {
          res.json({
            paid: true,
            alreadyPaid: true,
            orderReference,
          });
          return;
        }
      }

      const locRes = await resolveActiveSquareLocationId({
        environment: sqCreds.environment,
        accessToken: sqCreds.accessToken,
        locationId: sqCreds.locationId,
      });
      if (!locRes.ok || !locRes.locationId) {
        res.status(400).json({
          error: locRes.error || 'Could not resolve an active CAD Square Location ID.',
        });
        return;
      }

      const orderItems = await db.query<any>('SELECT * FROM order_items WHERE order_id = $1', [
        order.id,
      ]);

      let reservedInThisCall = false;
      await withTransaction(async (tx) => {
        const movement = await tx.queryOne<{ net_delta: number | string }>(
          'SELECT COALESCE(SUM(delta), 0) as net_delta FROM stock_movements WHERE reference_id = $1',
          [orderReference]
        );
        const netDelta = Number(movement?.net_delta || 0);
        if (netDelta >= 0) {
          await reserveOrderStock(
            tx,
            orderReference,
            orderItems.map((it) => ({
              variantId: it.variant_id,
              productId: it.product_id,
              productName: it.product_name,
              size: it.size,
              color: it.color,
              quantity: Number(it.quantity),
            })),
            'Reserved for Square Retry'
          );
          reservedInThisCall = true;
        }

        await tx.execute(
          `UPDATE orders
           SET payment_status = 'Pending', order_status = 'Payment Pending', updated_at = NOW()
           WHERE id = $1`,
          [order.id]
        );
      });

      const frontendOrigin = resolveFrontendOrigin(req);
      const redirectUrl = `${frontendOrigin}/order-confirmation/${encodeURIComponent(orderReference)}?method=square`;
      const retryIdempotency = `${orderReference}-r-${crypto.randomBytes(4).toString('hex')}`;

      let linkRes: Awaited<ReturnType<typeof createSquarePaymentLink>>;
      try {
        linkRes = await createSquarePaymentLink({
          environment: sqCreds.environment,
          accessToken: sqCreds.accessToken,
          locationId: locRes.locationId,
          idempotencyKey: retryIdempotency,
          amountCents: Number(order.total_cents),
          orderReference,
          customerEmail: order.customer_email,
          redirectUrl,
        });
      } catch (networkErr: any) {
        if (reservedInThisCall) {
          await restoreReservedStock(order.id, orderReference, 'Restored (Square Retry Link Failed)');
        }
        await db.execute(
          `UPDATE orders SET payment_status = 'Failed', updated_at = NOW() WHERE id = $1`,
          [order.id]
        );
        res.status(502).json({
          error: networkErr?.message || 'Unable to connect to Square hosted checkout.',
        });
        return;
      }

      if (!linkRes.ok || !linkRes.checkoutUrl) {
        if (reservedInThisCall) {
          await restoreReservedStock(order.id, orderReference, 'Restored (Square Retry Link Failed)');
        }
        await db.execute(
          `UPDATE orders SET payment_status = 'Failed', updated_at = NOW() WHERE id = $1`,
          [order.id]
        );
        res.status(502).json({
          error: linkRes.errorMessage || 'Unable to create Square retry payment link.',
        });
        return;
      }

      await db.execute(
        `UPDATE orders
         SET square_payment_link_id = $1, square_order_id = $2, updated_at = NOW()
         WHERE id = $3`,
        [linkRes.squarePaymentLinkId || null, linkRes.squareOrderId || null, order.id]
      );
      await db.execute(
        `UPDATE payments
         SET status = 'Pending', provider_transaction_id = $1, raw_payload = $2
         WHERE transaction_reference = $3`,
        [
          linkRes.squareOrderId || linkRes.squarePaymentLinkId || null,
          JSON.stringify(linkRes.raw || {}),
          orderReference,
        ]
      );

      res.json({
        success: true,
        orderReference,
        checkoutUrl: linkRes.checkoutUrl,
        squarePaymentLinkId: linkRes.squarePaymentLinkId,
        squareOrderId: linkRes.squareOrderId || null,
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Unable to retry Square payment' });
    }
  }
);

checkoutRouter.post('/payments/square/charge', (_req, res) => {
  res.status(410).json({
    error: 'Embedded card tokenization has been replaced by hosted Square checkout via POST /api/checkout.',
  });
});

checkoutRouter.post('/webhooks/square', async (req: RequestWithAuth, res) => {
  try {
    const settings = await getWebsiteSettings();
    const sqCreds = getEffectiveSquareCredentials(settings);
    const signatureKey = sqCreds.webhookSignatureKey;
    const signatureHeader = String(req.headers['x-square-signature'] || '').trim();
    const rawBody =
      typeof (req as any).rawBody === 'string'
        ? (req as any).rawBody
        : JSON.stringify(req.body || {});

    if (signatureKey) {
      if (!signatureHeader) {
        res.status(401).json({ error: 'Missing Square webhook signature' });
        return;
      }

      const appUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
      const host = req.get('host');
      const candidates = [
        String(process.env.SQUARE_WEBHOOK_NOTIFICATION_URL || '').trim(),
        appUrl ? `${appUrl}/api/webhooks/square` : '',
        host ? `https://${host}${req.originalUrl}` : '',
        host ? `${req.protocol}://${host}${req.originalUrl}` : '',
        host ? `https://${host}/api/webhooks/square` : '',
      ].filter(Boolean);

      const validSig = candidates.some((url) =>
        verifySquareWebhookSignature({
          signatureHeader,
          notificationUrl: url,
          rawBody,
          signatureKey,
        })
      );

      if (!validSig) {
        res.status(401).json({ error: 'Invalid Square webhook signature' });
        return;
      }
    }

    const event = req.body;
    const eventId = String(event?.event_id || event?.id || '').trim();
    const eventType = String(event?.type || '').trim();
    if (!eventId) {
      res.status(400).json({ error: 'Invalid Square webhook event' });
      return;
    }

    const existing = await db.queryOne<{ id: string }>(
      'SELECT id FROM webhook_events WHERE event_id = $1',
      [`sq_${eventId}`]
    );
    if (existing) {
      res.json({ received: true, duplicate: true });
      return;
    }

    const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');
    await db.execute(
      `INSERT INTO webhook_events (id, provider, event_id, payload_hash) VALUES ($1, $2, $3, $4)`,
      [`wh_${crypto.randomUUID()}`, 'square', `sq_${eventId}`, payloadHash]
    );

    if (eventType === 'payment.updated' || eventType === 'payment.created') {
      const payment = event?.data?.object?.payment;
      if (payment && payment.id) {
        const trustedPayment = sqCreds.accessToken
          ? (await fetchSquarePayment(String(payment.id), {
              environment: sqCreds.environment,
              accessToken: sqCreds.accessToken,
            })) || payment
          : payment;

        const sqOrderId = String(trustedPayment.order_id || payment.order_id || '').trim();
        const refId = String(trustedPayment.reference_id || payment.reference_id || '').trim();
        const note = String(trustedPayment.note || payment.note || '');
        const noteMatch = note.match(/CBJ-([A-Z0-9]+)/);
        const noteRef = noteMatch ? `CBJ-${noteMatch[1]}` : '';

        let order = sqOrderId
          ? await db.queryOne<any>('SELECT * FROM orders WHERE square_order_id = $1', [sqOrderId])
          : null;
        if (!order && refId) {
          order = await db.queryOne<any>('SELECT * FROM orders WHERE order_reference = $1', [refId]);
        }
        if (!order && noteRef) {
          order = await db.queryOne<any>('SELECT * FROM orders WHERE order_reference = $1', [noteRef]);
        }

        if (order && String(trustedPayment.status || '').toUpperCase() === 'COMPLETED') {
          const amt = Number(trustedPayment?.amount_money?.amount || 0);
          const curr = String(trustedPayment?.amount_money?.currency || 'CAD');
          await verifyAndSettleSquarePayment(
            String(trustedPayment.id),
            order.order_reference,
            amt,
            curr,
            trustedPayment
          );
          await recordAuditLog({
            actorType: 'webhook',
            actorId: 'square',
            actorEmail: 'webhook@square',
            action: 'PAYMENT_WEBHOOK_PROCESSED',
            resourceType: 'order',
            resourceId: order.order_reference,
            details: { eventId, paymentId: trustedPayment.id, status: 'Successful' },
          });
        }
      }
    }

    res.json({ received: true, type: eventType });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Square webhook error' });
  }
});
