import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, dbDialect, execRawSchema } from './client.ts';
import type { WebsiteSettings } from '../../src/types/store.ts';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customer_addresses (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Home',
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT 'CA',
  province_state TEXT NOT NULL,
  city TEXT NOT NULL,
  address_line TEXT NOT NULL,
  postal_code TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS collections (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  is_published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  sku TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL,
  compare_at_cents INTEGER,
  is_featured INTEGER NOT NULL DEFAULT 0,
  is_best_seller INTEGER NOT NULL DEFAULT 0,
  is_gift_eligible INTEGER NOT NULL DEFAULT 0,
  is_published INTEGER NOT NULL DEFAULT 1,
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS product_images (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku TEXT UNIQUE NOT NULL,
  size TEXT NOT NULL,
  color TEXT NOT NULL,
  color_hex TEXT NOT NULL DEFAULT '#111111',
  price_override_cents INTEGER,
  stock_quantity INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 3,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS collection_products (
  collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  display_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, product_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_reference TEXT UNIQUE NOT NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  country TEXT NOT NULL,
  province_state TEXT NOT NULL,
  city TEXT NOT NULL,
  address_line TEXT NOT NULL,
  postal_code TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'CAD',
  subtotal_cents INTEGER NOT NULL,
  shipping_cents INTEGER NOT NULL DEFAULT 0,
  tax_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  shipping_method_name TEXT NOT NULL DEFAULT '',
  order_channel TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL,
  order_status TEXT NOT NULL,
  square_payment_link_id TEXT,
  square_order_id TEXT,
  internal_notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id),
  variant_id TEXT NOT NULL REFERENCES product_variants(id),
  product_name TEXT NOT NULL,
  sku TEXT NOT NULL,
  size TEXT NOT NULL,
  color TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price_cents INTEGER NOT NULL,
  line_total_cents INTEGER NOT NULL,
  image_url TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  transaction_reference TEXT UNIQUE NOT NULL,
  provider_transaction_id TEXT,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'CAD',
  status TEXT NOT NULL,
  raw_payload TEXT NOT NULL DEFAULT '{}',
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  previous_stock INTEGER NOT NULL,
  new_stock INTEGER NOT NULL,
  reason TEXT NOT NULL,
  reference_id TEXT,
  actor_admin_id TEXT REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  rating INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  is_verified_purchase INTEGER NOT NULL DEFAULT 0,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  event_date TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  cover_image TEXT NOT NULL DEFAULT '',
  registration_url TEXT NOT NULL DEFAULT '',
  is_published INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS pages (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  is_published INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS homepage_sections (
  id TEXT PRIMARY KEY,
  section_key TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  is_visible INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  config_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS navigation_items (
  id TEXT PRIMARY KEY,
  location TEXT NOT NULL,
  label TEXT NOT NULL,
  url TEXT NOT NULL,
  parent_id TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_visible INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS website_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  url TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  alt_text TEXT NOT NULL DEFAULT '',
  folder TEXT NOT NULL DEFAULT 'general',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  consent_given INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS wishlists (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (customer_id, product_id)
);

CREATE TABLE IF NOT EXISTS premium_entitlements (
  module_key TEXT PRIMARY KEY,
  module_name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_unlocked INTEGER NOT NULL DEFAULT 0,
  unlocked_by TEXT,
  unlocked_at TEXT,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  ip_address TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_id TEXT UNIQUE NOT NULL,
  payload_hash TEXT NOT NULL,
  processed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS custom_invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT 'CA',
  province_state TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  address_line TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'CAD',
  items_json TEXT NOT NULL DEFAULT '[]',
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  shipping_cents INTEGER NOT NULL DEFAULT 0,
  tax_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'Pending',
  due_date TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_by_admin_id TEXT REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  reference_code TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  order_reference TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  admin_notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`;

export const DEFAULT_SETTINGS: WebsiteSettings = {
  store_name: 'Casuals by Jasmine',
  short_name: 'CBJ',
  tagline: 'Elegance. Confidence. Comfort.',
  logo_url: '/assets/aistudio/image_55b8d6d3.png',
  favicon_url: '/assets/aistudio/image_55b8d6d3.png',
  primary_color: '#D4145A',
  secondary_color: '#111111',
  soft_pink_color: '#FFF1F6',
  currency: 'CAD',
  store_available: true,
  contact_email: '',
  contact_phone: '',
  whatsapp_number: '',
  whatsapp_intro_message: 'Hello Casuals by Jasmine! I would like to inquire about an outfit.',
  business_address: 'Canada',
  social_instagram: '',
  social_facebook: '',
  social_tiktok: '',
  social_youtube: '',
  announcement_enabled: true,
  announcement_text: 'Free Shipping Across Canada & USA | Elegant African Fashion. Timeless Style.',
  announcement_link: '/shop',
  announcement_bg: '#D4145A',
  announcement_text_color: '#FFFFFF',
  shipping_zones: [
    {
      id: 'sz_ca_door_to_door',
      country: 'CA',
      country_name: 'Canada',
      method_name: 'Door-to-Door Home Delivery',
      description: 'Direct doorstep courier delivery to your home or office across Canada',
      rate_cents: 1500,
      free_threshold_cents: 15000,
      estimated_delivery: '3-5 Business Days',
      is_active: true,
    },
    {
      id: 'sz_ca_same_day',
      country: 'CA',
      country_name: 'Canada',
      method_name: 'Same-Day / Next-Day Door-to-Door',
      description: 'Priority local door-to-door hand delivery for Greater Toronto & nearby areas',
      rate_cents: 2200,
      free_threshold_cents: 25000,
      estimated_delivery: '1-2 Business Days',
      is_active: true,
    },
    {
      id: 'sz_ca_express',
      country: 'CA',
      country_name: 'Canada',
      method_name: 'Express Courier Delivery',
      description: 'Priority tracked air courier straight to your door across Canada',
      rate_cents: 2800,
      free_threshold_cents: 30000,
      estimated_delivery: '1-2 Business Days',
      is_active: true,
    },
    {
      id: 'sz_ca_standard',
      country: 'CA',
      country_name: 'Canada',
      method_name: 'Standard Tracked Parcel',
      description: 'Affordable tracked ground shipping to your address or parcel locker',
      rate_cents: 1200,
      free_threshold_cents: 14000,
      estimated_delivery: '5-7 Business Days',
      is_active: true,
    },
    {
      id: 'sz_ca_pickup',
      country: 'CA',
      country_name: 'Canada',
      method_name: 'Local Pickup (Boutique Pickup)',
      description: 'Collect your order directly from Casuals by Jasmine (pickup time confirmed after checkout)',
      rate_cents: 0,
      free_threshold_cents: null,
      estimated_delivery: 'Ready in 24 Hours',
      is_active: true,
    },
    {
      id: 'sz_us_door_to_door',
      country: 'US',
      country_name: 'United States',
      method_name: 'Door-to-Door Home Delivery (USA)',
      description: 'Cross-border tracked courier straight to your US doorstep',
      rate_cents: 2500,
      free_threshold_cents: 25000,
      estimated_delivery: '4-7 Business Days',
      is_active: true,
    },
    {
      id: 'sz_us_express',
      country: 'US',
      country_name: 'United States',
      method_name: 'Express Courier Delivery (USA)',
      description: 'Fast tracked air shipping to your door across the United States',
      rate_cents: 4000,
      free_threshold_cents: 40000,
      estimated_delivery: '2-3 Business Days',
      is_active: true,
    },
    {
      id: 'sz_us_standard',
      country: 'US',
      country_name: 'United States',
      method_name: 'Standard Tracked Parcel (USA)',
      description: 'Reliable economy tracked shipping across the United States',
      rate_cents: 2000,
      free_threshold_cents: 22000,
      estimated_delivery: '6-10 Business Days',
      is_active: true,
    },
  ],
  tax_rules: [
    {
      id: 'tr_ca_gst_hst',
      country: 'CA',
      region_code: '*',
      region_name: 'All Canadian Provinces',
      rate_basis_points: 500,
      label: 'GST / HST',
      is_active: true,
    },
  ],
  flutterwave_enabled: false,
  flutterwave_cad_verified: process.env.FLUTTERWAVE_CAD_VERIFIED === 'true',
  flutterwave_public_key: process.env.FLUTTERWAVE_PUBLIC_KEY || '',
  square_enabled: true,
  square_application_id: process.env.SQUARE_APPLICATION_ID || 'sq0idp-u3VOYXwaRzvERP4uTb7LZA',
  square_location_id: process.env.SQUARE_LOCATION_ID || '',
  square_environment: process.env.SQUARE_ENVIRONMENT || 'production',
  bank_transfer_enabled: true,
  bank_transfer_label: 'Bank Transfer / Interac e-Transfer',
  bank_name: '',
  bank_account_name: 'Casuals by Jasmine',
  bank_account_number: '',
  bank_routing_info: '',
  bank_etransfer_email: '',
  bank_transfer_instructions:
    'Please transfer the exact CAD total and include your Order Reference (CBJ-...) in the memo/note. Your order is confirmed once transfer is verified.',
  pay_on_delivery_enabled: true,
  pay_on_delivery_label: 'Pay on Delivery',
  pay_on_delivery_instructions:
    'Pay with cash or mobile/card terminal when your order arrives at your doorstep. Please keep your Order Reference handy.',
  whatsapp_enabled: true,
  seo_default_title: 'Casuals by Jasmine (CBJ) — Elegant African Fashion',
  seo_default_description:
    'Canadian-based African-inspired ready-to-wear fashion boutique. Elegance. Confidence. Comfort. Shipping across Canada & USA.',
  seo_og_image: '/assets/aistudio/image_55b8d6d3.png',
};

const PREMIUM_MODULES = [
  {
    module_key: 'email_automation',
    module_name: 'Email & Automation',
    description:
      'Automated order confirmations, payment notifications, unpaid order reminders, and promotional campaigns.',
  },
  {
    module_key: 'advanced_payment_gateways',
    module_name: 'Advanced Payment Gateways',
    description:
      'Multi-gateway routing with Stripe CAD/USD, Apple Pay, Google Pay, and Interac e-Transfer reconciliation.',
  },
  {
    module_key: 'automated_order_confirmation',
    module_name: 'Automated Order Confirmation',
    description: 'Branded real-time order confirmation emails triggered upon verified payment.',
  },
  {
    module_key: 'unpaid_order_reminders',
    module_name: 'Unpaid Order Reminders',
    description: 'Scheduled polite payment reminders for pending checkout or WhatsApp orders.',
  },
  {
    module_key: 'abandoned_cart_recovery',
    module_name: 'Abandoned Cart Recovery',
    description: 'Automated recovery workflows to re-engage shoppers who leave items in their bag.',
  },
  {
    module_key: 'advanced_sales_analytics',
    module_name: 'Advanced Sales Analytics',
    description: 'Cohort retention, collection conversion funnels, and regional Canada/USA revenue heatmaps.',
  },
  {
    module_key: 'customer_loyalty_programme',
    module_name: 'Customer Loyalty Programme',
    description: 'Points, VIP tiers, and birthday rewards for repeat CBJ shoppers.',
  },
  {
    module_key: 'advanced_discount_engine',
    module_name: 'Advanced Discount Engine',
    description: 'Tiered promo codes, buy-one-get-one offers, and automatic collection bundles.',
  },
  {
    module_key: 'gift_card_management',
    module_name: 'Gift Card Management',
    description: 'Digital CBJ gift cards with custom recipient messages and balance tracking.',
  },
  {
    module_key: 'affiliate_referral_system',
    module_name: 'Affiliate & Referral System',
    description: 'Ambassador referral links, commission tracking, and payout reporting.',
  },
  {
    module_key: 'advanced_inventory',
    module_name: 'Advanced Inventory',
    description: 'Supplier purchase orders, restock forecasting, and seasonal fabric batch tracking.',
  },
  {
    module_key: 'multi_location_inventory',
    module_name: 'Multi-Location Inventory',
    description: 'Split stock across Canadian warehouses, pop-up trunks, and studio locations.',
  },
  {
    module_key: 'whatsapp_commerce_automation',
    module_name: 'WhatsApp Commerce Automation',
    description: 'Two-way WhatsApp Business API order status updates and automated catalog sync.',
  },
  {
    module_key: 'advanced_customer_crm',
    module_name: 'Advanced Customer CRM',
    description: 'Style preferences, sizing profiles, and VIP clienteling notes.',
  },
  {
    module_key: 'product_recommendation_engine',
    module_name: 'Product Recommendation Engine',
    description: 'Automated "Complete the Look" and personalized collection recommendations.',
  },
  {
    module_key: 'advanced_reporting',
    module_name: 'Advanced Reporting',
    description: 'Scheduled financial summaries, tax remittance exports, and margin reports.',
  },
];

let initialized = false;
let initPromise: Promise<void> | null = null;

function resolveNeonMigrationSql(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'migrations/001_neon_schema.sql'),
    path.resolve(currentDir, '../../migrations/001_neon_schema.sql'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf-8');
    }
  }
  throw new Error('Could not locate migrations/001_neon_schema.sql for PostgreSQL initialization.');
}

export async function initializeDatabase(): Promise<void> {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = runInitializeDatabase().catch((err) => {
    initPromise = null;
    throw err;
  });
  return initPromise;
}

async function runInitializeDatabase(): Promise<void> {
  if (initialized) return;

  if (dbDialect === 'postgres') {
    const sql = resolveNeonMigrationSql();
    await execRawSchema(sql);
    await execRawSchema(`
      DO $$
      BEGIN
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS square_payment_link_id TEXT;
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS square_order_id TEXT;
        ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
        ALTER TABLE orders ADD CONSTRAINT orders_payment_method_check
          CHECK (payment_method IN ('square', 'bank_transfer', 'pay_on_delivery', 'flutterwave', 'whatsapp', 'manual'));
      EXCEPTION WHEN OTHERS THEN NULL;
      END $$;
    `);
  } else {
    await execRawSchema(SQLITE_SCHEMA);
    const cols = await db.query<{ name: string }>('PRAGMA table_info(orders)');
    const colNames = new Set(cols.map((c) => c.name));
    if (!colNames.has('square_payment_link_id')) {
      await db.execute('ALTER TABLE orders ADD COLUMN square_payment_link_id TEXT');
    }
    if (!colNames.has('square_order_id')) {
      await db.execute('ALTER TABLE orders ADD COLUMN square_order_id TEXT');
    }
  }

  // Seed Website Settings if missing, or run one-time v2 payment & shipping defaults upgrade
  const existingSettings = await db.queryOne<{ key: string; value_json: string }>(
    'SELECT key, value_json FROM website_settings WHERE key = $1',
    ['store_config']
  );
  if (!existingSettings) {
    await db.execute(
      'INSERT INTO website_settings (key, value_json) VALUES ($1, $2)',
      [
        'store_config',
        JSON.stringify({
          ...DEFAULT_SETTINGS,
          payment_shipping_v2_migrated: true,
          shipping_zones_v3_migrated: true,
        }),
      ]
    );
  } else {
    try {
      const parsed = JSON.parse(existingSettings.value_json || '{}');
      const needsAppIdBackfill =
        (!parsed.square_application_id || String(parsed.square_application_id).trim() === '') &&
        !parsed.square_application_id_cleared;
      if (parsed && typeof parsed === 'object' && (!parsed.payment_shipping_v2_migrated || !parsed.shipping_zones_v3_migrated || needsAppIdBackfill)) {
        const currentZones = Array.isArray(parsed.shipping_zones) ? parsed.shipping_zones : [];
        const currentZoneIds = currentZones.map((z: any) => z?.id);
        const starterIds = new Set([
          'sz_ca_standard',
          'sz_us_standard',
          'sz_ca_door_to_door',
          'sz_ca_same_day',
          'sz_ca_express',
          'sz_ca_pickup',
          'sz_us_door_to_door',
          'sz_us_express',
        ]);
        const isOnlyStarterZones =
          currentZoneIds.length === 0 || currentZoneIds.every((id: string) => starterIds.has(id));

        const upgraded = {
          ...DEFAULT_SETTINGS,
          ...parsed,
          square_enabled:
            parsed.payment_shipping_v2_migrated
              ? (parsed.square_enabled !== undefined ? parsed.square_enabled : true)
              : true,
          square_application_id:
            parsed.square_application_id_cleared
              ? ''
              : (String(parsed.square_application_id || '').trim() || DEFAULT_SETTINGS.square_application_id),
          flutterwave_enabled: false,
          bank_transfer_enabled:
            parsed.bank_transfer_enabled !== undefined ? parsed.bank_transfer_enabled : true,
          pay_on_delivery_enabled:
            parsed.pay_on_delivery_enabled !== undefined ? parsed.pay_on_delivery_enabled : true,
          whatsapp_enabled:
            parsed.whatsapp_enabled !== undefined ? parsed.whatsapp_enabled : true,
          shipping_zones: isOnlyStarterZones ? DEFAULT_SETTINGS.shipping_zones : currentZones,
          payment_shipping_v2_migrated: true,
          shipping_zones_v3_migrated: true,
        };
        await db.execute(
          'UPDATE website_settings SET value_json = $1 WHERE key = $2',
          [JSON.stringify(upgraded), 'store_config']
        );
      }
    } catch {
      // ignore malformed JSON
    }
  }

  // Seed Collections if empty
  const existingCollections = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM collections'
  );
  if (Number(existingCollections?.cnt || 0) === 0) {
    const initialCollections = [
      {
        id: 'col_boubous',
        slug: 'boubous',
        name: 'Boubous',
        description: 'Flowing, dignified silhouettes crafted for effortless elegance and comfort.',
        image_url: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        display_order: 1,
      },
      {
        id: 'col_two_piece',
        slug: 'two-piece-sets',
        name: 'Two-Piece Sets',
        description: 'Versatile coordinated sets tailored for workdays, travel, and weekend poise.',
        image_url: '/src/assets/images/cbj_col_twopiece_1795807458008.jpg',
        display_order: 2,
      },
      {
        id: 'col_ankara',
        slug: 'ankara-dresses',
        name: 'Ankara Dresses',
        description: 'Vibrant contemporary wax-print dresses with flattering modern tailoring.',
        image_url: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        display_order: 3,
      },
      {
        id: 'col_adire',
        slug: 'adire',
        name: 'Adire',
        description: 'Artisanal tie-dye and resist-dyed pieces celebrating rich West African craft.',
        image_url: '/src/assets/images/cbj_col_adire_1795807458511.jpg',
        display_order: 4,
      },
      {
        id: 'col_aso_oke',
        slug: 'aso-oke',
        name: 'Aso Oke',
        description: 'Regal handwoven textures reimagined for memorable celebrations and milestones.',
        image_url: '/src/assets/images/cbj_col_asooke_1795807458161.jpg',
        display_order: 5,
      },
      {
        id: 'col_occasion',
        slug: 'occasion-wear',
        name: 'Occasion Wear',
        description: 'Statement ensembles designed to turn heads at weddings, galas, and gatherings.',
        image_url: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        display_order: 6,
      },
    ];

    for (const c of initialCollections) {
      await db.execute(
        `INSERT INTO collections (id, slug, name, description, image_url, seo_title, seo_description, display_order, is_published)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          c.id,
          c.slug,
          c.name,
          c.description,
          c.image_url,
          `${c.name} — Casuals by Jasmine (CBJ)`,
          c.description,
          c.display_order,
          true,
        ]
      );
    }
  }

  // Seed 5 mock garments per collection (30 products total) if products table is empty
  const existingProducts = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM products'
  );
  if (Number(existingProducts?.cnt || 0) === 0) {
    const mockCatalog: {
      collectionId: string;
      name: string;
      sku: string;
      priceCents: number;
      compareAtCents: number | null;
      image: string;
      secondaryImage: string;
      description: string;
      featured?: boolean;
      bestSeller?: boolean;
      giftEligible?: boolean;
      colors: { name: string; hex: string }[];
    }[] = [
      // 1. Boubous (5 items)
      {
        collectionId: 'col_boubous',
        name: 'Jasmine Emerald Silk Boubou',
        sku: 'CBJ-BOU-001',
        priceCents: 14500,
        compareAtCents: 17000,
        image: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        secondaryImage: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        description:
          'Signature flowing emerald and gold silk boubou tailored for effortless drape, breathable all-day comfort, and timeless poise.',
        featured: true,
        bestSeller: true,
        giftEligible: true,
        colors: [
          { name: 'Emerald Gold', hex: '#0F6B4E' },
          { name: 'Royal Black', hex: '#111111' },
        ],
      },
      {
        collectionId: 'col_boubous',
        name: 'Lagos Sunset Embroidered Boubou',
        sku: 'CBJ-BOU-002',
        priceCents: 13500,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        secondaryImage: '/src/assets/images/cbj_col_asooke_1795807458161.jpg',
        description:
          'Graceful wide-sleeve boubou finished with intricate neckline embroidery and side-seam pockets for polished comfort.',
        giftEligible: true,
        colors: [{ name: 'Amber Gold', hex: '#C68B2C' }],
      },
      {
        collectionId: 'col_boubous',
        name: 'Zaria Ivory Grand Kaftan Boubou',
        sku: 'CBJ-BOU-003',
        priceCents: 16500,
        compareAtCents: 19000,
        image: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        secondaryImage: '/src/assets/images/cbj_col_adire_1795807458511.jpg',
        description:
          'Dignified full-length kaftan boubou crafted in soft textured weave with delicate metallic thread accents.',
        colors: [{ name: 'Ivory Cream', hex: '#F3ECE2' }],
      },
      {
        collectionId: 'col_boubous',
        name: 'Abuja Indigo Linen Lounge Boubou',
        sku: 'CBJ-BOU-004',
        priceCents: 12000,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_adire_1795807458511.jpg',
        secondaryImage: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        description:
          'Relaxed everyday linen-blend boubou offering generous movement, cooling drape, and understated elegance.',
        colors: [{ name: 'Deep Indigo', hex: '#1C3B6E' }],
      },
      {
        collectionId: 'col_boubous',
        name: 'Fuchsia Rose Damask Boubou',
        sku: 'CBJ-BOU-005',
        priceCents: 15500,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        secondaryImage: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        description:
          'Rich CBJ pink damask boubou featuring a flattering V-neckline and flowing silhouette suitable for brunch or celebrations.',
        colors: [{ name: 'CBJ Pink', hex: '#D4145A' }],
      },

      // 2. Two-Piece Sets (5 items)
      {
        collectionId: 'col_two_piece',
        name: 'Amara Botanical Two-Piece Set',
        sku: 'CBJ-TWO-001',
        priceCents: 12800,
        compareAtCents: 15000,
        image: '/src/assets/images/cbj_col_twopiece_1795807458008.jpg',
        secondaryImage: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        description:
          'Coordinated tailored blouse and high-waist trousers in crisp African botanical print, designed to dress up or down.',
        featured: true,
        bestSeller: true,
        colors: [
          { name: 'Botanical Multi', hex: '#2F5D50' },
          { name: 'Midnight Print', hex: '#111111' },
        ],
      },
      {
        collectionId: 'col_two_piece',
        name: 'Accra Tunic & Palazzo Set',
        sku: 'CBJ-TWO-002',
        priceCents: 11800,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_twopiece_1795807458008.jpg',
        secondaryImage: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        description:
          'Relaxed longline tunic paired with wide-leg palazzo trousers for effortless travel and weekend sophistication.',
        colors: [{ name: 'Ochre Cream', hex: '#D49A42' }],
      },
      {
        collectionId: 'col_two_piece',
        name: 'Kano Kimono & Wide-Leg Set',
        sku: 'CBJ-TWO-003',
        priceCents: 13800,
        compareAtCents: 15800,
        image: '/src/assets/images/cbj_col_twopiece_1795807458008.jpg',
        secondaryImage: '/src/assets/images/cbj_col_adire_1795807458511.jpg',
        description:
          'Structured open-front kimono jacket with matching tailored trousers and removable waist tie.',
        giftEligible: true,
        colors: [{ name: 'Charcoal Floral', hex: '#2B2B2B' }],
      },
      {
        collectionId: 'col_two_piece',
        name: 'Savannah Belted Peplum Skirt Set',
        sku: 'CBJ-TWO-004',
        priceCents: 12500,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        secondaryImage: '/src/assets/images/cbj_col_twopiece_1795807458008.jpg',
        description:
          'Flattering peplum top and pencil midi skirt crafted from breathable cotton wax print with discreet back zip.',
        colors: [{ name: 'Magenta Print', hex: '#D4145A' }],
      },
      {
        collectionId: 'col_two_piece',
        name: 'Toronto Studio Relaxed Co-Ord',
        sku: 'CBJ-TWO-005',
        priceCents: 11200,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_twopiece_1795807458008.jpg',
        secondaryImage: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        description:
          'Button-down short-sleeve shirt and drawstring ankle trousers tailored for confident everyday wear.',
        colors: [{ name: 'Warm Sand', hex: '#C7A98B' }],
      },

      // 3. Ankara Dresses (5 items)
      {
        collectionId: 'col_ankara',
        name: 'Nadia Magenta Puff-Sleeve Ankara Dress',
        sku: 'CBJ-ANK-001',
        priceCents: 11500,
        compareAtCents: 13500,
        image: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        secondaryImage: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        description:
          'Statement magenta wax-print midi dress featuring sculptural puff sleeves, tailored bodice, and graceful flared hem.',
        featured: true,
        bestSeller: true,
        giftEligible: true,
        colors: [
          { name: 'Magenta Pink', hex: '#D4145A' },
          { name: 'Berry Noir', hex: '#4A0E2E' },
        ],
      },
      {
        collectionId: 'col_ankara',
        name: 'Kemi Wrap-Front Ankara Maxi',
        sku: 'CBJ-ANK-002',
        priceCents: 12200,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        secondaryImage: '/src/assets/images/cbj_col_twopiece_1795807458008.jpg',
        description:
          'Adjustable wrap-front Ankara maxi dress with side pockets and soft cotton lining for effortless comfort.',
        colors: [{ name: 'Crimson Print', hex: '#B0104A' }],
      },
      {
        collectionId: 'col_ankara',
        name: 'Bola Pleated Fit-and-Flare Midi',
        sku: 'CBJ-ANK-003',
        priceCents: 10800,
        compareAtCents: 12800,
        image: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        secondaryImage: '/src/assets/images/cbj_col_asooke_1795807458161.jpg',
        description:
          'Classic box-pleated Ankara midi dress crafted in crisp 100% cotton print with a defined waist.',
        colors: [{ name: 'Fuchsia Multi', hex: '#E0246E' }],
      },
      {
        collectionId: 'col_ankara',
        name: 'Sade Sunburst Ankara Shift Dress',
        sku: 'CBJ-ANK-004',
        priceCents: 9800,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_twopiece_1795807458008.jpg',
        secondaryImage: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        description:
          'Easy-wear knee-length Ankara shift dress with flutter sleeves and vibrant geometric motifs.',
        colors: [{ name: 'Sunburst Gold', hex: '#D99B26' }],
      },
      {
        collectionId: 'col_ankara',
        name: 'Yemi Tiered Ruffle Ankara Dress',
        sku: 'CBJ-ANK-005',
        priceCents: 13200,
        compareAtCents: null,
        image: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        secondaryImage: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        description:
          'Breezy tiered Ankara dress with subtle smocked back panel for a comfortable, flexible fit.',
        giftEligible: true,
        colors: [{ name: 'Noir Blossom', hex: '#111111' }],
      },

      // 4. Adire (5 items)
      {
        collectionId: 'col_adire',
        name: 'Osun Teal & Cobalt Adire Kaftan',
        sku: 'CBJ-ADI-001',
        priceCents: 13000,
        compareAtCents: 15500,
        image: '/src/assets/images/cbj_col_adire_1795807458511.jpg',
        secondaryImage: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        description:
          'Artisanal hand-dyed teal and cobalt Adire silk kaftan showcasing authentic West African resist-dye artistry.',
        featured: true,
        giftEligible: true,
        colors: [
          { name: 'Teal Cobalt', hex: '#0E7490' },
          { name: 'Midnight Blue', hex: '#1E293B' },
        ],
      },
      {
        collectionId: 'col_adire',
        name: 'Abeokuta Indigo Adire Silk Dress',
        sku: 'CBJ-ADI-002',
        priceCents: 11800,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_adire_1795807458511.jpg',
        secondaryImage: '/src/assets/images/cbj_col_twopiece_1795807458008.jpg',
        description:
          'Lustrous hand-dyed Adire midi dress with fluid drape, boat neckline, and optional fabric sash.',
        colors: [{ name: 'Indigo Sky', hex: '#1D4ED8' }],
      },
      {
        collectionId: 'col_adire',
        name: 'Oba Ocean Mist Adire Relaxed Bubu',
        sku: 'CBJ-ADI-003',
        priceCents: 12400,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_adire_1795807458511.jpg',
        secondaryImage: '/src/assets/images/cbj_col_asooke_1795807458161.jpg',
        description:
          'One-of-a-kind artisanal tie-dye Adire bubu in tranquil aqua tones, lightweight and travel-ready.',
        colors: [{ name: 'Ocean Teal', hex: '#0F766E' }],
      },
      {
        collectionId: 'col_adire',
        name: 'Tolu Resist-Dyed Adire Wrap Dress',
        sku: 'CBJ-ADI-004',
        priceCents: 12600,
        compareAtCents: 14500,
        image: '/src/assets/images/cbj_col_adire_1795807458511.jpg',
        secondaryImage: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        description:
          'Feminine wrap dress dyed by master artisans in rich jewel tones with softly gathered cuffs.',
        colors: [{ name: 'Cobalt Noir', hex: '#172554' }],
      },
      {
        collectionId: 'col_adire',
        name: 'Ifa Twilight Adire Tunic Dress',
        sku: 'CBJ-ADI-005',
        priceCents: 10500,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_adire_1795807458511.jpg',
        secondaryImage: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        description:
          'Versatile Adire tunic dress that transitions smoothly from casual sandals to evening heels.',
        colors: [{ name: 'Twilight Teal', hex: '#115E59' }],
      },

      // 5. Aso Oke (5 items)
      {
        collectionId: 'col_aso_oke',
        name: 'Ife Royal Purple & Gold Aso Oke Gown',
        sku: 'CBJ-ASO-001',
        priceCents: 21000,
        compareAtCents: 24500,
        image: '/src/assets/images/cbj_col_asooke_1795807458161.jpg',
        secondaryImage: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        description:
          'Regal handwoven Aso Oke celebration gown accented with golden shimmer threads and structured shoulder drape.',
        featured: true,
        bestSeller: true,
        colors: [
          { name: 'Royal Purple Gold', hex: '#581C87' },
          { name: 'Plum Gold', hex: '#701A75' },
        ],
      },
      {
        collectionId: 'col_aso_oke',
        name: 'Eko Woven Gold Aso Oke Two-Piece',
        sku: 'CBJ-ASO-002',
        priceCents: 22500,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_asooke_1795807458161.jpg',
        secondaryImage: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        description:
          'Contemporary ready-to-wear Aso Oke top and tailored skirt offering heritage texture without heavy bulk.',
        colors: [{ name: 'Champagne Gold', hex: '#B4882D' }],
      },
      {
        collectionId: 'col_aso_oke',
        name: 'Oyo Metallic Trim Aso Oke Jacket Dress',
        sku: 'CBJ-ASO-003',
        priceCents: 19500,
        compareAtCents: 22500,
        image: '/src/assets/images/cbj_col_asooke_1795807458161.jpg',
        secondaryImage: '/src/assets/images/cbj_col_twopiece_1795807458008.jpg',
        description:
          'Tailored A-line dress framed with authentic woven Aso Oke panels for milestone events and ceremonies.',
        giftEligible: true,
        colors: [{ name: 'Violet Gold', hex: '#6B21A8' }],
      },
      {
        collectionId: 'col_aso_oke',
        name: 'Adaora Handwoven Aso Oke Ensemble',
        sku: 'CBJ-ASO-004',
        priceCents: 21500,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_asooke_1795807458161.jpg',
        secondaryImage: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        description:
          'Soft-lined Aso Oke ensemble crafted for comfort through long wedding receptions and gala evenings.',
        colors: [{ name: 'Amethyst Gold', hex: '#7E22CE' }],
      },
      {
        collectionId: 'col_aso_oke',
        name: 'Bisi Noir & Gold Lurex Aso Oke Midi',
        sku: 'CBJ-ASO-005',
        priceCents: 19000,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_asooke_1795807458161.jpg',
        secondaryImage: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        description:
          'Sleek midi silhouette woven with subtle gold lurex yarns for refined evening elegance.',
        colors: [{ name: 'Noir Gold', hex: '#111111' }],
      },

      // 6. Occasion Wear (5 items)
      {
        collectionId: 'col_occasion',
        name: 'Jasmine Celebration Embroidered Dress',
        sku: 'CBJ-OCC-001',
        priceCents: 18500,
        compareAtCents: 21500,
        image: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        secondaryImage: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        description:
          'Show-stopping floral embroidered occasion dress engineered for weddings, anniversaries, and red-carpet galas.',
        featured: true,
        giftEligible: true,
        colors: [
          { name: 'Black Magenta', hex: '#111111' },
          { name: 'Rose Pink', hex: '#D4145A' },
        ],
      },
      {
        collectionId: 'col_occasion',
        name: 'Victoria Rose Gala Statement Gown',
        sku: 'CBJ-OCC-002',
        priceCents: 24000,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        secondaryImage: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        description:
          'Floor-sweeping celebration gown with sculpted sleeves, satin lining, and radiant jewel-toned finish.',
        colors: [{ name: 'Rose Magenta', hex: '#D4145A' }],
      },
      {
        collectionId: 'col_occasion',
        name: 'Dahlia Draped Silk Reception Dress',
        sku: 'CBJ-OCC-003',
        priceCents: 19800,
        compareAtCents: 22500,
        image: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        secondaryImage: '/src/assets/images/cbj_col_asooke_1795807458161.jpg',
        description:
          'Fluid reception dress blending modern North American tailoring with rich African textile detailing.',
        colors: [{ name: 'Obsidian Berry', hex: '#2D0C1E' }],
      },
      {
        collectionId: 'col_occasion',
        name: 'Celeste Cape-Sleeve Occasion Gown',
        sku: 'CBJ-OCC-004',
        priceCents: 22000,
        compareAtCents: null,
        image: '/src/assets/images/cbj_col_asooke_1795807458161.jpg',
        secondaryImage: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        description:
          'Dramatic cape-sleeve evening gown crafted for effortless movement and unmistakable presence.',
        giftEligible: true,
        colors: [{ name: 'Royal Plum', hex: '#581C87' }],
      },
      {
        collectionId: 'col_occasion',
        name: 'Nneka Bell-Sleeve Celebration Midi',
        sku: 'CBJ-OCC-005',
        priceCents: 17500,
        compareAtCents: null,
        image: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        secondaryImage: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        description:
          'Satin-lined cocktail and ceremony dress featuring delicate bell sleeves and intricate embroidery.',
        colors: [{ name: 'Onyx Pink', hex: '#1F1F1F' }],
      },
    ];

    for (let idx = 0; idx < mockCatalog.length; idx++) {
      const item = mockCatalog[idx];
      const productId = `prd_seed_${String(idx + 1).padStart(2, '0')}`;
      const slug = item.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

      await db.execute(
        `INSERT INTO products (
          id, slug, name, sku, description, price_cents, compare_at_cents,
          is_featured, is_best_seller, is_gift_eligible, is_published, seo_title, seo_description
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          productId,
          slug,
          item.name,
          item.sku,
          item.description,
          item.priceCents,
          item.compareAtCents,
          Boolean(item.featured),
          Boolean(item.bestSeller),
          Boolean(item.giftEligible),
          true,
          `${item.name} — Casuals by Jasmine (CBJ)`,
          item.description.slice(0, 158),
        ]
      );

      await db.execute(
        `INSERT INTO product_images (id, product_id, url, alt_text, display_order)
         VALUES ($1, $2, $3, $4, $5)`,
        [`img_${productId}_1`, productId, item.image, item.name, 0]
      );
      await db.execute(
        `INSERT INTO product_images (id, product_id, url, alt_text, display_order)
         VALUES ($1, $2, $3, $4, $5)`,
        [`img_${productId}_2`, productId, item.secondaryImage, `${item.name} Alternate View`, 1]
      );

      await db.execute(
        `INSERT INTO collection_products (collection_id, product_id, display_order)
         VALUES ($1, $2, $3)`,
        [item.collectionId, productId, idx + 1]
      );

      const sizes = ['S', 'M', 'L', 'XL'];
      for (const sz of sizes) {
        const primaryColor = item.colors[0];
        const varId = `var_${productId}_${sz.toLowerCase()}`;
        await db.execute(
          `INSERT INTO product_variants (
            id, product_id, sku, size, color, color_hex, price_override_cents, stock_quantity, low_stock_threshold, is_active
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            varId,
            productId,
            `${item.sku}-${sz}`,
            sz,
            primaryColor.name,
            primaryColor.hex,
            null,
            8,
            2,
            true,
          ]
        );
      }

      if (item.colors[1]) {
        const secColor = item.colors[1];
        await db.execute(
          `INSERT INTO product_variants (
            id, product_id, sku, size, color, color_hex, price_override_cents, stock_quantity, low_stock_threshold, is_active
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            `var_${productId}_m_alt`,
            productId,
            `${item.sku}-M2`,
            'M',
            secColor.name,
            secColor.hex,
            null,
            5,
            2,
            true,
          ]
        );
      }
    }
  }

  // Seed Homepage Sections if empty
  const existingSections = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM homepage_sections'
  );
  if (Number(existingSections?.cnt || 0) === 0) {
    const sections = [
      {
        id: 'sec_hero',
        section_key: 'hero',
        title: 'Hero Banner',
        display_order: 1,
        is_visible: true,
        config: {
          eyebrow: 'Welcome to',
          headingPrefix: 'Casuals by',
          headingAccent: 'Jasmine',
          tagline: 'Elegance. Confidence. Comfort.',
          description: 'Stylish and versatile African-inspired outfits, from boubous to Ankara and more.',
          primaryCtaText: 'Shop the Collection',
          primaryCtaUrl: '/shop',
          secondaryCtaText: 'Explore Our Collections',
          secondaryCtaUrl: '/collections',
          desktopImage: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
          mobileImage: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
          imagePosition: 'object-top',
          accentScriptText: 'African Fashion Redefined',
        },
      },
      {
        id: 'sec_benefits',
        section_key: 'benefits',
        title: 'Shopping Benefits',
        display_order: 2,
        is_visible: true,
        config: {
          items: [
            { title: 'Premium African Fashion', subtitle: 'Elegance in Every Stitch', icon: 'sparkles' },
            { title: 'Affordable Luxury', subtitle: 'Style Within Reach', icon: 'gem' },
            { title: 'Fast Shipping', subtitle: 'Canada & USA', icon: 'truck' },
            { title: 'Secure Payments', subtitle: 'Shop with Confidence', icon: 'shield' },
          ],
        },
      },
      {
        id: 'sec_collections',
        section_key: 'collections',
        title: 'Our Collections',
        display_order: 3,
        is_visible: true,
        config: {
          headingPrefix: 'Our',
          headingAccent: 'Collections',
          subtitle: 'Discover our latest styles and timeless classics',
          giftCardTitle: 'Join Our Gift Collection',
          giftCardSubtitle: 'Perfect for every occasion',
          giftCardCta: 'Shop Gifts',
          giftCardUrl: '/shop?gift=true',
        },
      },
      {
        id: 'sec_new_arrivals',
        section_key: 'new_arrivals',
        title: 'New Arrivals',
        display_order: 4,
        is_visible: true,
        config: {
          heading: 'New Arrivals',
          subtitle: 'Fresh ready-to-wear African-inspired pieces added to our studio.',
          limit: 8,
        },
      },
      {
        id: 'sec_best_sellers',
        section_key: 'best_sellers',
        title: 'Best Sellers',
        display_order: 5,
        is_visible: true,
        config: {
          heading: 'Best Sellers',
          subtitle: 'Signature CBJ favourites loved across Canada and the United States.',
          limit: 4,
        },
      },
      {
        id: 'sec_brand_story',
        section_key: 'brand_story',
        title: 'Brand Story',
        display_order: 6,
        is_visible: true,
        config: {
          eyebrow: 'Established 2020 · Canada',
          heading: 'Making African Fashion Accessible Across North America',
          body: 'Casuals by Jasmine (CBJ) was established in 2020 in Canada with a clear vision: a Jasmine outfit in every closet. Every piece blends African-inspired creativity with everyday comfort, flattering silhouettes, and accessible luxury so women feel confident wherever the day leads.',
          ctaText: 'Discover Our Story',
          ctaUrl: '/about',
          imageUrl: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        },
      },
      {
        id: 'sec_reviews',
        section_key: 'reviews',
        title: 'Customer Reviews',
        display_order: 7,
        is_visible: true,
        config: {
          heading: 'Customer Reviews',
          subtitle: 'Authentic feedback from our community of CBJ shoppers.',
        },
      },
      {
        id: 'sec_events',
        section_key: 'events',
        title: 'Events & Showcases',
        display_order: 8,
        is_visible: true,
        config: {
          heading: 'Events & Pop-Up Showcases',
          subtitle: 'Upcoming fashion showcases, collection launches, and community gatherings.',
        },
      },
      {
        id: 'sec_gallery',
        section_key: 'gallery',
        title: 'Style Gallery',
        display_order: 9,
        is_visible: true,
        config: {
          heading: 'Styled by Our Community',
          subtitle: 'Explore our curated lookbook and follow Casuals by Jasmine on social media.',
          images: [
            { url: '/src/assets/images/cbj_col_ankara_1795807457408.jpg', caption: 'Ankara Statement Dress' },
            { url: '/src/assets/images/cbj_col_boubous_1795807457131.jpg', caption: 'Signature Silk Boubou' },
            { url: '/src/assets/images/cbj_col_twopiece_1795807458008.jpg', caption: 'Tailored Two-Piece Set' },
            { url: '/src/assets/images/cbj_col_asooke_1795807458161.jpg', caption: 'Aso Oke Occasion Gown' },
          ],
        },
      },
      {
        id: 'sec_newsletter',
        section_key: 'newsletter',
        title: 'Newsletter',
        display_order: 10,
        is_visible: true,
        config: {
          heading: 'Stay in Touch with CBJ',
          subtitle: 'Receive updates on new collection drops, pop-up showcases, and seasonal lookbooks.',
        },
      },
    ];

    for (const s of sections) {
      await db.execute(
        `INSERT INTO homepage_sections (id, section_key, title, is_visible, display_order, config_json)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [s.id, s.section_key, s.title, s.is_visible, s.display_order, JSON.stringify(s.config)]
      );
    }
  }

  // Seed default CMS pages if empty
  const existingPages = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM pages'
  );
  if (Number(existingPages?.cnt || 0) === 0) {
    const pages = [
      {
        id: 'page_about',
        slug: 'about',
        title: 'About Casuals by Jasmine',
        content: `Established in Canada in 2020, Casuals by Jasmine (CBJ) creates ready-to-wear African-inspired outfits designed around three enduring values: Elegance, Confidence, and Comfort.\n\nOur vision is to make African fashion accessible across North America—with a Jasmine outfit in every closet. From flowing Boubous and tailored Two-Piece Sets to expressive Ankara dresses, Adire kaftans, and regal Aso Oke occasion wear, each piece celebrates heritage craftsmanship in effortless silhouettes made for modern life in Canada and the United States.`,
      },
      {
        id: 'page_contact',
        slug: 'contact',
        title: 'Contact Us',
        content: `We are based in Canada and proudly serve customers across Canada and the United States.\n\nWhether you need sizing guidance on a flowing Boubou, assistance with an order, or styling advice for an upcoming celebration, our boutique team is delighted to help.`,
      },
      {
        id: 'page_faq',
        slug: 'faq',
        title: 'Frequently Asked Questions',
        content: `Sizing & Fit\nEach product page includes garment-specific available sizes and variant details. Please check the Size Guide on any outfit before selecting your size.\n\nCurrency & Pricing\nAll prices on Casuals by Jasmine are listed in Canadian Dollars (CAD).\n\nShipping Across Canada & USA\nShipping methods and rates are calculated transparently at checkout based on your delivery destination and our studio's active shipping zone configuration.\n\nWhatsApp Ordering\nYou can place a pending order directly through WhatsApp from any product page, your shopping bag, or checkout. Your unique order reference is saved so our team can assist you smoothly.`,
      },
      {
        id: 'page_shipping',
        slug: 'shipping-policy',
        title: 'Shipping Information',
        content: `Casuals by Jasmine ships across Canada and the United States. Available shipping methods, rates, and any applicable free-shipping thresholds are displayed at checkout according to your destination province or state.\n\nPlease verify your delivery address and postal/ZIP code carefully before completing your order.`,
      },
      {
        id: 'page_returns',
        slug: 'returns-policy',
        title: 'Returns & Exchanges',
        content: `We want you to feel confident in every Casuals by Jasmine piece. Please contact our store support team with your CBJ order reference to discuss eligibility for returns or exchanges on unworn, unwashed items with original tags attached.`,
      },
      {
        id: 'page_privacy',
        slug: 'privacy-policy',
        title: 'Privacy Policy',
        content: `Casuals by Jasmine respects your privacy. Information collected during checkout, account registration, or newsletter signup is used strictly to fulfill your orders, manage your account, and send updates only where you have given explicit consent. We never sell customer personal information.`,
      },
      {
        id: 'page_terms',
        slug: 'terms-conditions',
        title: 'Terms & Conditions',
        content: `By browsing or placing an order with Casuals by Jasmine (CBJ), you agree that all product prices are denominated in Canadian Dollars (CAD), stock availability is verified at order submission, and online payments are marked paid only upon verified server confirmation.`,
      },
    ];

    for (const p of pages) {
      await db.execute(
        `INSERT INTO pages (id, slug, title, content, seo_title, seo_description, is_published)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          p.id,
          p.slug,
          p.title,
          p.content,
          `${p.title} — Casuals by Jasmine (CBJ)`,
          `Read ${p.title} at Casuals by Jasmine (CBJ).`,
          true,
        ]
      );
    }
  } else {
    await db.execute(
      `UPDATE pages SET content = $1 WHERE slug = 'contact' AND content LIKE '%once configured by our studio team%'`,
      [
        `We are based in Canada and proudly serve customers across Canada and the United States.\n\nWhether you need sizing guidance on a flowing Boubou, assistance with an order, or styling advice for an upcoming celebration, our boutique team is delighted to help.`,
      ]
    );
  }

  // Seed Navigation items if empty
  const existingNav = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM navigation_items'
  );
  if (Number(existingNav?.cnt || 0) === 0) {
    const navItems = [
      { id: 'nav_home', location: 'header', label: 'Home', url: '/', order: 1 },
      { id: 'nav_collections', location: 'header', label: 'Collections', url: '/collections', order: 2 },
      { id: 'nav_gift', location: 'header', label: 'Gift Collection', url: '/shop?gift=true', order: 3 },
      { id: 'nav_about', location: 'header', label: 'About Us', url: '/about', order: 4 },
      { id: 'nav_events', location: 'header', label: 'Events', url: '/events', order: 5 },
      { id: 'nav_reviews', location: 'header', label: 'Reviews', url: '/reviews', order: 6 },
      { id: 'nav_contact', location: 'header', label: 'Contact', url: '/contact', order: 7 },
      { id: 'fnav_shop_all', location: 'footer_shop', label: 'Shop All Outfits', url: '/shop', order: 1 },
      { id: 'fnav_boubous', location: 'footer_shop', label: 'Boubous', url: '/collections/boubous', order: 2 },
      { id: 'fnav_twopiece', location: 'footer_shop', label: 'Two-Piece Sets', url: '/collections/two-piece-sets', order: 3 },
      { id: 'fnav_ankara', location: 'footer_shop', label: 'Ankara Dresses', url: '/collections/ankara-dresses', order: 4 },
      { id: 'fnav_adire', location: 'footer_shop', label: 'Adire', url: '/collections/adire', order: 5 },
      { id: 'fnav_asooke', location: 'footer_shop', label: 'Aso Oke', url: '/collections/aso-oke', order: 6 },
      { id: 'fnav_faq', location: 'footer_support', label: 'FAQ', url: '/faq', order: 1 },
      { id: 'fnav_contact', location: 'footer_support', label: 'Contact Us', url: '/contact', order: 2 },
      { id: 'fnav_shipping', location: 'footer_support', label: 'Shipping Info', url: '/pages/shipping-policy', order: 3 },
      { id: 'fnav_returns', location: 'footer_support', label: 'Returns Policy', url: '/pages/returns-policy', order: 4 },
      { id: 'fnav_privacy', location: 'footer_support', label: 'Privacy Policy', url: '/pages/privacy-policy', order: 5 },
      { id: 'fnav_terms', location: 'footer_support', label: 'Terms & Conditions', url: '/pages/terms-conditions', order: 6 },
    ];

    for (const item of navItems) {
      await db.execute(
        `INSERT INTO navigation_items (id, location, label, url, display_order, is_visible)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [item.id, item.location, item.label, item.url, item.order, true]
      );
    }
  }

  // Seed Media Assets for existing brand & editorial assets if empty
  const existingMedia = await db.queryOne<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM media_assets'
  );
  if (Number(existingMedia?.cnt || 0) === 0) {
    const initialMedia = [
      {
        id: 'med_logo',
        filename: 'cbj-official-logo.png',
        url: '/assets/aistudio/image_55b8d6d3.png',
        mime_type: 'image/png',
        size_bytes: 185000,
        alt_text: 'Official Casuals by Jasmine (CBJ) Crest Logo',
        folder: 'branding',
      },
      {
        id: 'med_hero',
        filename: 'cbj-hero-editorial.jpg',
        url: '/src/assets/images/cbj_hero_editorial_1795807455832.jpg',
        mime_type: 'image/jpeg',
        size_bytes: 340000,
        alt_text: 'CBJ Editorial Models in Ankara and Embroidered Boubou Outfits',
        folder: 'homepage',
      },
      {
        id: 'med_boubous',
        filename: 'collection-boubous.jpg',
        url: '/src/assets/images/cbj_col_boubous_1795807457131.jpg',
        mime_type: 'image/jpeg',
        size_bytes: 280000,
        alt_text: 'Emerald and Gold Patterned Luxury Boubou Dress',
        folder: 'collections',
      },
      {
        id: 'med_twopiece',
        filename: 'collection-two-piece.jpg',
        url: '/src/assets/images/cbj_col_twopiece_1795807458008.jpg',
        mime_type: 'image/jpeg',
        size_bytes: 270000,
        alt_text: 'Botanical African Print Tailored Two-Piece Set',
        folder: 'collections',
      },
      {
        id: 'med_ankara',
        filename: 'collection-ankara.jpg',
        url: '/src/assets/images/cbj_col_ankara_1795807457408.jpg',
        mime_type: 'image/jpeg',
        size_bytes: 290000,
        alt_text: 'Magenta Puff-Sleeve Ankara Midi Dress',
        folder: 'collections',
      },
      {
        id: 'med_adire',
        filename: 'collection-adire.jpg',
        url: '/src/assets/images/cbj_col_adire_1795807458511.jpg',
        mime_type: 'image/jpeg',
        size_bytes: 260000,
        alt_text: 'Teal and Cobalt Hand-Dyed Adire Silk Kaftan',
        folder: 'collections',
      },
      {
        id: 'med_asooke',
        filename: 'collection-aso-oke.jpg',
        url: '/src/assets/images/cbj_col_asooke_1795807458161.jpg',
        mime_type: 'image/jpeg',
        size_bytes: 310000,
        alt_text: 'Royal Purple and Gold Woven Aso Oke Occasion Gown',
        folder: 'collections',
      },
    ];

    for (const m of initialMedia) {
      await db.execute(
        `INSERT INTO media_assets (id, filename, url, mime_type, size_bytes, alt_text, folder)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [m.id, m.filename, m.url, m.mime_type, m.size_bytes, m.alt_text, m.folder]
      );
    }
  }

  // Ensure PDF Invoice Generation & Invoice Management are never locked (free core features)
  await db.execute(
    `DELETE FROM premium_entitlements WHERE module_key IN ('pdf_invoice_generation', 'invoice_management_downloads')`
  );

  // Seed remaining Locked Premium Entitlements if not present
  for (const mod of PREMIUM_MODULES) {
    const exists = await db.queryOne<{ module_key: string }>(
      'SELECT module_key FROM premium_entitlements WHERE module_key = $1',
      [mod.module_key]
    );
    if (!exists) {
      await db.execute(
        `INSERT INTO premium_entitlements (module_key, module_name, description, is_unlocked, notes)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          mod.module_key,
          mod.module_name,
          mod.description,
          false,
          'Locked until developer entitlement activation.',
        ]
      );
    } else if (mod.module_key === 'email_automation') {
      await db.execute(
        `UPDATE premium_entitlements SET description = $1 WHERE module_key = $2`,
        [mod.description, mod.module_key]
      );
    }
  }

  // Optional env-configured Super Admin bootstrap (never hardcoded in source)
  const bootstrapEmail = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const bootstrapPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (bootstrapEmail && bootstrapPassword && bootstrapPassword.length >= 8) {
    const existingAdmin = await db.queryOne<{ id: string }>(
      'SELECT id FROM admin_users WHERE email = $1',
      [bootstrapEmail]
    );
    if (!existingAdmin) {
      await db.execute(
        `INSERT INTO admin_users (id, email, name, role, password_hash, is_active)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          `adm_${crypto.randomUUID()}`,
          bootstrapEmail,
          'Store Owner',
          'Super Admin',
          hashPassword(bootstrapPassword),
          true,
        ]
      );
    }
  }

  initialized = true;
}
