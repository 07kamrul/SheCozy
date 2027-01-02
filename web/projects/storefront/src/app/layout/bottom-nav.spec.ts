import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AuthStore } from '../core/auth.store';
import { CartStore } from '../core/cart.store';
import { I18nStore } from '../core/i18n.store';
import { NotificationsStore } from '../core/notifications.store';
import { wordsOf } from '../testing/words-of';
import { BottomNavComponent } from './bottom-nav';
import { NotificationBellComponent } from './notification-bell';

describe('the counts on the navigation, in Bangla', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { isLoggedIn: () => true } },
        { provide: CartStore, useValue: { count: signal(3) } },
        { provide: NotificationsStore, useValue: { unread: signal(120) } },
      ],
    });
    TestBed.inject(I18nStore).set('bn');
  });

  it('counts the bag and the unread messages', () => {
    const fixture = TestBed.createComponent(BottomNavComponent);
    fixture.detectChanges();
    const links = [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')].map(wordsOf);

    expect(links).toEqual(['হোম', 'ক্যাটাগরি', '৩ ব্যাগ', '৯৯+ নোটিফিকেশন ১২০টি অপঠিত', 'অ্যাকাউন্ট']);
  });

  it('counts them on the bell too', () => {
    const fixture = TestBed.createComponent(NotificationBellComponent);
    fixture.detectChanges();
    const bell = (fixture.nativeElement as HTMLElement).querySelector('a');

    expect(wordsOf(bell)).toBe('৯৯+');
    expect(bell?.getAttribute('aria-label')).toBe('নোটিফিকেশন, ১২০টি অপঠিত');
  });
});
