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
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Admin authentication required' });
      return;
    }
    const payload = verifyAuthToken(token);
    if (!payload || payload.scope !== 'admin') {
      res.status(401).json({ error: 'Invalid or expired admin session' });
      return;
    }
    const row = await db.queryOne<{
      id: string;
      email: string;
      name: string;
      role: AdminRole;
      is_active: any;
    }>('SELECT id, email, name, role, is_active FROM admin_users WHERE id = $1', [payload.sub]);

    if (!row || !asBool(row.is_active)) {
      res.status(403).json({ error: 'Admin account is disabled or unauthorized' });
      return;
    }
    if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(row.role)) {
      res.status(403).json({ error: `Requires role: ${allowedRoles.join(' or ')}` });
      return;
    }
    req.adminUser = {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
    };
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
