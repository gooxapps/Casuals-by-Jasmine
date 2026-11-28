import crypto from 'node:crypto';
import { Router } from 'express';
import { asBool, db, withTransaction } from '../db/client.ts';
import { optionalCustomer, rateLimit, recordAuditLog, type RequestWithAuth } from '../auth.ts';
import {
  calculateShippingAndTax,
  getWebsiteSettings,
  validateAndPriceCart,
} from '../services/storeHelpers.ts';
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

checkoutRouter.post(
  '/orders/whatsapp',
  optionalCustomer,
  rateLimit({ windowMs: 60_000, max: 15, keyPrefix: 'wa-order' }),
  async (req: RequestWithAuth, res) => {
    try {
      const payload = validateCheckoutPayload(req.body);
      const settings = await getWebsiteSettings();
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
        // Re-verify stock inside transaction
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

      res.status(201).json({
        orderReference,
        orderId,
        totalCents: pricing.totalCents,
        whatsappConfigured: Boolean(digits),
        whatsappUrl,
        whatsappMessage: message,
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to create WhatsApp order' });
    }
  }
);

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
      return; // Idempotent exit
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
