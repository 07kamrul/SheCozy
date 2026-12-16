import { Cart, CartLine, Order, ProductDetail } from './api.types';

export const CURRENCY = 'BDT';

/** Product line in an analytics event. Never carries customer data. */
export interface AnalyticsItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
}

export type AnalyticsEvent =
  | { type: 'view_item'; item: AnalyticsItem }
  | { type: 'add_to_cart'; item: AnalyticsItem }
  | { type: 'begin_checkout'; items: readonly AnalyticsItem[]; value: number }
  | {
      type: 'purchase';
      transactionId: string;
      items: readonly AnalyticsItem[];
      value: number;
      shipping: number;
    }
  | { type: 'search'; term: string };

export interface MappedEvent {
  name: string;
  params: Record<string, unknown>;
}

const num = (v: string | number): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function itemFromLine(line: CartLine, quantity = line.qty): AnalyticsItem {
  return { id: line.sku || String(line.product_id), name: line.product_name, price: num(line.unit_price), quantity };
}

export function itemFromProduct(p: ProductDetail): AnalyticsItem {
  return { id: p.variants[0]?.sku || String(p.id), name: p.name_en, price: num(p.price_min), quantity: 1 };
}

export function itemsFromCart(cart: Cart): AnalyticsItem[] {
  return cart.items.map((l) => itemFromLine(l));
}

export function purchaseFromOrder(order: Order): AnalyticsEvent {
  return {
    type: 'purchase',
    transactionId: order.code,
    items: order.items.map((i) => ({
      id: i.sku || String(i.variant_id),
      name: i.product_name,
      price: num(i.unit_price),
      quantity: i.qty,
    })),
    value: num(order.grand_total),
    shipping: num(order.shipping_fee),
  };
}

const ga4Item = (i: AnalyticsItem) => ({
  item_id: i.id,
  item_name: i.name,
  price: i.price,
  quantity: i.quantity,
});

export function toGa4(e: AnalyticsEvent): MappedEvent {
  switch (e.type) {
    case 'view_item':
      return {
        name: 'view_item',
        params: { currency: CURRENCY, value: e.item.price, items: [ga4Item(e.item)] },
      };
    case 'add_to_cart':
      return {
        name: 'add_to_cart',
        params: { currency: CURRENCY, value: e.item.price * e.item.quantity, items: [ga4Item(e.item)] },
      };
    case 'begin_checkout':
      return { name: 'begin_checkout', params: { currency: CURRENCY, value: e.value, items: e.items.map(ga4Item) } };
    case 'purchase':
      return {
        name: 'purchase',
        params: {
          transaction_id: e.transactionId,
          currency: CURRENCY,
          value: e.value,
          shipping: e.shipping,
          items: e.items.map(ga4Item),
        },
      };
    case 'search':
      return { name: 'search', params: { search_term: e.term } };
  }
}

const pixelContents = (items: readonly AnalyticsItem[]) =>
  items.map((i) => ({ id: i.id, quantity: i.quantity, item_price: i.price }));

export function toPixel(e: AnalyticsEvent): MappedEvent {
  switch (e.type) {
    case 'view_item':
      return {
        name: 'ViewContent',
        params: { content_type: 'product', content_ids: [e.item.id], value: e.item.price, currency: CURRENCY },
      };
    case 'add_to_cart':
      return {
        name: 'AddToCart',
        params: {
          content_type: 'product',
          content_ids: [e.item.id],
          contents: pixelContents([e.item]),
          value: e.item.price * e.item.quantity,
          currency: CURRENCY,
        },
      };
    case 'begin_checkout':
      return {
        name: 'InitiateCheckout',
        params: { content_ids: e.items.map((i) => i.id), contents: pixelContents(e.items), value: e.value, currency: CURRENCY },
      };
    case 'purchase':
      return {
        name: 'Purchase',
        params: { content_type: 'product', content_ids: e.items.map((i) => i.id), contents: pixelContents(e.items), value: e.value, currency: CURRENCY },
      };
    case 'search':
      return { name: 'Search', params: { search_string: e.term } };
  }
}
