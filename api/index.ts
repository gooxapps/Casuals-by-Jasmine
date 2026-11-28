import type { IncomingMessage, ServerResponse } from 'node:http';
import { getApp } from '../server/app.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = await getApp();
    return app(req as any, res as any);
  } catch (err: any) {
    console.error('Vercel API handler error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error: err?.message || 'Application initialization failed. Check database configuration.',
        })
      );
    }
  }
}
