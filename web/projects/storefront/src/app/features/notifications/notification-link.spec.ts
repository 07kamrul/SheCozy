import { describe, expect, it } from 'vitest';

import { AppNotification } from '../../core/api.types';
import { notificationLink } from './notification-link';

const make = (data: Record<string, string>): AppNotification => ({
  id: 1,
  type: 'order_shipped',
  title: 'Shipped',
  body: '',
  data,
  read_at: null,
  created_at: '2026-01-01T00:00:00Z',
});

describe('notificationLink', () => {
  it('prefers an explicit internal link', () => {
    expect(notificationLink(make({ link: '/collections/eid', code: 'SC1' }))).toBe(
      '/collections/eid',
    );
  });

  it('turns an absolute storefront url into an in-app path', () => {
    expect(notificationLink(make({ url: 'https://shecozy.com/track-order?code=SC1' }))).toBe(
      '/track-order?code=SC1',
    );
  });

  it('falls back to the order page when an order code is present', () => {
    expect(notificationLink(make({ code: 'SC-0042' }))).toBe('/account/orders/SC-0042');
  });

  it('returns null when there is nowhere to go', () => {
    expect(notificationLink(make({}))).toBeNull();
  });

  it.each(['//evil.com', 'javascript:alert(1)', '/\\evil.com'])('ignores unsafe link %s', (link) => {
    expect(notificationLink(make({ link }))).toBeNull();
  });
});
