import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';

import { API_BASE, Api, ApiFailure } from '@shecozy/core/api';
import { Paged } from '@shecozy/core/api.types';
import {
  AdjustmentType,
  AdminCategory,
  AdminOrder,
  AdminOrderPlaceInput,
  AdminOrderRow,
  AdminPayment,
  AdminProduct,
  AdminProductRow,
  AdminReview,
  AdminShipment,
  AdminShipmentRow,
  AdminVariant,
  Attribute,
  BulkBookResult,
  BulkStatusResult,
  AttributeValue,
  CouponsReport,
  CouriersReport,
  Customer,
  CustomerDetail,
  CustomersReport,
  DashboardRange,
  DashboardSummary,
  FinanceReport,
  InventoryReport,
  NamedRef,
  OrderTransition,
  ProductInput,
  ProductListInput,
  ProductListResult,
  ProductsReport,
  PurchaseOrder,
  ReturnDecision,
  ReturnRequest,
  Role,
  SalesReport,
  Setting,
  StaffMember,
  StockMovement,
  StockRow,
} from './admin.types';

export type Query = Record<string, string | number | boolean | null | undefined>;
export const PAGE_SIZE = 25;

/** Generic client for the simple admin CRUD resources (coupons, banners, suppliers, …). */
@Injectable({ providedIn: 'root' })
export class CrudApi {
  private readonly api = inject(Api);

  list<T>(endpoint: string, query: Query = {}): Observable<Paged<T[]>> {
    return this.api.getPaged<T[]>(endpoint, query);
  }

  create<T>(endpoint: string, body: unknown): Observable<T> {
    return this.api.post<T>(endpoint, body);
  }

  update<T>(endpoint: string, id: number | string, body: unknown): Observable<T> {
    return this.api.patch<T>(`${endpoint}/${encodeURIComponent(String(id))}`, body);
  }

  remove(endpoint: string, id: number | string): Observable<unknown> {
    return this.api.delete(`${endpoint}/${encodeURIComponent(String(id))}`);
  }
}

@Injectable({ providedIn: 'root' })
export class DashboardApi {
  private readonly api = inject(Api);
  summary(range: DashboardRange): Observable<DashboardSummary> {
    return this.api.get('/admin/dashboard/summary', { range });
  }
}

export interface OrderFilters {
  status?: string | null;
  q?: string | null;
  payment_method?: string | null;
  source?: string | null;
  high_risk?: boolean | null;
  date_from?: string | null;
  date_to?: string | null;
  page?: number;
}

@Injectable({ providedIn: 'root' })
export class OrdersApi {
  private readonly api = inject(Api);

  list(filters: OrderFilters): Observable<Paged<AdminOrderRow[]>> {
    return this.api.getPaged('/admin/orders', { ...filters, limit: PAGE_SIZE });
  }

  create(body: AdminOrderPlaceInput): Observable<AdminOrder> {
    return this.api.post('/admin/orders', body);
  }

  get(code: string): Observable<AdminOrder> {
    return this.api.get(`/admin/orders/${encodeURIComponent(code)}`);
  }

  transition(
    code: string,
    to: OrderTransition,
    note: string | null,
    isNotePublic: boolean,
  ): Observable<AdminOrder> {
    return this.api.post(`/admin/orders/${encodeURIComponent(code)}/status`, {
      to,
      note,
      is_note_public: isNotePublic,
    });
  }

  bulkStatus(
    codes: string[],
    to: 'confirmed' | 'processing' | 'cancelled' | 'on_hold',
  ): Observable<BulkStatusResult> {
    return this.api.post('/admin/orders/bulk/status', { codes, to });
  }

  update(
    code: string,
    body: {
      admin_note?: string | null;
      customer_name?: string | null;
      address_line?: string | null;
    },
  ): Observable<AdminOrder> {
    return this.api.patch(`/admin/orders/${encodeURIComponent(code)}`, body);
  }

  book(
    code: string,
    courier: 'steadfast' | 'manual',
    trackingCode: string | null,
  ): Observable<AdminShipment> {
    return this.api.post(`/admin/orders/${encodeURIComponent(code)}/shipments`, {
      courier,
      tracking_code: trackingCode,
    });
  }

  addPayment(
    code: string,
    method: string,
    amount: number,
    txnId: string | null,
  ): Observable<unknown> {
    return this.api.post(`/admin/orders/${encodeURIComponent(code)}/payments`, {
      method,
      amount,
      txn_id: txnId,
    });
  }

  customerHistory(code: string): Observable<Record<string, unknown>> {
    return this.api.get(`/admin/orders/${encodeURIComponent(code)}/customer-history`);
  }
}

@Injectable({ providedIn: 'root' })
export class CatalogAdminApi {
  private readonly api = inject(Api);
  private readonly http = inject(HttpClient);

  products(query: Query): Observable<Paged<AdminProductRow[]>> {
    return this.api.getPaged('/admin/products', { ...query, limit: PAGE_SIZE });
  }

  product(id: number): Observable<AdminProduct> {
    return this.api.get(`/admin/products/${id}`);
  }

  createProduct(input: ProductInput): Observable<AdminProduct> {
    return this.api.post('/admin/products', input);
  }

  updateProduct(id: number, input: Partial<ProductInput>): Observable<AdminProduct> {
    return this.api.patch(`/admin/products/${id}`, input);
  }

  deleteProduct(id: number): Observable<unknown> {
    return this.api.delete(`/admin/products/${id}`);
  }

  bulkStatus(ids: number[], status: string): Observable<unknown> {
    return this.api.post('/admin/products/bulk-status', { product_ids: ids, status });
  }

  generateVariants(
    id: number,
    body: {
      value_ids_by_attribute: Record<string, number[]>;
      price: number;
      compare_at_price: number | null;
      cost_price: number;
      opening_stock: number;
    },
  ): Observable<AdminProduct> {
    return this.api.post(`/admin/products/${id}/variants/generate`, body);
  }

  updateVariant(
    id: number,
    body: Partial<Pick<AdminVariant, 'sku' | 'is_active'>> & {
      price?: number;
      compare_at_price?: number | null;
      cost_price?: number;
    },
  ): Observable<AdminVariant> {
    return this.api.patch(`/admin/variants/${id}`, body);
  }

  categories(): Observable<AdminCategory[]> {
    return this.api.get('/admin/categories');
  }

  attributes(): Observable<Attribute[]> {
    return this.api.get('/admin/attributes');
  }

  addAttributeValue(
    attributeId: number,
    body: {
      value: string;
      label_en: string;
      label_bn?: string | null;
      color_hex?: string | null;
      sort_order?: number;
    },
  ): Observable<AttributeValue> {
    return this.api.post(`/admin/attributes/${attributeId}/values`, body);
  }

  brands(): Observable<Paged<NamedRef[]>> {
    return this.api.getPaged('/admin/brands', { limit: 100 });
  }

  sizeCharts(): Observable<Paged<NamedRef[]>> {
    return this.api.getPaged('/admin/size-charts', { limit: 100 });
  }

  /** Checks a product list, or adds all its products when `dry_run` is off. */
  importProducts(input: ProductListInput): Observable<ProductListResult> {
    return this.api.post('/admin/products/import', input);
  }

  productListTemplate(): Observable<Blob> {
    return this.http
      .get(`${API_BASE}/admin/products/import/template`, { responseType: 'blob' })
      .pipe(
        catchError((err: { status?: number }) =>
          throwError(
            () =>
              new ApiFailure(
                'DOWNLOAD_FAILED',
                'The list could not be downloaded. Please try again.',
                err.status ?? 0,
              ),
          ),
        ),
      );
  }

  /** Multipart upload; returns a public URL under /media. */
  upload(file: File, folder: string): Observable<{ url: string }> {
    const form = new FormData();
    form.append('file', file);
    return this.api.post(`/admin/media?folder=${encodeURIComponent(folder)}`, form);
  }
}

@Injectable({ providedIn: 'root' })
export class InventoryApi {
  private readonly api = inject(Api);

  list(query: Query): Observable<Paged<StockRow[]>> {
    return this.api.getPaged('/admin/inventory', { ...query, limit: PAGE_SIZE });
  }

  adjust(
    variantId: number,
    qtyDelta: number,
    type: AdjustmentType,
    reason: string,
  ): Observable<unknown> {
    return this.api.post('/admin/inventory/adjustments', {
      variant_id: variantId,
      qty_delta: qtyDelta,
      type,
      reason,
    });
  }

  updateLevel(
    variantId: number,
    body: { reorder_point?: number; reorder_qty?: number; bin_location?: string | null },
  ): Observable<unknown> {
    return this.api.patch(`/admin/inventory/${variantId}`, body);
  }

  movements(query: Query): Observable<Paged<StockMovement[]>> {
    return this.api.getPaged('/admin/inventory/movements', { ...query, limit: PAGE_SIZE });
  }
}

@Injectable({ providedIn: 'root' })
export class CustomersApi {
  private readonly api = inject(Api);

  list(query: Query): Observable<Paged<Customer[]>> {
    return this.api.getPaged('/admin/customers', { ...query, limit: PAGE_SIZE });
  }

  get(id: number): Observable<CustomerDetail> {
    return this.api.get(`/admin/customers/${id}`);
  }

  setStatus(
    id: number,
    status: 'active' | 'blocked',
    note: string | null,
  ): Observable<CustomerDetail> {
    return this.api.patch(`/admin/customers/${id}`, { status, note });
  }
}

@Injectable({ providedIn: 'root' })
export class AfterSalesApi {
  private readonly api = inject(Api);

  returns(query: Query): Observable<Paged<ReturnRequest[]>> {
    return this.api.getPaged('/admin/returns', { ...query, limit: PAGE_SIZE });
  }

  decide(
    code: string,
    to: ReturnDecision,
    note: string | null,
    refundMethod: 'bkash' | 'sslcommerz' | 'cash',
  ): Observable<ReturnRequest> {
    return this.api.post(`/admin/returns/${encodeURIComponent(code)}/decision`, {
      to,
      note,
      refund_method: refundMethod,
    });
  }

  reviews(query: Query): Observable<Paged<AdminReview[]>> {
    return this.api.getPaged('/admin/reviews', { ...query, limit: PAGE_SIZE });
  }

  moderate(
    id: number,
    body: { status?: 'pending' | 'published' | 'rejected'; reply?: string | null },
  ): Observable<AdminReview> {
    return this.api.patch(`/admin/reviews/${id}`, body);
  }
}

@Injectable({ providedIn: 'root' })
export class ShippingApi {
  private readonly api = inject(Api);

  list(query: Query): Observable<Paged<AdminShipmentRow[]>> {
    return this.api.getPaged('/admin/shipments', { ...query, limit: PAGE_SIZE });
  }

  bulkBook(codes: string[], courier: 'steadfast' | 'manual'): Observable<BulkBookResult> {
    return this.api.post('/admin/shipments/bulk-book', { codes, courier });
  }

  cancel(id: number): Observable<AdminShipment> {
    return this.api.post(`/admin/shipments/${id}/cancel`, {});
  }

  remit(
    items: { consignment_id: string; amount: number; reference: string | null }[],
  ): Observable<Record<string, unknown>> {
    return this.api.post('/admin/shipments/remittances', { items });
  }
}

@Injectable({ providedIn: 'root' })
export class PurchasingApi {
  private readonly api = inject(Api);

  list(query: Query): Observable<Paged<PurchaseOrder[]>> {
    return this.api.getPaged('/admin/purchase-orders', { ...query, limit: PAGE_SIZE });
  }

  get(id: number): Observable<PurchaseOrder> {
    return this.api.get(`/admin/purchase-orders/${id}`);
  }

  create(body: {
    supplier_id: number;
    expected_at: string | null;
    shipping_cost: number;
    other_costs: number;
    notes: string | null;
    items: { variant_id: number; qty_ordered: number; unit_cost: number }[];
  }): Observable<PurchaseOrder> {
    return this.api.post('/admin/purchase-orders', body);
  }

  setStatus(id: number, to: 'ordered' | 'cancelled'): Observable<PurchaseOrder> {
    return this.api.post(`/admin/purchase-orders/${id}/status`, { to });
  }

  receive(
    id: number,
    lines: { item_id: number; qty_received: number }[],
    paymentAmount: number,
  ): Observable<PurchaseOrder> {
    return this.api.post(`/admin/purchase-orders/${id}/receive`, {
      lines,
      payment_amount: paymentAmount,
    });
  }

  pay(id: number, amount: number): Observable<PurchaseOrder> {
    return this.api.post(`/admin/purchase-orders/${id}/payments`, { amount });
  }

  suppliers(): Observable<Paged<NamedRef[]>> {
    return this.api.getPaged('/admin/suppliers', { limit: 100 });
  }
}

@Injectable({ providedIn: 'root' })
export class PaymentsAdminApi {
  private readonly api = inject(Api);

  list(query: Query): Observable<Paged<AdminPayment[]>> {
    return this.api.getPaged('/admin/payments', { ...query, limit: PAGE_SIZE });
  }
}

@Injectable({ providedIn: 'root' })
export class ReportsApi {
  private readonly api = inject(Api);
  private readonly http = inject(HttpClient);

  sales(
    dateFrom: string,
    dateTo: string,
    groupBy: 'day' | 'week' | 'month',
  ): Observable<SalesReport> {
    return this.api.get('/admin/reports/sales', {
      date_from: dateFrom,
      date_to: dateTo,
      group_by: groupBy,
    });
  }

  products(dateFrom: string, dateTo: string): Observable<ProductsReport> {
    return this.api.get('/admin/reports/products', { date_from: dateFrom, date_to: dateTo });
  }

  inventory(): Observable<InventoryReport> {
    return this.api.get('/admin/reports/inventory');
  }

  customers(dateFrom: string, dateTo: string): Observable<CustomersReport> {
    return this.api.get('/admin/reports/customers', { date_from: dateFrom, date_to: dateTo });
  }

  couriers(dateFrom: string, dateTo: string): Observable<CouriersReport> {
    return this.api.get('/admin/reports/couriers', { date_from: dateFrom, date_to: dateTo });
  }

  coupons(dateFrom: string, dateTo: string): Observable<CouponsReport> {
    return this.api.get('/admin/reports/coupons', { date_from: dateFrom, date_to: dateTo });
  }

  finance(dateFrom: string, dateTo: string): Observable<FinanceReport> {
    return this.api.get('/admin/reports/finance', { date_from: dateFrom, date_to: dateTo });
  }

  downloadCsv(name: string, query: Query): Observable<{ blob: Blob; filename: string }> {
    let params = new HttpParams().set('format', 'csv');
    for (const [k, v] of Object.entries(query)) {
      if (v !== null && v !== undefined && v !== '') params = params.set(k, String(v));
    }
    return this.http
      .get(`${API_BASE}/admin/reports/${encodeURIComponent(name)}`, {
        params,
        responseType: 'blob',
        observe: 'response',
      })
      .pipe(
        map((res) => ({
          blob: res.body ?? new Blob([], { type: 'text/csv' }),
          filename: `${name}_report.csv`,
        })),
      );
  }

  /** Generic JSON for the other report endpoints (products, inventory, customers, …). */
  report(name: string, query: Query): Observable<unknown> {
    return this.api.get(`/admin/reports/${encodeURIComponent(name)}`, query);
  }
}

@Injectable({ providedIn: 'root' })
export class StaffApi {
  private readonly api = inject(Api);

  users(): Observable<Paged<StaffMember[]>> {
    return this.api.getPaged('/admin/users', { limit: 100 });
  }

  createUser(body: {
    email: string;
    password: string;
    full_name: string;
    role_ids: number[];
  }): Observable<StaffMember> {
    return this.api.post('/admin/users', body);
  }

  updateUser(
    id: number,
    body: {
      full_name?: string;
      password?: string;
      role_ids?: number[];
      status?: 'active' | 'blocked';
    },
  ): Observable<StaffMember> {
    return this.api.patch(`/admin/users/${id}`, body);
  }

  roles(): Observable<Role[]> {
    return this.api.get('/admin/roles');
  }

  createRole(body: {
    name: string;
    description: string | null;
    permissions: string[];
  }): Observable<Role> {
    return this.api.post('/admin/roles', body);
  }

  updateRole(
    id: number,
    body: { name?: string; description?: string | null; permissions?: string[] },
  ): Observable<Role> {
    return this.api.patch(`/admin/roles/${id}`, body);
  }

  deleteRole(id: number): Observable<unknown> {
    return this.api.delete(`/admin/roles/${id}`);
  }

  permissions(): Observable<string[]> {
    return this.api.get('/admin/permissions');
  }
}

@Injectable({ providedIn: 'root' })
export class SettingsApi {
  private readonly api = inject(Api);

  list(): Observable<Setting[]> {
    return this.api.get('/admin/settings');
  }

  save(key: string, value: unknown, isPublic: boolean): Observable<Setting> {
    return this.api.put(`/admin/settings/${encodeURIComponent(key)}`, {
      value,
      is_public: isPublic,
    });
  }
}
