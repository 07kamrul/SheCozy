import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';

import { Api } from './api';
import {
  Address,
  Area,
  BlogCategory,
  BlogPost,
  BlogPostSummary,
  CategoryDetail,
  CategoryNode,
  CmsPage,
  FaqGroup,
  HomePayload,
  Order,
  OrderSummary,
  AffiliateInfo,
  AppNotification,
  Paged,
  PaymentMethod,
  ProductQuestion,
  Place,
  PlaceOrderResult,
  ProductCard,
  ProductDetail,
  Quote,
  RelatedProducts,
  Review,
  ReturnRequestSummary,
  ShippingZone,
  Suggestions,
  TrackResult,
  User,
} from './api.types';
import { PageData } from './page-data';

export interface ReviewInput {
  rating: number;
  title?: string | null;
  body?: string | null;
  order_item_id?: number | null;
}

export interface ReturnRequestInput {
  type: 'return' | 'exchange';
  reason: 'damaged' | 'wrong_item' | 'wrong_size' | 'other';
  description?: string | null;
  lines: { order_item_id: number; qty: number }[];
}

export type SortKey = 'newest' | 'oldest' | 'price_asc' | 'price_desc' | 'best_selling' | 'rating';

export interface ProductQuery {
  category?: string | null;
  q?: string | null;
  tag?: string | null;
  size?: string[];
  color?: string[];
  brand?: string[];
  price_min?: number | null;
  price_max?: number | null;
  in_stock?: boolean | null;
  /** Only products that customers have already received. */
  sold?: boolean | null;
  sort?: SortKey;
  /** Fetch specific products (e.g. wishlist/compare/recently viewed). */
  ids?: readonly number[];
  page?: number;
  limit?: number;
}

export interface QuestionInput {
  question: string;
  /** Required by the API when the shopper is not signed in. */
  guest_name?: string | null;
}

@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly api = inject(Api);
  private readonly pageData = inject(PageData);
  /** Category tree rarely changes; share it for the whole session. */
  private readonly tree$ = this.pageData
    .handOver('categories', this.api.get<CategoryNode[]>('/categories'))
    .pipe(shareReplay({ bufferSize: 1, refCount: false }));

  categoryTree(): Observable<CategoryNode[]> {
    return this.tree$;
  }

  category(slug: string): Observable<CategoryDetail> {
    return this.api.get(`/categories/${encodeURIComponent(slug)}`);
  }

  products(query: ProductQuery): Observable<Paged<ProductCard[]>> {
    return this.api.getPaged('/products', { ...query });
  }

  product(slug: string): Observable<ProductDetail> {
    return this.api.get(`/products/${encodeURIComponent(slug)}`);
  }

  related(slug: string): Observable<RelatedProducts> {
    return this.api.get(`/products/${encodeURIComponent(slug)}/related`);
  }

  reviews(slug: string, page = 1): Observable<Paged<Review[]>> {
    return this.api.getPaged(`/products/${encodeURIComponent(slug)}/reviews`, { page, limit: 10 });
  }

  stockAlert(slug: string, variantId: number, phone: string): Observable<unknown> {
    return this.api.post(`/products/${encodeURIComponent(slug)}/stock-alerts`, {
      variant_id: variantId,
      phone,
    });
  }

  createReview(slug: string, input: ReviewInput): Observable<unknown> {
    return this.api.post(`/products/${encodeURIComponent(slug)}/reviews`, input);
  }

  questions(slug: string, page = 1, limit = 5): Observable<Paged<ProductQuestion[]>> {
    return this.api.getPaged(`/products/${encodeURIComponent(slug)}/questions`, { page, limit });
  }

  askQuestion(slug: string, input: QuestionInput): Observable<ProductQuestion> {
    return this.api.post(`/products/${encodeURIComponent(slug)}/questions`, input);
  }

  suggest(q: string): Observable<Suggestions> {
    return this.api.get('/search/suggest', { q });
  }

  home(): Observable<HomePayload> {
    return this.pageData.handOver('home', this.api.get('/home', { platform: 'web' }));
  }

  collection(slug: string, page = 1): Observable<Paged<Collection>> {
    return this.api.getPaged(`/collections/${encodeURIComponent(slug)}`, { page, limit: 24 });
  }
}

/** A page of chosen products. */
export interface Collection {
  name: string;
  name_bn?: string | null;
  banner_url: string | null;
  products: ProductCard[];
}

export interface CheckoutCustomer {
  name: string;
  phone: string;
  email?: string | null;
}

export interface CheckoutAddress {
  area_id: number;
  address_line: string;
  landmark?: string | null;
}

export interface OrderLineInput {
  variant_id: number;
  qty: number;
}

export interface PlaceOrderInput {
  customer: CheckoutCustomer;
  address: CheckoutAddress;
  payment_method: PaymentMethod;
  note?: string | null;
  coupon_code?: string | null;
  otp_token?: string | null;
  affiliate_code?: string | null;
  items?: OrderLineInput[] | null;
}

@Injectable({ providedIn: 'root' })
export class OrderService {
  private readonly api = inject(Api);

  quote(
    areaId: number,
    method: PaymentMethod,
    phone: string | null,
    coupon: string | null,
    items?: OrderLineInput[] | null,
  ): Observable<Quote> {
    return this.api.post('/checkout/quote', {
      area_id: areaId,
      payment_method: method,
      phone,
      coupon_code: coupon,
      ...(items && items.length ? { items } : {}),
    });
  }

  /** Ways to pay that work now: a payment service that is not set up is left out. */
  paymentMethods(): Observable<PaymentMethod[]> {
    return this.api.get('/checkout/payment-methods');
  }

  place(input: PlaceOrderInput, idempotencyKey: string): Observable<PlaceOrderResult> {
    return this.api.post('/orders', input, { 'Idempotency-Key': idempotencyKey });
  }

  track(code: string, phone: string): Observable<TrackResult> {
    return this.api.get('/orders/track', { code, phone });
  }

  myOrders(page = 1): Observable<Paged<OrderSummary[]>> {
    return this.api.getPaged('/me/orders', { page, limit: 10 });
  }

  myOrder(code: string): Observable<Order> {
    return this.api.get(`/me/orders/${encodeURIComponent(code)}`);
  }

  cancel(code: string, reason: string): Observable<Order> {
    return this.api.post(`/me/orders/${encodeURIComponent(code)}/cancel`, { reason });
  }

  retryPayment(code: string, phone: string): Observable<{ type: 'redirect'; url: string }> {
    return this.api.post(`/payments/${encodeURIComponent(code)}/initiate`, { phone });
  }

  requestReturn(
    code: string,
    input: ReturnRequestInput,
  ): Observable<{ code: string; status: string }> {
    return this.api.post(`/me/orders/${encodeURIComponent(code)}/returns`, input);
  }

  /** A large order needs the token of `AuthStore.verifyCheckout`; without it the answer is OTP_REQUIRED. */
  switchToCod(code: string, phone: string, otpToken: string | null): Observable<unknown> {
    const body = { phone, otp_token: otpToken };
    return this.api.post(`/payments/${encodeURIComponent(code)}/cod`, body);
  }
}

@Injectable({ providedIn: 'root' })
export class LocationService {
  private readonly api = inject(Api);
  private readonly divisions$ = this.api
    .get<Place[]>('/locations/divisions')
    .pipe(shareReplay({ bufferSize: 1, refCount: false }));

  divisions(): Observable<Place[]> {
    return this.divisions$;
  }

  districts(divisionId: number): Observable<Place[]> {
    return this.api.get('/locations/districts', { division: divisionId });
  }

  areas(districtId: number): Observable<Area[]> {
    return this.api.get('/locations/areas', { district: districtId });
  }

  shippingZones(): Observable<ShippingZone[]> {
    return this.api.get('/locations/shipping-zones');
  }
}

export interface AddressInput {
  label: string;
  recipient_name: string;
  phone: string;
  area_id: number;
  address_line: string;
  landmark?: string | null;
  is_default?: boolean;
}

@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly api = inject(Api);

  addresses(): Observable<Address[]> {
    return this.api.get('/me/addresses');
  }

  addAddress(input: AddressInput): Observable<Address> {
    return this.api.post('/me/addresses', input);
  }

  updateAddress(id: number, input: AddressInput): Observable<Address> {
    return this.api.put(`/me/addresses/${id}`, input);
  }

  deleteAddress(id: number): Observable<unknown> {
    return this.api.delete(`/me/addresses/${id}`);
  }

  wishlist(): Observable<ProductCard[]> {
    return this.api.get('/me/wishlist');
  }

  addToWishlist(productId: number): Observable<unknown> {
    return this.api.post(`/me/wishlist/${productId}`);
  }

  removeFromWishlist(productId: number): Observable<unknown> {
    return this.api.delete(`/me/wishlist/${productId}`);
  }

  me(): Observable<User> {
    return this.api.get('/me');
  }

  updateProfile(input: { full_name?: string; email?: string | null }): Observable<User> {
    return this.api.patch('/me', input);
  }
}

export interface ContactInput {
  name: string;
  phone: string;
  email?: string | null;
  message: string;
}

export interface AffiliateApplicationInput {
  full_address: string;
  channel_description: string;
}

@Injectable({ providedIn: 'root' })
export class AffiliateService {
  private readonly api = inject(Api);

  mine(): Observable<AffiliateInfo> {
    return this.api.get('/me/affiliate');
  }

  apply(input: AffiliateApplicationInput): Observable<AffiliateInfo> {
    return this.api.post('/me/affiliate/apply', input);
  }
}

@Injectable({ providedIn: 'root' })
export class ReturnsService {
  private readonly api = inject(Api);

  mine(page = 1, limit = 10): Observable<Paged<ReturnRequestSummary[]>> {
    return this.api.getPaged('/me/returns', { page, limit });
  }
}

@Injectable({ providedIn: 'root' })
export class ContentService {
  private readonly api = inject(Api);

  page(slug: string): Observable<CmsPage> {
    return this.api.get(`/pages/${encodeURIComponent(slug)}`);
  }

  faqs(): Observable<FaqGroup[]> {
    return this.api.get('/faqs');
  }

  blogCategories(): Observable<BlogCategory[]> {
    return this.api.get('/blog/categories');
  }

  posts(
    page = 1,
    category?: string | null,
    q?: string | null,
  ): Observable<Paged<BlogPostSummary[]>> {
    return this.api.getPaged('/blog/posts', {
      page,
      limit: 12,
      ...(category ? { category } : {}),
      ...(q ? { q } : {}),
    });
  }

  post(slug: string): Observable<BlogPost> {
    return this.api.get(`/blog/posts/${encodeURIComponent(slug)}`);
  }

  subscribe(email: string): Observable<unknown> {
    return this.api.post('/newsletter', { email });
  }

  contact(input: ContactInput): Observable<unknown> {
    return this.api.post('/contact', input);
  }
}

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly api = inject(Api);

  /** `meta.facets.unread` carries the unread count. */
  list(page = 1, limit = 20): Observable<Paged<AppNotification[]>> {
    return this.api.getPaged('/me/notifications', { page, limit });
  }

  markRead(id: number): Observable<unknown> {
    return this.api.post(`/me/notifications/${id}/read`);
  }

  markAllRead(): Observable<unknown> {
    return this.api.post('/me/notifications/read-all');
  }
}
