import 'dotenv/config';
import express, { type Express } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { db, dbDialect } from './db/client.ts';
import { initializeDatabase } from './db/seed.ts';
import { publicRouter } from './routes/public.ts';
import { customerRouter } from './routes/customer.ts';
import { checkoutRouter } from './routes/checkout.ts';
import { adminRouter } from './routes/admin.ts';

let appPromise: Promise<Express> | null = null;

function gzipJsonMiddleware(req: express.Request, res: express.Response, next: express.NextFunction) {
  const accept = String(req.headers['accept-encoding'] || '');
  if (!accept.includes('gzip') || req.headers['x-no-compression']) {
    next();
    return;
  }

  const origJson = res.json.bind(res);
  res.json = ((body: any) => {
    const raw = JSON.stringify(body);
    if (raw.length < 1024 || res.headersSent) {
      return origJson(body);
    }
    try {
      const gz = zlib.gzipSync(raw);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(gz.length));
      return res.send(gz);
    } catch {
      return origJson(body);
    }
  }) as any;

  next();
}

export async function createApiApp(): Promise<Express> {
  await initializeDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.use(gzipJsonMiddleware);
  app.use(
    express.json({
      limit: '10mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );

  // Serve locally uploaded media in non-serverless environments
  const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
  try {
    fs.mkdirSync(uploadsDir, { recursive: true });
    app.use('/uploads', express.static(uploadsDir));
  } catch {
    // Serverless read-only FS uses Vercel Blob URLs
  }

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', database: dbDialect });
  });

  app.use('/api', publicRouter);
  app.use('/api/customer', customerRouter);
  app.use('/api', checkoutRouter);
  app.use('/api/admin', adminRouter);

  app.get('/robots.txt', (req, res) => {
    const base = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', async (req, res) => {
    const base = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const [collections, products, pages] = await Promise.all([
      db.query<{ slug: string }>('SELECT slug FROM collections WHERE is_published = $1', [true]),
      db.query<{ slug: string }>('SELECT slug FROM products WHERE is_published = $1', [true]),
      db.query<{ slug: string }>('SELECT slug FROM pages WHERE is_published = $1', [true]),
    ]);

    const urls = [
      '/',
      '/shop',
      '/collections',
      '/events',
      '/reviews',
      '/about',
      '/contact',
      '/faq',
      ...collections.map((c) => `/collections/${c.slug}`),
      ...products.map((p) => `/products/${p.slug}`),
      ...pages.map((p) => `/pages/${p.slug}`),
    ];

    const escapeXml = (str: string) =>
      str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${escapeXml(`${base}${u}`)}</loc></url>`)
      .join('\n')}\n</urlset>`;

    res.type('application/xml').send(xml);
  });

  app.use((err: any, _req: any, res: any, _next: any) => {
    const status = Number(err?.status || err?.statusCode || 500);
    if (!res.headersSent) {
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: err?.message || 'Internal server error',
      });
    }
  });

  return app;
}

export function getApp(): Promise<Express> {
  if (!appPromise) {
    appPromise = createApiApp().catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}
