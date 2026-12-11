import crypto from 'node:crypto';

export type SquareEnvironment = 'sandbox' | 'production';

export interface SquareServerStatus {
  configured: boolean;
  environment: SquareEnvironment;
  applicationIdSet: boolean;
  locationIdSet: boolean;
  accessTokenSet: boolean;
  webhookKeySet: boolean;
  apiBaseUrl: string;
  sdkUrl: string;
}

export interface SquareLocationCheck {
  checked: boolean;
  cadEligible: boolean;
  country: string | null;
  currency: string | null;
  status: string | null;
  locationName: string | null;
  error?: string;
}

const SQUARE_API_VERSION = '2025-10-16';

let cachedLocationCheck: {
  cacheKey: string;
  expiresAt: number;
  result: SquareLocationCheck;
} | null = null;

export function getSquareEnvironment(): SquareEnvironment {
  const raw = String(process.env.SQUARE_ENVIRONMENT || 'production').trim().toLowerCase();
  return raw === 'production' ? 'production' : 'sandbox';
}

export function getSquareServerConfig() {
  const environment = getSquareEnvironment();
  const accessToken = String(process.env.SQUARE_ACCESS_TOKEN || '').trim();
  const applicationId = String(process.env.SQUARE_APPLICATION_ID || '').trim();
  const locationId = String(process.env.SQUARE_LOCATION_ID || 'L9YE0DK6Q2NRS').trim();
  const webhookSignatureKey = String(process.env.SQUARE_WEBHOOK_SIGNATURE_KEY || '').trim();
  const webhookNotificationUrl = String(process.env.SQUARE_WEBHOOK_NOTIFICATION_URL || '').trim();

  const apiBaseUrl =
    environment === 'production'
      ? 'https://connect.squareup.com'
      : 'https://connect.squareupsandbox.com';

  const sdkUrl =
    environment === 'production'
      ? 'https://web.squarecdn.com/v1/square.js'
      : 'https://sandbox.web.squarecdn.com/v1/square.js';

  const configured = Boolean(accessToken && applicationId && locationId);

  return {
    environment,
    accessToken,
    applicationId,
    locationId,
    webhookSignatureKey,
    webhookNotificationUrl,
    apiBaseUrl,
    sdkUrl,
    configured,
  };
}

export function getSquareServerStatus(): SquareServerStatus {
  const cfg = getSquareServerConfig();
  return {
    configured: cfg.configured,
    environment: cfg.environment,
    applicationIdSet: Boolean(cfg.applicationId),
    locationIdSet: Boolean(cfg.locationId),
    accessTokenSet: Boolean(cfg.accessToken),
    webhookKeySet: Boolean(cfg.webhookSignatureKey),
    apiBaseUrl: cfg.apiBaseUrl,
    sdkUrl: cfg.sdkUrl,
  };
}

export async function verifySquareLocationCad(
  forceRefresh = false,
  overrides?: { applicationId?: string; locationId?: string; environment?: string; accessToken?: string }
): Promise<SquareLocationCheck> {
  const baseCfg = getSquareServerConfig();
  const environment: SquareEnvironment =
    (overrides?.environment || baseCfg.environment).toLowerCase() === 'production'
      ? 'production'
      : 'sandbox';
  const applicationId = (overrides?.applicationId ?? baseCfg.applicationId ?? '').trim();
  const locationId = (overrides?.locationId ?? baseCfg.locationId ?? '').trim();
  const accessToken = (overrides?.accessToken ?? baseCfg.accessToken ?? '').trim();
  const apiBaseUrl =
    environment === 'production'
      ? 'https://connect.squareup.com'
      : 'https://connect.squareupsandbox.com';

  if (!accessToken || !applicationId || !locationId) {
    return {
      checked: false,
      cadEligible: false,
      country: null,
      currency: null,
      status: null,
      locationName: null,
      error: 'Square credentials are not fully configured (SQUARE_ACCESS_TOKEN, Application ID, and Location ID are required).',
    };
  }

  const tokenDigest = crypto.createHash('sha256').update(accessToken).digest('hex').slice(0, 12);
  const cacheKey = `${environment}:${locationId}:${tokenDigest}`;
  if (!forceRefresh && cachedLocationCheck && cachedLocationCheck.cacheKey === cacheKey && cachedLocationCheck.expiresAt > Date.now()) {
    return cachedLocationCheck.result;
  }

  try {
    const resp = await fetch(`${apiBaseUrl}/v2/locations/${encodeURIComponent(locationId)}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Square-Version': SQUARE_API_VERSION,
        Accept: 'application/json',
      },
    });
    const data = (await resp.json()) as any;
    if (!resp.ok || !data?.location) {
      const msg = data?.errors?.[0]?.detail || 'Unable to verify Square location with Square API.';
      const result: SquareLocationCheck = {
        checked: true,
        cadEligible: false,
        country: null,
        currency: null,
        status: null,
        locationName: null,
        error: msg,
      };
      cachedLocationCheck = { cacheKey, expiresAt: Date.now() + 30_000, result };
      return result;
    }

    const loc = data.location;
    const country = String(loc.country || '').toUpperCase();
    const currency = String(loc.currency || '').toUpperCase();
    const status = String(loc.status || '').toUpperCase();
    const capabilities: string[] = Array.isArray(loc.capabilities) ? loc.capabilities : [];
    const hasProcessing = capabilities.length === 0 || capabilities.includes('CREDIT_CARD_PROCESSING');
    const cadEligible = status === 'ACTIVE' && currency === 'CAD' && hasProcessing;

    const result: SquareLocationCheck = {
      checked: true,
      cadEligible,
      country: country || null,
      currency: currency || null,
      status: status || null,
      locationName: loc.name || null,
      ...(cadEligible
        ? {}
        : {
            error: `Square location (${loc.name || locationId}) is status=${status}, currency=${currency}. Active CAD location required.`,
          }),
    };
    cachedLocationCheck = { cacheKey, expiresAt: Date.now() + 120_000, result };
    return result;
  } catch (err: any) {
    return {
      checked: false,
      cadEligible: false,
      country: null,
      currency: null,
      status: null,
      locationName: null,
      error: err?.message || 'Network error while verifying Square location.',
    };
  }
}

export async function createSquarePayment(params: {
  sourceId: string;
  idempotencyKey: string;
  amountCents: number;
  orderReference: string;
  customerEmail: string;
  verificationToken?: string;
}): Promise<{ ok: boolean; payment: any; errorMessage?: string; raw: any }> {
  const cfg = getSquareServerConfig();
  if (!cfg.configured) {
    throw new Error('Square credentials are not configured on the server.');
  }

  const body: Record<string, any> = {
    idempotency_key: params.idempotencyKey.slice(0, 45),
    source_id: params.sourceId,
    amount_money: {
      amount: params.amountCents,
      currency: 'CAD',
    },
    location_id: cfg.locationId,
    reference_id: params.orderReference.slice(0, 40),
    note: `Casuals by Jasmine (CBJ) Order ${params.orderReference}`,
    buyer_email_address: params.customerEmail,
    autocomplete: true,
  };

  if (params.verificationToken) {
    body.verification_token = params.verificationToken;
  }

  const resp = await fetch(`${cfg.apiBaseUrl}/v2/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.accessToken}`,
      'Square-Version': SQUARE_API_VERSION,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = (await resp.json()) as any;
  if (!resp.ok || !data?.payment) {
    const firstErr = Array.isArray(data?.errors) ? data.errors[0] : null;
    return {
      ok: false,
      payment: data?.payment || null,
      errorMessage: firstErr?.detail || firstErr?.code || 'Square payment was declined.',
      raw: data,
    };
  }

  return {
    ok: true,
    payment: data.payment,
    raw: data,
  };
}

export async function fetchSquarePayment(paymentId: string): Promise<any | null> {
  const cfg = getSquareServerConfig();
  if (!cfg.configured) {
    throw new Error('Square credentials are not configured on the server.');
  }
  const resp = await fetch(`${cfg.apiBaseUrl}/v2/payments/${encodeURIComponent(paymentId)}`, {
    headers: {
      Authorization: `Bearer ${cfg.accessToken}`,
      'Square-Version': SQUARE_API_VERSION,
      Accept: 'application/json',
    },
  });
  const data = (await resp.json()) as any;
  if (!resp.ok || !data?.payment) {
    return null;
  }
  return data.payment;
}

export async function fetchSquareRefund(refundId: string): Promise<any | null> {
  const cfg = getSquareServerConfig();
  if (!cfg.configured) {
    throw new Error('Square credentials are not configured on the server.');
  }
  const resp = await fetch(`${cfg.apiBaseUrl}/v2/refunds/${encodeURIComponent(refundId)}`, {
    headers: {
      Authorization: `Bearer ${cfg.accessToken}`,
      'Square-Version': SQUARE_API_VERSION,
      Accept: 'application/json',
    },
  });
  const data = (await resp.json()) as any;
  if (!resp.ok || !data?.refund) {
    return null;
  }
  return data.refund;
}

export function verifySquareWebhookSignature(params: {
  signatureHeader: string;
  notificationUrl: string;
  rawBody: string;
}): boolean {
  const { webhookSignatureKey } = getSquareServerConfig();
  if (!webhookSignatureKey || !params.signatureHeader) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', webhookSignatureKey)
    .update(`${params.notificationUrl}${params.rawBody}`, 'utf8')
    .digest('base64');

  const sigBuf = Buffer.from(params.signatureHeader.trim(), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
