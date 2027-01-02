import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AppNotification } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { NotificationsStore } from '../../core/notifications.store';
import { NotificationService } from '../../core/services';
import { wordsOf } from '../../testing/words-of';
import { NotificationsPage } from './notifications.page';

const SHIPPED: AppNotification = {
  id: 1,
  type: 'order_shipped',
  title: 'Order shipped',
  title_bn: 'অর্ডার পাঠানো হয়েছে',
  body: 'Order SC100123 is on the way.',
  body_bn: 'অর্ডার SC100123 পথে আছে।',
  data: { code: 'SC100123' },
  read_at: null,
  created_at: '2026-01-05T04:30:00Z',
};
/** Staff write these in the language of their choice. */
const OFFER: AppNotification = {
  ...SHIPPED,
  id: 2,
  type: 'broadcast',
  title: 'Eid offer',
  title_bn: null,
  body: '10% off all nightwear',
  body_bn: null,
  read_at: '2026-01-05T05:00:00Z',
};

describe('NotificationsPage', () => {
  async function show(items: AppNotification[]): Promise<HTMLElement> {
    const meta = { page: 1, limit: 20, total: items.length };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NotificationService, useValue: { list: () => of({ items, meta }) } },
        { provide: NotificationsStore, useValue: { unread: () => items.length } },
      ],
    });
    TestBed.inject(I18nStore).set('bn');
    const fixture = TestBed.createComponent(NotificationsPage);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the messages of the shop in Bangla and those of staff as they wrote them', async () => {
    const root = await show([SHIPPED, OFFER]);
    expect(wordsOf(root.querySelector('h1'))).toBe('নোটিফিকেশন');
    const [shipped, offer] = [...root.querySelectorAll('li')].map(wordsOf);
    expect(shipped).toMatch(
      /^অর্ডার পাঠানো হয়েছে \(অপঠিত\) ৫ জানুয়ারি ২০২৬, .* অর্ডার SC100123 পথে আছে।$/,
    );
    expect(offer).toMatch(/^Eid offer .* 10% off all nightwear$/);
  });

  it('says so when there are none', async () => {
    const root = await show([]);
    expect(wordsOf(root.querySelector('li'))).toBe(
      'এখনো কোনো নোটিফিকেশন নেই অর্ডারের খবর এখানে দেখতে পাবেন।',
    );
  });
});
