import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { asBool, db } from './db/client.ts';
import type { AdminRole } from '../src/types/store.ts';

const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || RUNTIME_FALLBACK_SECRET;
}

export interface TokenPayload {
  sub: string;
  email: string;
  scope: 'admin' | 'customer';
  role?: AdminRole;
  exp: number;
}

export function signAuthToken(payload: Omit<TokenPayload, 'exp'>, ttlSeconds: number): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as TokenPayload;
    if (!parsed.sub || !parsed.scope || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim() || null;
}

export const ADMIN_SESSION_COOKIE = 'cbj_admin_session';
export const ADMIN_SESSION_TTL_SECONDS = 365 * 24 * 60 * 60; // 1 year persistent session

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const cookies: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function isHttpsRequest(req?: Request): boolean {
  if (!req) return Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return (
    Boolean(req.secure) ||
    forwardedProto.includes('https') ||
    Boolean(process.env.VERCEL)
  );
}

export function setAdminSessionCookie(res: Response, token: string, req?: Request): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${ADMIN_SESSION_TTL_SECONDS}`,
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearAdminSessionCookie(res: Response, req?: Request): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${ADMIN_SESSION_COOKIE}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export async function createAdminSessionRecord(adminId: string): Promise<string> {
  const token = `cbj_adm_${crypto.randomBytes(32).toString('hex')}`;
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_SECONDS * 1000).toISOString();
  await db.execute(
    `INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at, last_seen_at)
     VALUES ($1, $2, $3, $4, NOW())`,
    [`asess_${crypto.randomUUID()}`, adminId, tokenHash, expiresAt]
  );
  return token;
}

export async function revokeAdminSessionToken(token: string | null | undefined): Promise<void> {
  if (!token) return;
  try {
    await db.execute('DELETE FROM admin_sessions WHERE token_hash = $1', [hashSessionToken(token)]);
  } catch {
    // ignore cleanup failures
  }
}

export function extractAdminTokenFromRequest(
  req: Request
): { token: string; source: 'bearer' | 'cookie' } | null {
  const bearer = extractBearerToken(req);
  if (bearer && bearer !== 'null' && bearer !== 'undefined') {
    return { token: bearer, source: 'bearer' };
  }
  const cookies = parseCookies(req);
  const cookieToken = cookies[ADMIN_SESSION_COOKIE];
  if (cookieToken && cookieToken !== 'null' && cookieToken !== 'undefined') {
    return { token: cookieToken, source: 'cookie' };
  }
  return null;
}

function isSafeCookieMutation(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (String(req.headers['x-requested-with'] || '') === 'XMLHttpRequest') {
    return true;
  }
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const origin = String(req.headers.origin || '');
  if (origin && hostHeader) {
    try {
      return new URL(origin).host === hostHeader;
    } catch {
      return false;
    }
  }
  const referer = String(req.headers.referer || '');
  if (referer && hostHeader) {
    try {
      return new URL(referer).host === hostHeader;
    } catch {
      return false;
    }
  }
  return false;
}

export interface AuthenticatedAdmin {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
}

export interface AuthenticatedCustomer {
  id: string;
  email: string;
  full_name: string;
  phone: string;
}

export interface RequestWithAuth extends Request {
  adminUser?: AuthenticatedAdmin;
  customerUser?: AuthenticatedCustomer;
}

export async function resolveAdminFromRequest(
  req: Request
): Promise<{ admin: AuthenticatedAdmin; token: string; source: 'bearer' | 'cookie' } | null> {
  const extracted = extractAdminTokenFromRequest(req);
  if (!extracted) return null;

  const { token, source } = extracted;

  if (token.startsWith('cbj_adm_')) {
    const tokenHash = hashSessionToken(token);
    const sessionRow = await db.queryOne<{
      session_id: string;
      expires_at: string | Date;
      last_seen_at: string | Date;
      id: string;
      email: string;
      name: string;
      role: AdminRole;
      is_active: any;
    }>(
      `SELECT s.id as session_id, s.expires_at, s.last_seen_at,
              u.id, u.email, u.name, u.role, u.is_active
       FROM admin_sessions s
       JOIN admin_users u ON u.id = s.admin_id
       WHERE s.token_hash = $1`,
      [tokenHash]
    );

    if (!sessionRow) return null;

    const expMs = Date.parse(String(sessionRow.expires_at));
    if (Number.isNaN(expMs) || expMs <= Date.now()) {
      await db.execute('DELETE FROM admin_sessions WHERE id = $1', [sessionRow.session_id]).catch(() => {});
      return null;
    }

    if (!asBool(sessionRow.is_active)) {
      return null;
    }

    // Sliding refresh of last_seen_at at most once per hour
    const lastSeenMs = Date.parse(String(sessionRow.last_seen_at || ''));
    if (Number.isNaN(lastSeenMs) || Date.now() - lastSeenMs > 3600_000) {
      const nextExpiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_SECONDS * 1000).toISOString();
      await db
        .execute('UPDATE admin_sessions SET last_seen_at = NOW(), expires_at = $1 WHERE id = $2', [
          nextExpiresAt,
          sessionRow.session_id,
        ])
        .catch(() => {});
    }

    return {
      token,
      source,
      admin: {
        id: sessionRow.id,
        email: sessionRow.email,
        name: sessionRow.name,
        role: sessionRow.role,
      },
    };
  }

  // Fallback compatibility for signed HMAC tokens
  const payload = verifyAuthToken(token);
  if (!payload || payload.scope !== 'admin') return null;

  const row = await db.queryOne<{
    id: string;
    email: string;
    name: string;
    role: AdminRole;
    is_active: any;
  }>('SELECT id, email, name, role, is_active FROM admin_users WHERE id = $1', [payload.sub]);

  if (!row || !asBool(row.is_active)) return null;

  return {
    token,
    source,
    admin: {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
    },
  };
}

export async function optionalCustomer(
  req: RequestWithAuth,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (token) {
    const payload = verifyAuthToken(token);
    if (payload && payload.scope === 'customer') {
      const row = await db.queryOne<{
        id: string;
        email: string;
        full_name: string;
        phone: string;
        is_active: any;
      }>('SELECT id, email, full_name, phone, is_active FROM customers WHERE id = $1', [
        payload.sub,
      ]);
      if (row && asBool(row.is_active)) {
        req.customerUser = {
          id: row.id,
          email: row.email,
          full_name: row.full_name,
          phone: row.phone,
        };
      }
    }
  }
  next();
}

export async function requireCustomer(
  req: RequestWithAuth,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const payload = verifyAuthToken(token);
  if (!payload || payload.scope !== 'customer') {
    res.status(401).json({ error: 'Invalid or expired customer session' });
    return;
  }
  const row = await db.queryOne<{
    id: string;
    email: string;
    full_name: string;
    phone: string;
    is_active: any;
  }>('SELECT id, email, full_name, phone, is_active FROM customers WHERE id = $1', [
    payload.sub,
  ]);
  if (!row || !asBool(row.is_active)) {
    res.status(403).json({ error: 'Account is disabled or unavailable' });
    return;
  }
  req.customerUser = {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    phone: row.phone,
  };
  next();
}

export function requireAdmin(allowedRoles?: AdminRole[]) {
  return async (req: RequestWithAuth, res: Response, next: NextFunction): Promise<void> => {
    const resolved = await resolveAdminFromRequest(req);
    if (!resolved) {
      res.status(401).json({ error: 'Admin authentication required' });
      return;
    }
    if (resolved.source === 'cookie' && !isSafeCookieMutation(req)) {
      res.status(403).json({ error: 'Cross-site request blocked for security.' });
      return;
    }
    if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(resolved.admin.role)) {
      res.status(403).json({ error: `Requires role: ${allowedRoles.join(' or ')}` });
      return;
    }
    req.adminUser = resolved.admin;
    next();
  };
}

// In-memory rate limiter for auth, checkout, and sensitive endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(options: { windowMs: number; max: number; keyPrefix: string }) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.headers['x-forwarded-for']?.toString() || 'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const entry = rateBuckets.get(key);
    if (!entry || entry.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    if (entry.count >= options.max) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    entry.count += 1;
    next();
  };
}

export async function recordAuditLog(params: {
  actorType: 'admin' | 'customer' | 'system' | 'webhook';
  actorId: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details?: Record<string, any>;
  ipAddress?: string;
}): Promise<void> {
  await db.execute(
    `INSERT INTO audit_logs (id, actor_type, actor_id, actor_email, action, resource_type, resource_id, details_json, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      `aud_${crypto.randomUUID()}`,
      params.actorType,
      params.actorId,
      params.actorEmail,
      params.action,
      params.resourceType,
      params.resourceId,
      JSON.stringify(params.details || {}),
      params.ipAddress || '',
    ]
  );
}
