import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { Pool, type PoolClient } from 'pg';

export type DbDialect = 'postgres' | 'sqlite';

export interface DbRunner {
  dialect: DbDialect;
  query<T = Record<string, any>>(sql: string, params?: any[]): Promise<T[]>;
  queryOne<T = Record<string, any>>(sql: string, params?: any[]): Promise<T | null>;
  execute(sql: string, params?: any[]): Promise<{ changes: number }>;
}

const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
export const dbDialect: DbDialect = connectionString ? 'postgres' : 'sqlite';
const isServerless = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NOW_REGION
);
const require = createRequire(import.meta.url);

let pgPool: Pool | null = null;
let sqliteDb: any = null;

function getPgPool(): Pool {
  if (!pgPool) {
    pgPool = new Pool({
      connectionString,
      ssl:
        connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
          ? false
          : { rejectUnauthorized: false },
      max: isServerless ? 3 : 10,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return pgPool;
}

function getSqliteDb(): any {
  if (!sqliteDb) {
    let DatabaseSyncCtor: any;
    try {
      ({ DatabaseSync: DatabaseSyncCtor } = require('node:sqlite') as { DatabaseSync: any });
    } catch {
      throw new Error(
        'PostgreSQL DATABASE_URL is not configured and node:sqlite is unavailable in this Node runtime.'
      );
    }
    const dataDir = isServerless
      ? path.join(os.tmpdir(), 'cbj-data')
      : path.resolve(process.cwd(), '.data');
    fs.mkdirSync(dataDir, { recursive: true });
    const dbPath = path.join(dataDir, 'cbj.db');

    const openCleanDb = () => {
      const instance = new DatabaseSyncCtor(dbPath);
      instance.exec('PRAGMA quick_check;');
      instance.exec('PRAGMA journal_mode = DELETE;');
      instance.exec('PRAGMA foreign_keys = ON;');
      return instance;
    };

    try {
      sqliteDb = openCleanDb();
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('malformed') || err?.code === 'ERR_SQLITE_ERROR') {
        for (const suffix of ['', '-wal', '-shm', '-journal']) {
          const target = `${dbPath}${suffix}`;
          if (fs.existsSync(target)) {
            fs.rmSync(target, { force: true });
          }
        }
        sqliteDb = openCleanDb();
      } else {
        throw err;
      }
    }
  }
  return sqliteDb;
}

function translateSqlForSqlite(sql: string, params: any[]): { sql: string; params: any[] } {
  const orderedParams: any[] = [];
  const translated = sql
    .replace(/\bNOW\(\)/gi, "CURRENT_TIMESTAMP")
    .replace(/\$(\d+)/g, (_, numStr) => {
      const idx = parseInt(numStr, 10) - 1;
      const val = params[idx];
      if (typeof val === 'boolean') {
        orderedParams.push(val ? 1 : 0);
      } else if (val === undefined) {
        orderedParams.push(null);
      } else {
        orderedParams.push(val);
      }
      return '?';
    });
  return { sql: translated, params: orderedParams };
}

function normalizePgParams(params: any[]): any[] {
  return params.map((v) => (v === undefined ? null : v));
}

function createPgRunner(client: Pool | PoolClient): DbRunner {
  return {
    dialect: 'postgres',
    async query<T = Record<string, any>>(sql: string, params: any[] = []): Promise<T[]> {
      const res = await client.query(sql, normalizePgParams(params));
      return res.rows as T[];
    },
    async queryOne<T = Record<string, any>>(sql: string, params: any[] = []): Promise<T | null> {
      const res = await client.query(sql, normalizePgParams(params));
      return (res.rows[0] as T) ?? null;
    },
    async execute(sql: string, params: any[] = []): Promise<{ changes: number }> {
      const res = await client.query(sql, normalizePgParams(params));
      return { changes: res.rowCount ?? 0 };
    },
  };
}

function createSqliteRunner(db: any): DbRunner {
  return {
    dialect: 'sqlite',
    async query<T = Record<string, any>>(sql: string, params: any[] = []): Promise<T[]> {
      const { sql: qSql, params: qParams } = translateSqlForSqlite(sql, params);
      const stmt = db.prepare(qSql);
      return stmt.all(...qParams) as T[];
    },
    async queryOne<T = Record<string, any>>(sql: string, params: any[] = []): Promise<T | null> {
      const { sql: qSql, params: qParams } = translateSqlForSqlite(sql, params);
      const stmt = db.prepare(qSql);
      const row = stmt.get(...qParams) as T | undefined;
      return row ?? null;
    },
    async execute(sql: string, params: any[] = []): Promise<{ changes: number }> {
      const { sql: qSql, params: qParams } = translateSqlForSqlite(sql, params);
      const stmt = db.prepare(qSql);
      const info = stmt.run(...qParams);
      return { changes: Number(info.changes ?? 0) };
    },
  };
}

export const db: DbRunner = {
  dialect: dbDialect,
  async query<T = Record<string, any>>(sql: string, params: any[] = []): Promise<T[]> {
    if (dbDialect === 'postgres') {
      return createPgRunner(getPgPool()).query<T>(sql, params);
    }
    return createSqliteRunner(getSqliteDb()).query<T>(sql, params);
  },
  async queryOne<T = Record<string, any>>(sql: string, params: any[] = []): Promise<T | null> {
    if (dbDialect === 'postgres') {
      return createPgRunner(getPgPool()).queryOne<T>(sql, params);
    }
    return createSqliteRunner(getSqliteDb()).queryOne<T>(sql, params);
  },
  async execute(sql: string, params: any[] = []): Promise<{ changes: number }> {
    if (dbDialect === 'postgres') {
      return createPgRunner(getPgPool()).execute(sql, params);
    }
    return createSqliteRunner(getSqliteDb()).execute(sql, params);
  },
};

export async function withTransaction<T>(fn: (tx: DbRunner) => Promise<T>): Promise<T> {
  if (dbDialect === 'postgres') {
    const client = await getPgPool().connect();
    try {
      await client.query('BEGIN');
      const result = await fn(createPgRunner(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } else {
    const sqlite = getSqliteDb();
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(createSqliteRunner(sqlite));
      sqlite.exec('COMMIT');
      return result;
    } catch (err) {
      sqlite.exec('ROLLBACK');
      throw err;
    }
  }
}

export async function execRawSchema(sql: string): Promise<void> {
  if (dbDialect === 'postgres') {
    await getPgPool().query(sql);
  } else {
    getSqliteDb().exec(sql);
  }
}

export function asBool(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}
