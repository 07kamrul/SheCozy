/** Admin API shapes, mirroring docs/openapi.json (admin endpoints). Money values arrive as strings. */

export interface StaffUser {
  id: number;
  kind: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  permissions: string[];
}

export interface StaffTokenPair {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: StaffUser;
}

export type DashboardRange = 'today' | '7d' | '30d';

export interface Kpi {
  /** Null when there is nothing to measure, such as a rate without shipments. */
  value: string | number | null;
  previous: string | number | null;
  change_pct: number | null;
}

export interface DashboardSummary {
  range: DashboardRange;
  period: { date_from: string; date_to: string };
  kpis: Record<string, Kpi>;
  sales_series: { date: string; orders: number; booked_total: string; revenue: string }[];
  orders_by_status: Record<string, number>;
  top_products: { product_id: number; product_name: string; units: number; revenue: string }[];
  alerts: {
    pending_confirmation: number;
    low_stock_count: number;
    pending_returns: number;
    unanswered_questions: number;
    reviews_to_moderate: number;
    high_risk_orders: number;
  };
}

export interface AdminOrderRow {
  id: number;
  code: string;
  created_at: string;
  customer_name: string;
  phone: string;
  item_count: number;
  grand_total: string;
  status: string;
  payment_method: string;
  payment_status: string;
  source: string;
  risk_score: number;
  courier: string | null;
}

export interface AdminOrderItem {
  id: number;
  variant_id: number;
  product_id: number;
  product_name: string;
  product_slug: string;
  variant_label: string;
  sku: string;
  image_url: string | null;
  unit_price: string;
  qty: number;
  line_total: string;
}

export interface AdminStatusEvent {
  from_status: string | null;
  to_status: string;
  note: string | null;
  /** Whether the customer reads the note as well. */
  is_note_public: boolean;
  actor_type: string;
  created_at: string;
}

export interface AdminShipment {
  id: number;
  courier: string;
  consignment_id: string | null;
  tracking_code: string | null;
  status: string;
  cod_amount: string;
  delivery_charge: string;
  created_at: string;
}

export interface AdminShipmentRow extends AdminShipment {
  order_code: string;
  remitted_at: string | null;
}

export interface AdminPayment {
  id: number;
  order_id?: number;
  method: string;
  provider_ref?: string | null;
  provider_txn_id: string | null;
  amount: string;
  status: string;
  paid_at: string | null;
  created_at: string;
}

export type AdminOrderSource = 'admin_phone' | 'whatsapp' | 'facebook';

export interface AdminOrderPlaceInput {
  customer: { name: string; phone: string; email?: string | null };
  address: { area_id: number; address_line: string; landmark?: string | null };
  items: { variant_id: number; qty: number }[];
  payment_method: 'cod' | 'bkash' | 'sslcommerz';
  note?: string | null;
  coupon_code?: string | null;
  source: AdminOrderSource;
}

export interface AdminOrder {
  id: number;
  code: string;
  status: string;
  payment_status: string;
  payment_method: string;
  customer_name: string;
  phone: string;
  email: string | null;
  address_text: string;
  address_line?: string;
  landmark?: string | null;
  area_id: number;
  subtotal: string;
  discount_total: string;
  shipping_fee: string;
  grand_total: string;
  /** What the courier still has to collect: the total less any advance. */
  amount_due: string;
  coupon_code: string | null;
  customer_note: string | null;
  admin_note: string | null;
  source: string;
  risk_score: number;
  risk_reasons: string[];
  cancel_reason: string | null;
  created_at: string;
  items: AdminOrderItem[];
  history: AdminStatusEvent[];
  shipments: AdminShipment[];
  payments: AdminPayment[];
}

export type OrderTransition =
  | 'confirmed'
  | 'on_hold'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'delivery_failed'
  | 'returned'
  | 'cancelled';

export interface AdminProductRow {
  id: number;
  slug: string;
  name_en: string;
  status: string;
  image_url: string | null;
  category: string | null;
  variant_count: number;
  price_min: string | null;
  price_max: string | null;
  total_stock: number;
  created_at: string;
}

export interface ProductImageIn {
  url: string;
  alt: string | null;
  color_value_id: number | null;
}

export interface AdminVariant {
  id: number;
  sku: string;
  barcode: string | null;
  label: string;
  price: string;
  compare_at_price: string | null;
  cost_price: string;
  weight_grams: number;
  is_active: boolean;
  value_ids: number[];
  available: number;
}

export type ProductStatus = 'draft' | 'active' | 'archived';

export interface AdminProduct {
  id: number;
  slug: string;
  name_en: string;
  name_bn: string | null;
  short_description: string | null;
  short_description_bn: string | null;
  description_html: string | null;
  description_html_bn: string | null;
  brand_id: number | null;
  primary_category_id: number;
  category_ids: number[];
  unit: string;
  status: ProductStatus;
  is_featured: boolean;
  tags: string[];
  size_chart_id: number | null;
  seo_title: string | null;
  seo_description: string | null;
  video_url?: string | null;
  images: (ProductImageIn & { id: number; sort_order: number })[];
  variants: AdminVariant[];
  total_stock: number;
}

export interface ProductInput {
  name_en: string;
  name_bn: string | null;
  slug: string | null;
  short_description: string | null;
  short_description_bn: string | null;
  description_html: string | null;
  description_html_bn: string | null;
  brand_id: number | null;
  primary_category_id: number;
  category_ids: number[];
  status: ProductStatus;
  is_featured: boolean;
  tags: string[];
  size_chart_id: number | null;
  seo_title: string | null;
  seo_description: string | null;
  video_url: string | null;
  images: ProductImageIn[];
}

/** A product list (spreadsheet) on its way into the shop. See POST /admin/products/import. */
export interface ProductListInput {
  csv: string;
  /** Names of the chosen photo files, with their address once they are uploaded. */
  photos: Record<string, string | null>;
  publish: boolean;
  dry_run: boolean;
}

export interface ProductListProblem {
  /** Row in the spreadsheet; 1 is the row with the column names. */
  row: number;
  message: string;
}

export interface ProductListVariant {
  size: string | null;
  color: string | null;
  price: string;
  compare_at_price: string | null;
  stock: number;
}

export interface ProductListItem {
  row: number;
  id: number | null;
  name: string;
  category: string;
  photos: string[];
  variants: ProductListVariant[];
}

export interface ProductListResult {
  products: ProductListItem[];
  /** Nothing is saved while there are any. */
  errors: ProductListProblem[];
  notices: ProductListProblem[];
  new_sizes: string[];
  new_colors: string[];
  is_saved: boolean;
}

export interface AttributeValue {
  id: number;
  value: string;
  label_en: string;
  label_bn?: string | null;
  color_hex: string | null;
  sort_order?: number;
}

export interface Attribute {
  id: number;
  code: string;
  name_en: string;
  name_bn?: string | null;
  display?: string;
  sort_order?: number;
  values: AttributeValue[];
}

export interface AdminCategory {
  id: number;
  parent_id: number | null;
  slug: string;
  name_en: string;
  is_active: boolean;
}

export interface NamedRef {
  id: number;
  name: string;
}

export interface StockRow {
  variant_id: number;
  product_id: number;
  product_name: string;
  sku: string;
  label: string;
  on_hand: number;
  reserved: number;
  available: number;
  reorder_point: number;
  reorder_qty: number;
  bin_location: string | null;
  is_low: boolean;
}

export interface StockMovement {
  id: number;
  variant_id: number;
  qty_delta: number;
  type: string;
  reason: string | null;
  ref_type: string | null;
  ref_id: string | null;
  created_at: string;
}

export type AdjustmentType = 'adjustment' | 'damage' | 'count_correction' | 'return_restock';

export interface Customer {
  id: number;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  status: string;
  created_at: string | null;
  orders_count?: number;
  total_spent?: string;
  last_order_at?: string | null;
  delivered_count?: number;
  refused_count?: number;
}

export interface CustomerDetail extends Customer {
  marketing_opt_in: boolean;
  is_phone_verified: boolean;
  last_login_at: string | null;
  recent_orders?: { code: string; status: string; grand_total: string; created_at: string }[];
}

export interface ReturnRequest {
  code: string;
  order_code: string;
  type: string;
  reason: string;
  status: string;
  description: string | null;
  resolution_note: string | null;
  /** What was paid back or, while the request is open, what a refund would pay back now. */
  refund_amount: string | null;
  items: {
    order_item_id: number;
    product_name: string;
    variant_label: string;
    qty: number;
    condition: string | null;
  }[];
  created_at: string;
}

/** Orders the server refused in a bulk action, each with the reason to show. */
export type BulkFailures = Readonly<Record<string, string>>;

export interface BulkStatusResult {
  updated: string[];
  failed: BulkFailures;
}

export interface BulkBookResult {
  booked: string[];
  failed: BulkFailures;
}

export type ReturnDecision = 'approved' | 'rejected' | 'received' | 'refunded' | 'completed';

export interface AdminReview {
  id: number;
  rating: number;
  title: string | null;
  body: string | null;
  is_verified_purchase: boolean;
  reply: string | null;
  author_name?: string;
  created_at?: string | null;
  status: string;
  product_id: number;
  product_name?: string | null;
}

export interface PurchaseOrderItem {
  id: number;
  variant_id: number;
  qty_ordered: number;
  qty_received: number;
  unit_cost: string;
}

export interface PurchaseOrder {
  id: number;
  code: string;
  supplier_id: number;
  status: string;
  expected_at: string | null;
  shipping_cost: string;
  other_costs: string;
  amount_paid: string;
  notes: string | null;
  created_at: string;
  items: PurchaseOrderItem[];
}

export interface SalesRow {
  period: string;
  orders?: number;
  booked_total?: string;
  revenue?: string;
  delivered_orders?: number;
  discounts?: string;
  shipping?: string;
  aov?: string;
}

export interface SalesReport {
  period: { date_from: string; date_to: string };
  group_by: string;
  rows: SalesRow[];
  totals: Omit<SalesRow, 'period'>;
  by_payment_method: { key: string; orders: number; booked_total: string }[];
  by_source: { key: string; orders: number; booked_total: string }[];
}

export interface ProductReportRow {
  product_id: number;
  product_name: string;
  units: number;
  booked_sales: string;
  revenue: string;
  returned_units: number;
  return_rate: number | null;
}

export interface ProductsReport {
  period: { date_from: string; date_to: string };
  rows: ProductReportRow[];
}

export interface InventoryReportRow {
  variant_id: number;
  sku: string;
  product_name: string;
  on_hand: number;
  reserved: number;
  available: number;
  reorder_point: number;
  cost_price: string;
  stock_value: string;
  sold_30d: number;
  cover_days: number | null;
  is_low_stock: boolean;
}

export interface InventoryReport {
  rows: InventoryReportRow[];
  totals: {
    variants: number;
    on_hand: number;
    stock_value: string;
    low_stock: number;
    out_of_stock: number;
  };
}

export interface CustomersReport {
  period: { date_from: string; date_to: string };
  customers: number;
  new_customers: number;
  returning_customers: number;
  repeat_rate: number | null;
  new_accounts: number;
  top_customers: { phone: string; name: string; orders: number; revenue: string }[];
}

export interface CourierReportRow {
  courier: string;
  shipments: number;
  delivered: number;
  returned: number;
  delivered_pct: number | null;
  returned_pct: number | null;
  delivery_charges: string;
  cod_fees: string;
}

export interface CouriersReport {
  period: { date_from: string; date_to: string };
  rows: CourierReportRow[];
}

export interface CouponReportRow {
  code: string;
  redemptions: number;
  discount_total: string;
  order_total: string;
}

export interface CouponsReport {
  period: { date_from: string; date_to: string };
  rows: CouponReportRow[];
  total_redemptions: number;
  total_discount: string;
}

export interface FinanceReport {
  period: { date_from: string; date_to: string };
  gross_sales: string;
  discounts: string;
  shipping_collected: string;
  net_sales: string;
  cogs: string;
  gross_profit: string;
  logistics_cost: string;
  gateway_fees: string;
  refunds: string;
  expenses: { category: string; amount: string }[];
  expenses_total: string;
  operating_profit: string;
  cod_receivable: string;
}

export interface Role {
  id: number;
  name: string;
  description: string | null;
  permissions: string[];
  is_protected?: boolean;
}

export interface StaffMember {
  id: number;
  email: string | null;
  full_name: string | null;
  status: string;
  roles: { id: number; name: string }[];
  last_login_at: string | null;
}

export interface Setting {
  key: string;
  value: unknown;
  is_public: boolean;
}
