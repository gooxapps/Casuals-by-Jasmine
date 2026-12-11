import crypto from 'node:crypto';

export type SquareEnvironment = 'sandbox' | 'production';

export interface SquareResolvedCreds {
  environment: SquareEnvironment;
  accessToken: string;
  applicationId?: string;
  locationId?: string;
  webhookSignatureKey?: string;
}

export interface SquareServerStatus {
  configured: boolean;
  environment: SquareEnvironment;
  applicationIdSet: boolean;
  locationIdSet: boolean;
  accessTokenSet: boolean;
  webhookKeySet: boolean;
  apiBaseUrl: string;
}

export interface SquareLocationCheck {
  checked: boolean;
  cadEligible: boolean;
  autoDetected: boolean;
  locationId: string | null;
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

export function getSquareEnvironment(rawEnv?: string): SquareEnvironment {
  const raw = String(rawEnv || process.env.SQUARE_ENVIRONMENT || 'production').trim().toLowerCase();
  return raw === 'sandbox' ? 'sandbox' : 'production';
}

export function getSquareApiBaseUrl(environment: SquareEnvironment): string {
  return environment === 'production'
    ? 'https://connect.squareup.com'
    : 'https://connect.squareupsandbox.com';
}

export function getSquareServerConfig() {
  const environment = getSquareEnvironment();
  const accessToken = String(process.env.SQUARE_ACCESS_TOKEN || '').trim();
  const applicationId = String(process.env.SQUARE_APPLICATION_ID || '').trim();
  const locationId = String(process.env.SQUARE_LOCATION_ID || '').trim();
  const webhookSignatureKey = String(process.env.SQUARE_WEBHOOK_SIGNATURE_KEY || '').trim();
  const webhookNotificationUrl = String(process.env.SQUARE_WEBHOOK_NOTIFICATION_URL || '').trim();
  const apiBaseUrl = getSquareApiBaseUrl(environment);
  const configured = Boolean(accessToken);

  return {
    environment,
    accessToken,
    applicationId,
    locationId,
    webhookSignatureKey,
    webhookNotificationUrl,
    apiBaseUrl,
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
  };
}

function evaluateSquareLocation(loc: any, autoDetected: boolean): SquareLocationCheck {
  const country = String(loc?.country || '').toUpperCase();
  const currency = String(loc?.currency || '').toUpperCase();
  const status = String(loc?.status || '').toUpperCase();
  const capabilities: string[] = Array.isArray(loc?.capabilities) ? loc.capabilities : [];
  const hasProcessing = capabilities.length === 0 || capabilities.includes('CREDIT_CARD_PROCESSING');
  const cadEligible = status === 'ACTIVE' && currency === 'CAD' && hasProcessing;
  const locId = String(loc?.id || '') || null;
  const locName = loc?.name ? String(loc.name) : null;

  return {
    checked: true,
    cadEligible,
    autoDetected,
    locationId: locId,
    country: country || null,
    currency: currency || null,
    status: status || null,
    locationName: locName,
    ...(cadEligible
      ? {}
      : {
          error: `Square location (${locName || locId || 'unknown'}) is status=${status || 'UNKNOWN'}, currency=${currency || 'UNKNOWN'}. Active CAD location required.`,
        }),
  };
}

export async function verifySquareLocationCad(
  forceRefresh = false,
  overrides?: { applicationId?: string; locationId?: string; environment?: string; accessToken?: string }
): Promise<SquareLocationCheck> {
  const baseCfg = getSquareServerConfig();
  const environment = getSquareEnvironment(overrides?.environment || baseCfg.environment);
  const locationId = (overrides?.locationId ?? baseCfg.locationId ?? '').trim();
  const accessToken = (overrides?.accessToken ?? baseCfg.accessToken ?? '').trim();
  const apiBaseUrl = getSquareApiBaseUrl(environment);

  if (!accessToken) {
    return {
      checked: false,
      cadEligible: false,
      autoDetected: false,
      locationId: locationId || null,
      country: null,
      currency: null,
      status: null,
      locationName: null,
      error: 'Square Access Token is required to connect to Square.',
    };
  }

  const tokenDigest = crypto.createHash('sha256').update(accessToken).digest('hex').slice(0, 12);
  const cacheKey = `${environment}:${locationId || 'AUTO'}:${tokenDigest}`;
  if (
    !forceRefresh &&
    cachedLocationCheck &&
    cachedLocationCheck.cacheKey === cacheKey &&
    cachedLocationCheck.expiresAt > Date.now()
  ) {
    return cachedLocationCheck.result;
  }

  try {
    if (locationId) {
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
          autoDetected: false,
          locationId,
          country: null,
          currency: null,
          status: null,
          locationName: null,
          error: msg,
        };
        cachedLocationCheck = { cacheKey, expiresAt: Date.now() + 20_000, result };
        return result;
      }

      const result = evaluateSquareLocation(data.location, false);
      cachedLocationCheck = { cacheKey, expiresAt: Date.now() + 120_000, result };
      return result;
    }

    // Location ID omitted -> auto-detect active CAD location via GET /v2/locations
    const resp = await fetch(`${apiBaseUrl}/v2/locations`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Square-Version': SQUARE_API_VERSION,
        Accept: 'application/json',
      },
    });
    const data = (await resp.json()) as any;
    if (!resp.ok || !Array.isArray(data?.locations)) {
      const msg = data?.errors?.[0]?.detail || 'Unable to fetch Square locations from Square API.';
      const result: SquareLocationCheck = {
        checked: true,
        cadEligible: false,
        autoDetected: true,
        locationId: null,
        country: null,
        currency: null,
        status: null,
        locationName: null,
        error: msg,
      };
      cachedLocationCheck = { cacheKey, expiresAt: Date.now() + 20_000, result };
      return result;
    }

    const locations: any[] = data.locations;
    if (locations.length === 0) {
      const result: SquareLocationCheck = {
        checked: true,
        cadEligible: false,
        autoDetected: true,
        locationId: null,
        country: null,
        currency: null,
        status: null,
        locationName: null,
        error: 'No Square locations found for this account.',
      };
      cachedLocationCheck = { cacheKey, expiresAt: Date.now() + 30_000, result };
      return result;
    }

    const preferred =
      locations.find((loc) => {
        const status = String(loc?.status || '').toUpperCase();
        const currency = String(loc?.currency || '').toUpperCase();
        const caps: string[] = Array.isArray(loc?.capabilities) ? loc.capabilities : [];
        return status === 'ACTIVE' && currency === 'CAD' && (caps.length === 0 || caps.includes('CREDIT_CARD_PROCESSING'));
      }) ||
      locations.find(
        (loc) =>
          String(loc?.status || '').toUpperCase() === 'ACTIVE' &&
          String(loc?.currency || '').toUpperCase() === 'CAD'
      ) ||
      locations.find((loc) => String(loc?.status || '').toUpperCase() === 'ACTIVE') ||
      locations[0];

    const result = evaluateSquareLocation(preferred, true);
    cachedLocationCheck = { cacheKey, expiresAt: Date.now() + 120_000, result };
    return result;
  } catch (err: any) {
    return {
      checked: false,
      cadEligible: false,
      autoDetected: !locationId,
      locationId: locationId || null,
      country: null,
      currency: null,
      status: null,
      locationName: null,
      error: err?.message || 'Network error while verifying Square connection.',
    };
  }
}

export async function resolveActiveSquareLocationId(creds: {
  environment: SquareEnvironment;
  accessToken: string;
  locationId?: string;
}): Promise<{ ok: boolean; locationId: string; locationName: string | null; autoDetected: boolean; error?: string }> {
  const explicit = String(creds.locationId || '').trim();
  if (explicit) {
    return {
      ok: true,
      locationId: explicit,
      locationName: null,
      autoDetected: false,
    };
  }

  const check = await verifySquareLocationCad(false, {
    environment: creds.environment,
    accessToken: creds.accessToken,
    locationId: '',
  });
  if (!check.cadEligible || !check.locationId) {
    return {
      ok: false,
      locationId: '',
      locationName: check.locationName,
      autoDetected: true,
      error: check.error || 'No active CAD Square location found.',
    };
  }
  return {
    ok: true,
    locationId: check.locationId,
    locationName: check.locationName,
    autoDetected: true,
  };
}

export async function createSquarePaymentLink(params: {
  environment: SquareEnvironment;
  accessToken: string;
  locationId: string;
  idempotencyKey: string;
  amountCents: number;
  orderReference: string;
  customerEmail: string;
  redirectUrl: string;
}): Promise<{
  ok: boolean;
  checkoutUrl?: string;
  squarePaymentLinkId?: string;
  squareOrderId?: string;
  errorMessage?: string;
  raw: any;
}> {
  const apiBaseUrl = getSquareApiBaseUrl(params.environment);
  const body = {
    idempotency_key: params.idempotencyKey.slice(0, 192),
    description: `Casuals by Jasmine (CBJ) Order ${params.orderReference}`,
    quick_pay: {
      name: `Casuals by Jasmine Order ${params.orderReference}`,
      price_money: {
        amount: Math.round(params.amountCents),
        currency: 'CAD',
      },
      location_id: params.locationId,
    },
    checkout_options: {
      redirect_url: params.redirectUrl,
      ask_for_shipping_address: false,
    },
    pre_populated_data: {
      buyer_email: params.customerEmail,
    },
    payment_note: `CBJ Order ${params.orderReference}`,
  };

  const resp = await fetch(`${apiBaseUrl}/v2/online-checkout/payment-links`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Square-Version': SQUARE_API_VERSION,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = (await resp.json().catch(() => ({}))) as any;
  const linkObj = data?.payment_link;
  const checkoutUrl = String(linkObj?.url || linkObj?.long_url || '').trim();
  const squarePaymentLinkId = String(linkObj?.id || '').trim();
  const squareOrderId = String(
    linkObj?.order_id || data?.related_resources?.orders?.[0]?.id || ''
  ).trim();

  if (!resp.ok || !checkoutUrl || !squarePaymentLinkId) {
    const firstErr = Array.isArray(data?.errors) ? data.errors[0] : null;
    return {
      ok: false,
      errorMessage: firstErr?.detail || firstErr?.code || 'Unable to create Square payment link.',
      raw: data,
    };
  }

  return {
    ok: true,
    checkoutUrl,
    squarePaymentLinkId,
    squareOrderId: squareOrderId || undefined,
    raw: data,
  };
}

export async function fetchSquareOrder(
  squareOrderId: string,
  creds?: { environment?: SquareEnvironment; accessToken?: string }
): Promise<any | null> {
  const base = getSquareServerConfig();
  const environment = creds?.environment || base.environment;
  const accessToken = String(creds?.accessToken || base.accessToken || '').trim();
  if (!accessToken || !squareOrderId) return null;

  const resp = await fetch(
    `${getSquareApiBaseUrl(environment)}/v2/orders/${encodeURIComponent(squareOrderId)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Square-Version': SQUARE_API_VERSION,
        Accept: 'application/json',
      },
    }
  );
  const data = (await resp.json().catch(() => null)) as any;
  if (!resp.ok || !data?.order) return null;
  return data.order;
}

export async function fetchSquarePaymentLink(
  paymentLinkId: string,
  creds?: { environment?: SquareEnvironment; accessToken?: string }
): Promise<any | null> {
  const base = getSquareServerConfig();
  const environment = creds?.environment || base.environment;
  const accessToken = String(creds?.accessToken || base.accessToken || '').trim();
  if (!accessToken || !paymentLinkId) return null;

  const resp = await fetch(
    `${getSquareApiBaseUrl(environment)}/v2/online-checkout/payment-links/${encodeURIComponent(paymentLinkId)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Square-Version': SQUARE_API_VERSION,
        Accept: 'application/json',
      },
    }
  );
  const data = (await resp.json().catch(() => null)) as any;
  if (!resp.ok || !data?.payment_link) return null;
  return data.payment_link;
}

export async function fetchSquarePayment(
  paymentId: string,
  creds?: { environment?: SquareEnvironment; accessToken?: string }
): Promise<any | null> {
  const base = getSquareServerConfig();
  const environment = creds?.environment || base.environment;
  const accessToken = String(creds?.accessToken || base.accessToken || '').trim();
  if (!accessToken || !paymentId) {
    return null;
  }
  const resp = await fetch(
    `${getSquareApiBaseUrl(environment)}/v2/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Square-Version': SQUARE_API_VERSION,
        Accept: 'application/json',
      },
    }
  );
  const data = (await resp.json().catch(() => null)) as any;
  if (!resp.ok || !data?.payment) {
    return null;
  }
  return data.payment;
}

export function verifySquareWebhookSignature(params: {
  signatureHeader: string;
  notificationUrl: string;
  rawBody: string;
  signatureKey?: string;
}): boolean {
  const key = String(params.signatureKey ?? getSquareServerConfig().webhookSignatureKey ?? '').trim();
  if (!key || !params.signatureHeader) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', key)
    .update(`${params.notificationUrl}${params.rawBody}`, 'utf8')
    .digest('base64');

  const sigBuf = Buffer.from(params.signatureHeader.trim(), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
