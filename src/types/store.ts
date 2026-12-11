export type AdminRole =
  | 'Super Admin'
  | 'Store Manager'
  | 'Product Manager'
  | 'Order Manager'
  | 'Content Manager';

export type PaymentStatus = 'Pending' | 'Successful' | 'Failed' | 'Refunded';

export type OrderStatus =
  | 'Awaiting Payment'
  | 'Payment Pending'
  | 'Paid'
  | 'Processing'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled'
  | 'Refunded';

export interface Collection {
  id: string;
  slug: string;
  name: string;
  description: string;
  image_url: string;
  seo_title: string;
  seo_description: string;
  display_order: number;
  is_published: boolean;
  product_count?: number;
  productIds?: string[];
  created_at: string;
}

export interface ProductImage {
  id: string;
  product_id: string;
  url: string;
  alt_text: string;
  display_order: number;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  sku: string;
  size: string;
  color: string;
  color_hex: string;
  price_override_cents: number | null;
  stock_quantity: number;
  low_stock_threshold: number;
  is_active: boolean;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  sku: string;
  description: string;
  price_cents: number;
  compare_at_cents: number | null;
  is_featured: boolean;
  is_best_seller: boolean;
  is_gift_eligible: boolean;
  is_published: boolean;
  seo_title: string;
  seo_description: string;
  images: ProductImage[];
  variants: ProductVariant[];
  collections: { id: string; slug: string; name: string }[];
  total_stock: number;
  review_count?: number;
  average_rating?: number;
  created_at: string;
  updated_at: string;
}

export interface CartItem {
  productId: string;
  variantId: string;
  slug: string;
  name: string;
  imageUrl: string;
  size: string;
  color: string;
  sku: string;
  unitPriceCents: number;
  quantity: number;
  maxStock: number;
}

export interface Review {
  id: string;
  product_id: string;
  product_name?: string;
  product_slug?: string;
  customer_id: string | null;
  author_name: string;
  rating: number;
  title: string;
  body: string;
  status: 'pending' | 'approved' | 'rejected' | 'hidden';
  is_verified_purchase: boolean;
  order_id: string | null;
  created_at: string;
}

export interface StoreEvent {
  id: string;
  slug: string;
  title: string;
  description: string;
  event_date: string;
  location: string;
  cover_image: string;
  registration_url: string;
  is_published: boolean;
  created_at: string;
}

export interface CmsPage {
  id: string;
  slug: string;
  title: string;
  content: string;
  seo_title: string;
  seo_description: string;
  is_published: boolean;
  updated_at: string;
}

export interface HomepageSection {
  id: string;
  section_key: string;
  title: string;
  is_visible: boolean;
  display_order: number;
  config: Record<string, any>;
}

export interface NavigationItem {
  id: string;
  location: 'header' | 'footer_shop' | 'footer_support';
  label: string;
  url: string;
  parent_id: string | null;
  display_order: number;
  is_visible: boolean;
}

export interface ShippingZone {
  id: string;
  country: 'CA' | 'US';
  country_name: string;
  method_name: string;
  rate_cents: number;
  free_threshold_cents: number | null;
  description: string;
  estimated_delivery: string;
  is_active: boolean;
}

export interface TaxRule {
  id: string;
  country: 'CA' | 'US';
  region_code: string;
  region_name: string;
  rate_basis_points: number; // e.g. 1300 = 13.00%
  label: string;
  is_active: boolean;
}

export interface WebsiteSettings {
  store_name: string;
  short_name: string;
  tagline: string;
  logo_url: string;
  favicon_url: string;
  primary_color: string;
  secondary_color: string;
  soft_pink_color: string;
  currency: 'CAD';
  store_available: boolean;
  contact_email: string;
  contact_phone: string;
  whatsapp_number: string;
  whatsapp_intro_message: string;
  business_address: string;
  social_instagram: string;
  social_facebook: string;
  social_tiktok: string;
  social_youtube: string;
  announcement_enabled: boolean;
  announcement_text: string;
  announcement_link: string;
  announcement_bg: string;
  announcement_text_color: string;
  announcement_starts_at?: string;
  announcement_ends_at?: string;
  shipping_zones: ShippingZone[];
  tax_rules: TaxRule[];
  flutterwave_enabled: boolean;
  flutterwave_cad_verified: boolean;
  flutterwave_public_key: string;
  square_enabled: boolean;
  square_application_id: string;
  square_location_id: string;
  square_environment: string;
  square_access_token_configured?: boolean;
  square_access_token_masked?: string;
  square_access_token?: string;
  clear_square_access_token?: boolean;
  square_webhook_signature_key_configured?: boolean;
  square_webhook_signature_key_masked?: string;
  square_webhook_signature_key?: string;
  clear_square_webhook_signature_key?: boolean;
  bank_transfer_enabled: boolean;
  bank_transfer_label: string;
  bank_name: string;
  bank_account_name: string;
  bank_account_number: string;
  bank_routing_info: string;
  bank_etransfer_email: string;
  bank_transfer_instructions: string;
  pay_on_delivery_enabled: boolean;
  pay_on_delivery_label: string;
  pay_on_delivery_instructions: string;
  whatsapp_enabled: boolean;
  seo_default_title: string;
  seo_default_description: string;
  seo_og_image: string;
}

export interface OrderItemRecord {
  id: string;
  order_id: string;
  product_id: string;
  variant_id: string;
  product_name: string;
  sku: string;
  size: string;
  color: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
  image_url: string;
}

export interface OrderRecord {
  id: string;
  order_reference: string;
  customer_id: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  country: string;
  province_state: string;
  city: string;
  address_line: string;
  postal_code: string;
  notes: string;
  currency: string;
  subtotal_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  shipping_method_name: string;
  order_channel: 'online' | 'whatsapp';
  payment_method: 'square' | 'bank_transfer' | 'pay_on_delivery' | 'whatsapp' | 'manual' | 'flutterwave';
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  square_payment_link_id?: string | null;
  square_order_id?: string | null;
  internal_notes: string;
  items?: OrderItemRecord[];
  created_at: string;
  updated_at: string;
}

export interface MediaAsset {
  id: string;
  filename: string;
  url: string;
  mime_type: string;
  size_bytes: number;
  alt_text: string;
  folder: string;
  created_at: string;
}

export interface PremiumEntitlement {
  module_key: string;
  module_name: string;
  description: string;
  is_unlocked: boolean;
  unlocked_by: string | null;
  unlocked_at: string | null;
}

export interface CustomerUser {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  is_active: boolean;
  created_at: string;
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}
