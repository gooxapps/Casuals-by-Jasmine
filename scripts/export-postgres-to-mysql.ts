import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { db, dbDialect } from '../server/db/client.ts';
import { initializeDatabase } from '../server/db/seed.ts';

interface TableSpec {
  name: string;
  pkColumn: string;
  duplicateUpdateExpr: string;
  booleanColumns?: string[];
  timestampColumns?: string[];
  excludeSettingsInternal?: boolean;
}

const TABLES: TableSpec[] = [
  {
    name: 'admin_users',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    booleanColumns: ['is_active'],
    timestampColumns: ['last_login_at', 'created_at'],
  },
  {
    name: 'admin_sessions',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    timestampColumns: ['expires_at', 'last_seen_at', 'created_at'],
  },
  {
    name: 'customers',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    booleanColumns: ['is_active'],
    timestampColumns: ['created_at'],
  },
  {
    name: 'customer_addresses',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    booleanColumns: ['is_default'],
    timestampColumns: ['created_at'],
  },
  {
    name: 'collections',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    booleanColumns: ['is_published'],
    timestampColumns: ['created_at'],
  },
  {
    name: 'products',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    booleanColumns: ['is_featured', 'is_best_seller', 'is_gift_eligible', 'is_published'],
    timestampColumns: ['created_at', 'updated_at'],
  },
  {
    name: 'product_images',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
  },
  {
    name: 'product_variants',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    booleanColumns: ['is_active'],
  },
  {
    name: 'collection_products',
    pkColumn: 'collection_id',
    duplicateUpdateExpr: '`collection_id` = VALUES(`collection_id`)',
  },
  {
    name: 'orders',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    timestampColumns: ['created_at', 'updated_at'],
  },
  {
    name: 'order_items',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
  },
  {
    name: 'payments',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    timestampColumns: ['verified_at', 'created_at'],
  },
  {
    name: 'stock_movements',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    timestampColumns: ['created_at'],
  },
  {
    name: 'reviews',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    booleanColumns: ['is_verified_purchase'],
    timestampColumns: ['created_at'],
  },
  {
    name: 'events',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    booleanColumns: ['is_published'],
    timestampColumns: ['created_at'],
  },
  {
    name: 'pages',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    booleanColumns: ['is_published'],
    timestampColumns: ['updated_at'],
  },
  {
    name: 'homepage_sections',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    booleanColumns: ['is_visible'],
    timestampColumns: ['updated_at'],
  },
  {
    name: 'navigation_items',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    booleanColumns: ['is_visible'],
  },
  {
    name: 'website_settings',
    pkColumn: 'key',
    duplicateUpdateExpr: '`key` = VALUES(`key`)',
    timestampColumns: ['updated_at'],
    excludeSettingsInternal: true,
  },
  {
    name: 'media_assets',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    timestampColumns: ['created_at'],
  },
  {
    name: 'newsletter_subscribers',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    booleanColumns: ['consent_given'],
    timestampColumns: ['created_at'],
  },
  {
    name: 'wishlists',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    timestampColumns: ['created_at'],
  },
  {
    name: 'premium_entitlements',
    pkColumn: 'module_key',
    duplicateUpdateExpr: '`module_key` = VALUES(`module_key`)',
    booleanColumns: ['is_unlocked'],
    timestampColumns: ['unlocked_at'],
  },
  {
    name: 'audit_logs',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    timestampColumns: ['created_at'],
  },
  {
    name: 'webhook_events',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    timestampColumns: ['processed_at'],
  },
  {
    name: 'custom_invoices',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    timestampColumns: ['created_at', 'updated_at'],
  },
  {
    name: 'contact_messages',
    pkColumn: 'id',
    duplicateUpdateExpr: '`id` = VALUES(`id`)',
    timestampColumns: ['created_at', 'updated_at'],
  },
];

function escapeMysqlString(str: string): string {
  return (
    "'" +
    str
      .replace(/\\/g, '\\\\')
      .replace(/\0/g, '\\0')
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\x1a/g, '\\Z')
      .replace(/'/g, "\\'") +
    "'"
  );
}

function formatMysqlDatetime(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;
  const d = val instanceof Date ? val : new Date(String(val));
  if (Number.isNaN(d.getTime())) {
    const raw = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      return raw.replace('T', ' ').replace(/Z$/, '').slice(0, 19);
    }
    return null;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(
    d.getUTCHours()
  )}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function formatSqlValue(val: unknown, col: string, spec: TableSpec): string {
  if (val === null || val === undefined) return 'NULL';
  if (spec.booleanColumns?.includes(col)) {
    return val === true || val === 1 || val === '1' || val === 'true' ? '1' : '0';
  }
  if (spec.timestampColumns?.includes(col)) {
    const formatted = formatMysqlDatetime(val);
    return formatted ? escapeMysqlString(formatted) : 'NULL';
  }
  if (typeof val === 'number' || typeof val === 'bigint') {
    return Number.isFinite(Number(val)) ? String(val) : 'NULL';
  }
  if (typeof val === 'boolean') {
    return val ? '1' : '0';
  }
  if (val instanceof Date) {
    const formatted = formatMysqlDatetime(val);
    return formatted ? escapeMysqlString(formatted) : 'NULL';
  }
  if (typeof val === 'object') {
    return escapeMysqlString(JSON.stringify(val));
  }
  return escapeMysqlString(String(val));
}

function sanitizeSettingsRow(row: Record<string, any>): Record<string, any> | null {
  const key = String(row.key || '');
  if (key.startsWith('_internal_') || key.toLowerCase().includes('secret')) {
    return null;
  }
  if (key === 'store_config' && typeof row.value_json === 'string') {
    try {
      const parsed = JSON.parse(row.value_json);
      for (const k of Object.keys(parsed)) {
        const lower = k.toLowerCase();
        if (
          k.startsWith('_internal_') ||
          lower.includes('secret') ||
          lower.includes('access_token') ||
          lower.includes('webhook_signature_key')
        ) {
          delete parsed[k];
        }
      }
      return { ...row, value_json: JSON.stringify(parsed) };
    } catch {
      return row;
    }
  }
  return row;
}

async function runExport() {
  await initializeDatabase();

  const lines: string[] = [
    `-- Casuals by Jasmine (CBJ) — Data Export for MySQL / MariaDB`,
    `-- Source Dialect: ${dbDialect}`,
    `-- Exported At (UTC): ${new Date().toISOString()}`,
    ``,
    `SET NAMES utf8mb4;`,
    `SET FOREIGN_KEY_CHECKS = 0;`,
    ``,
  ];

  let totalRowsExported = 0;

  for (const spec of TABLES) {
    let rows = await db.query<Record<string, any>>(`SELECT * FROM "${spec.name}"`.replace(/"/g, dbDialect === 'postgres' ? '"' : '`'));
    if (spec.excludeSettingsInternal) {
      rows = rows
        .map(sanitizeSettingsRow)
        .filter((r): r is Record<string, any> => r !== null);
    }

    lines.push(`-- Table: \`${spec.name}\` (${rows.length} rows)`);

    if (rows.length === 0) {
      lines.push('');
      continue;
    }

    const columns = Object.keys(rows[0]);
    const colList = columns.map((c) => `\`${c}\``).join(', ');

    for (const row of rows) {
      const values = columns.map((col) => formatSqlValue(row[col], col, spec)).join(', ');
      lines.push(
        `INSERT INTO \`${spec.name}\` (${colList}) VALUES (${values}) ON DUPLICATE KEY UPDATE ${spec.duplicateUpdateExpr};`
      );
      totalRowsExported += 1;
    }

    // Emit ALTER TABLE AUTO_INCREMENT if primary key values are strictly numeric
    const numericIds = rows
      .map((r) => r[spec.pkColumn])
      .filter((v) => typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v)))
      .map((v) => Number(v));
    if (numericIds.length === rows.length && numericIds.length > 0) {
      const maxId = Math.max(...numericIds);
      lines.push(`ALTER TABLE \`${spec.name}\` AUTO_INCREMENT = ${maxId + 1};`);
    }

    lines.push('');
  }

  lines.push(`SET FOREIGN_KEY_CHECKS = 1;`);
  lines.push('');

  const outPath = path.resolve(process.cwd(), 'php-api', 'database', 'seed_export.sql');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, lines.join('\n'), 'utf-8');

  console.log(
    `Exported ${totalRowsExported} rows across ${TABLES.length} tables from ${dbDialect} -> php-api/database/seed_export.sql`
  );
  process.exit(0);
}

runExport().catch((err) => {
  console.error('Export failed:', err);
  process.exit(1);
});
