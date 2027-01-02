/**
 * Types mirroring the FastAPI OpenAPI schemas (docs/openapi.json).
 * Decimals arrive as strings; convert with Number() only for display maths.
 */

export interface ApiError {
  code: string;
  message: string;
  message_bn?: string | null;
  details: Record<string, unknown>;
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  facets?: Facets | null;
  /** Some list endpoints (notifications) report an unread count here or in `facets.unread`. */
  unread?: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error: ApiError | null;
  meta: PageMeta | null;
}

export interface Paged<T> {
  items: T;
  meta: PageMeta;
}

export interface Category {
  id: number;
  parent_id: number | null;
  slug: string;
  name_en: string;
  name_bn: string | null;
  description: string | null;
  image_url: string | null;
  icon_url: string | null;
  is_featured: boolean;
  seo_title: string | null;
  seo_description: string | null;
}

export interface CategoryNode extends Category {
  children: CategoryNode[];
}

/** One table of a size chart. The Bangla texts are optional; see `tableIn` in size-chart.ts. */
export interface SizeChartTab {
  title: string;
  title_bn?: string;
  columns: string[];
  columns_bn?: string[];
  rows: (string | number)[][];
  note?: string;
  note_bn?: string;
}

export interface SizeChart {
  id: number;
  name: string;
  /** `words_bn`: the cells that are words, such as "Free size", and what Bangla pages show for them. */
  content: { name_bn?: string; words_bn?: Record<string, string>; tabs?: SizeChartTab[] };
}

export interface CategoryDetail {
  category: Category;
  breadcrumb: Category[];
  children: Category[];
  size_chart: SizeChart | null;
}

export interface ProductCard {
  id: number;
  slug: string;
  name_en: string;
  name_bn: string | null;
  image_url: string | null;
  price: string;
  compare_at_price: string | null;
  discount_percent: number;
  avg_rating: string;
  review_count: number;
  in_stock: boolean;
  tags: string[];
}

export interface FacetValue {
  value: string;
  label: string;
  label_bn?: string | null;
  color_hex: string | null;
  count: number;
}

export interface Facets {
  attributes?: Record<string, FacetValue[]>;
  brands?: { slug: string; name: string; count: number }[];
  price?: { min: string | null; max: string | null };
  unread?: number;
}

export interface AttributeValue {
  id: number;
  value: string;
  label_en: string;
  label_bn: string | null;
  color_hex: string | null;
}

export interface ProductAttribute {
  id: number;
  code: string;
  name_en: string;
  name_bn: string | null;
  display: string;
  values: AttributeValue[];
}

export interface Variant {
  id: number;
  sku: string;
  label: string;
  label_bn?: string | null;
  price: string;
  compare_at_price: string | null;
  available: number;
  in_stock: boolean;
  value_ids: number[];
}

export interface ProductImage {
  id: number;
  url: string;
  alt: string | null;
  color_value_id: number | null;
}

export interface ProductDetail {
  id: number;
  slug: string;
  name_en: string;
  name_bn: string | null;
  short_description: string | null;
  short_description_bn?: string | null;
  description_html: string | null;
  description_html_bn?: string | null;
  unit?: string;
  brand: { slug: string; name: string } | null;
  categories: Category[];
  images: ProductImage[];
  attributes: ProductAttribute[];
  variants: Variant[];
  price_min: string;
  price_max: string;
  compare_at_price: string | null;
  discount_percent: number;
  in_stock: boolean;
  avg_rating: string;
  review_count: number;
  view_count?: number;
  active_viewers?: number;
  tags: string[];
  size_chart: SizeChart | null;
  seo_title: string;
  seo_description: string | null;
  video_url?: string | null;
}

/** Products of the same categories, and the best sellers of the whole shop. */
export interface RelatedProducts {
  related: ProductCard[];
  top_selling: ProductCard[];
}

export interface Review {
  id: number;
  rating: number;
  title: string | null;
  body: string | null;
  image_urls: string[];
  is_verified_purchase: boolean;
  reply: string | null;
  author_name: string;
  created_at: string | null;
}

export interface CartVariantOption {
  id: number;
  label: string;
  label_bn?: string | null;
  size: string | null;
  size_bn?: string | null;
  color: string | null;
  color_bn?: string | null;
  price: string;
  available: number;
  in_stock: boolean;
}

export interface CartLine {
  id: number;
  variant_id: number;
  product_id: number;
  product_slug: string;
  product_name: string;
  product_name_bn?: string | null;
  variant_label: string;
  variant_label_bn?: string | null;
  sku: string;
  image_url: string | null;
  unit_price: string;
  compare_at_price: string | null;
  qty: number;
  line_total: string;
  available: number;
  warning: string | null;
  warning_bn?: string | null;
  sibling_variants?: CartVariantOption[];
}

export interface Cart {
  token: string;
  items: CartLine[];
  item_count: number;
  subtotal: string;
  discount: string;
  coupon_code: string | null;
  coupon_error: string | null;
  coupon_error_bn?: string | null;
  free_shipping: boolean;
}

/** Delivery area with the price and times an admin sets under Shipping zones. */
export interface ShippingZone {
  id: number;
  code: string;
  name: string;
  base_fee: string;
  free_shipping_threshold: string | null;
  est_days_min: number;
  est_days_max: number;
}

export type PaymentMethod = 'cod' | 'bkash' | 'sslcommerz';

export interface Quote {
  subtotal: string;
  discount_total: string;
  shipping_fee: string;
  grand_total: string;
  coupon_code: string | null;
  coupon_error: string | null;
  coupon_error_bn?: string | null;
  zone: string;
  est_days_min: number;
  est_days_max: number;
  requires_otp: boolean;
}

export interface OrderItem {
  id: number;
  variant_id: number;
  product_name: string;
  product_name_bn?: string | null;
  product_slug: string;
  variant_label: string;
  variant_label_bn?: string | null;
  sku: string;
  image_url: string | null;
  unit_price: string;
  qty: number;
  line_total: string;
}

export interface StatusEvent {
  from_status: string | null;
  to_status: string;
  note: string | null;
  /** Only for notes that the shop writes itself, not for the words of staff or of the shopper. */
  note_bn?: string | null;
  created_at: string;
}

export interface Shipment {
  id: number;
  courier: string;
  tracking_code: string | null;
  status: string;
}

export interface Order {
  code: string;
  status: string;
  payment_status: string;
  payment_method: PaymentMethod;
  customer_name: string;
  phone: string;
  address_text: string;
  address_text_bn?: string | null;
  subtotal: string;
  discount_total: string;
  shipping_fee: string;
  grand_total: string;
  coupon_code: string | null;
  created_at: string;
  items: OrderItem[];
  history: StatusEvent[];
  shipments: Shipment[];
}

export interface OrderSummary {
  code: string;
  status: string;
  payment_status: string;
  payment_method: PaymentMethod;
  grand_total: string;
  item_count: number;
  first_image: string | null;
  created_at: string;
}

export interface TrackResult {
  code: string;
  status: string;
  payment_status: string;
  created_at: string;
  grand_total: string;
  items: OrderItem[];
  history: StatusEvent[];
  shipments: Shipment[];
  address_hint: string;
  address_hint_bn?: string | null;
}

export interface PlaceOrderResult {
  order: Order;
  payment_action: { type: 'redirect'; url: string } | null;
}

export interface User {
  id: number;
  kind: 'customer' | 'staff';
  full_name: string | null;
  phone: string | null;
  email: string | null;
  locale: string;
  is_phone_verified: boolean;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: User;
}

export interface Place {
  id: number;
  name_en: string;
  name_bn: string;
}

/** An area that parcels are sent to. Its zone sets the delivery charge. */
export interface Area extends Place {
  shipping_zone_id: number;
}

export interface Address {
  id: number;
  label: string;
  recipient_name: string;
  phone: string;
  area_id: number;
  address_line: string;
  landmark: string | null;
  is_default: boolean;
}

export interface Banner {
  id: number;
  title: string | null;
  image_desktop: string;
  image_mobile: string | null;
  link_url: string | null;
}

export type HomeSectionType =
  | 'banner_slider'
  | 'category_tiles'
  | 'flash_deal'
  | 'product_grid'
  | 'product_carousel'
  | 'more_to_love';

export interface HomeTile {
  title_en: string;
  title_bn?: string | null;
  category: string;
  icon?: string;
  image_url?: string | null;
}

export interface HomeSection {
  id: number;
  type: HomeSectionType;
  title_en: string | null;
  title_bn: string | null;
  config: {
    category?: string;
    tag?: string;
    sort?: string;
    /** Only products that customers have already received (Trending). */
    sold?: boolean;
    limit?: number;
    collection?: string;
    /** Links with a picture or icon, for a `category_tiles` section such as Shop by Moment. */
    tiles?: HomeTile[];
  };
}

export interface HomePayload {
  banners: Banner[];
  /** Placement "home_side": up to two promo tiles beside the desktop hero. */
  side_banners?: Banner[];
  sections: HomeSection[];
}

export interface ProductQuestion {
  id: number;
  question: string;
  answer: string | null;
  author_name: string;
  created_at: string | null;
}

export interface AppNotification {
  id: number;
  type: string;
  title: string;
  title_bn?: string | null;
  body: string;
  body_bn?: string | null;
  data: Record<string, string>;
  read_at: string | null;
  created_at: string;
}

export interface ProductSuggestion {
  slug: string;
  name: string;
  name_bn?: string | null;
  image_url: string | null;
  price: string | null;
}

export interface CategorySuggestion {
  slug: string;
  name: string;
  name_bn?: string | null;
}

export interface Suggestions {
  products: ProductSuggestion[];
  categories: CategorySuggestion[];
}

export interface CmsPage {
  slug: string;
  title_en: string;
  title_bn: string | null;
  content_en: string;
  content_bn: string | null;
  seo_description: string | null;
}

export interface FaqGroup {
  group: string;
  items: {
    id: number;
    question_en: string;
    answer_en: string;
    question_bn?: string | null;
    answer_bn?: string | null;
  }[];
}

export interface BlogCategory {
  id: number;
  slug: string;
  name: string;
}

export interface BlogPostSummary {
  id: number;
  slug: string;
  title: string;
  title_bn?: string | null;
  excerpt: string | null;
  excerpt_bn?: string | null;
  cover_url: string | null;
  published_at: string | null;
  category_name?: string | null;
}

export interface BlogPost extends BlogPostSummary {
  content_html: string;
  content_html_bn?: string | null;
  seo_title: string | null;
  seo_description: string | null;
}

export type AffiliateStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface AffiliateInfo {
  status: AffiliateStatus;
  affiliate_code: string | null;
  commission_percent: string | number | null;
  stats: { delivered_orders: number; delivered_sales: string | number; commission: string | number };
}

export interface ReturnRequestItem {
  product_name: string;
  product_name_bn?: string | null;
  variant_label: string;
  variant_label_bn?: string | null;
  qty: number;
}

export interface ReturnRequestSummary {
  code: string;
  order_code: string;
  type: 'return' | 'exchange';
  reason: string;
  status: string;
  description: string | null;
  resolution_note: string | null;
  items: ReturnRequestItem[];
  created_at: string;
}

export interface SocialAuthInput {
  provider: 'google' | 'facebook';
  token: string;
}
