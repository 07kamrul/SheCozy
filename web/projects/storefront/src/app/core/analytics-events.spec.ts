import { describe, expect, it } from 'vitest';

import { Order } from './api.types';
import { AnalyticsEvent, purchaseFromOrder, toGa4, toPixel } from './analytics-events';

const item = { id: 'SKU-1', name: 'Bra', price: 500, quantity: 2 };

describe('analytics event mapping', () => {
  it('maps add_to_cart to GA4 with value = price * quantity in BDT', () => {
    const e: AnalyticsEvent = { type: 'add_to_cart', item };
    expect(toGa4(e)).toEqual({
      name: 'add_to_cart',
      params: { currency: 'BDT', value: 1000, items: [{ item_id: 'SKU-1', item_name: 'Bra', price: 500, quantity: 2 }] },
    });
  });

  it('maps add_to_cart to the Meta Pixel AddToCart event', () => {
    const mapped = toPixel({ type: 'add_to_cart', item });
    expect(mapped.name).toBe('AddToCart');
    expect(mapped.params).toMatchObject({ content_ids: ['SKU-1'], value: 1000, currency: 'BDT' });
  });

  it('maps search terms for both vendors', () => {
    expect(toGa4({ type: 'search', term: 'bra' }).params).toEqual({ search_term: 'bra' });
    expect(toPixel({ type: 'search', term: 'bra' })).toEqual({ name: 'Search', params: { search_string: 'bra' } });
  });

  it('maps begin_checkout to InitiateCheckout', () => {
    expect(toPixel({ type: 'begin_checkout', items: [item], value: 1000 }).name).toBe('InitiateCheckout');
    expect(toGa4({ type: 'begin_checkout', items: [item], value: 1000 }).name).toBe('begin_checkout');
  });

  it('builds a purchase from an order without any customer data', () => {
    const order = {
      code: 'SC-1',
      grand_total: '1120.00',
      shipping_fee: '120',
      customer_name: 'Secret Name',
      phone: '01711111111',
      address_text: 'Somewhere',
      items: [{ sku: 'SKU-1', variant_id: 3, product_name: 'Bra', unit_price: '500', qty: 2 }],
    } as unknown as Order;
    const event = purchaseFromOrder(order);
    const serialized = JSON.stringify([toGa4(event), toPixel(event)]);
    expect(serialized).toContain('SC-1');
    expect(serialized).not.toContain('Secret Name');
    expect(serialized).not.toContain('01711111111');
    expect(toGa4(event).params).toMatchObject({ transaction_id: 'SC-1', value: 1120, shipping: 120 });
  });
});
