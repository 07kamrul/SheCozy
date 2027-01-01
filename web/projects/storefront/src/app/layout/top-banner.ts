import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';

import { I18nStore } from '../core/i18n.store';
import { PaymentMethodStore } from '../core/payment-methods';
import { SettingsStore } from '../core/settings.store';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from '../shared/icon';

const DISMISS_KEY = 'sc_top_banner_dismissed';
const PROMISED = [
  { value: 'cod', label: 'pay.cod' },
  { value: 'bkash', label: 'pay.bkash' },
] as const;

/** Dismissible scrolling bilingual marquee announcement bar, matching brashopbd.com. */
@Component({
  selector: 'sc-top-banner',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!dismissed()) {
      <div
        class="relative flex h-[36px] items-center overflow-hidden bg-linear-to-r from-bs-cta via-bs-pink to-bs-cta-end text-white [&_:focus-visible]:outline-white lg:h-[35px]"
        role="region"
        [attr.aria-label]="'banner.label' | t"
      >
        <div class="w-full overflow-hidden pr-9">
          <div class="bs-marquee-track items-center gap-10 text-[13.5px] font-medium tracking-[0.3px]">
            <span class="px-4">{{ marqueeText() }}</span>
            <span class="px-4" aria-hidden="true">{{ marqueeText() }}</span>
          </div>
        </div>
        <button
          type="button"
          class="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-black/80 transition hover:bg-white/20 hover:text-white"
          [attr.aria-label]="'banner.dismiss' | t"
          (click)="dismiss()"
        >
          <sc-icon name="x" class="size-3.5" />
        </button>
      </div>
    }
  `,
})
export class TopBannerComponent {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly i18n = inject(I18nStore);
  private readonly paymentMethods = inject(PaymentMethodStore);
  private readonly settings = inject(SettingsStore).settings;
  protected readonly dismissed = signal(this.readDismissed());
  /** Names bKash only while the checkout takes it. */
  protected readonly pay = computed(() => {
    const available = this.paymentMethods.available();
    const promised = PROMISED.filter(({ value }) => available.includes(value));
    return this.i18n.list(promised.map(({ label }) => this.i18n.t(label)));
  });
  /** Promises only what the shop has switched on. */
  protected readonly marqueeText = computed(() => {
    const { i18n } = this;
    const cash = this.paymentMethods.available().includes('cod');
    return [
      cash && i18n.pick('Cash on Delivery', 'ক্যাশ অন ডেলিভারি'),
      i18n.pick('100% Confidential Packaging', '১০০% গোপনীয় প্যাকেজিং'),
      this.settings().features.image_search &&
        i18n.pick('📷 Search by Image Available', '📷 ছবি দিয়ে সার্চ করুন'),
      i18n.pick('⚡ Order in 1 Click', '⚡ ১ ক্লিকেই অর্ডার করুন'),
      i18n.t('banner.promo', { pay: this.pay() }),
    ]
      .filter(Boolean)
      .join('  •  ');
  });

  protected dismiss(): void {
    this.dismissed.set(true);
    if (this.isBrowser) {
      try {
        sessionStorage.setItem(DISMISS_KEY, '1');
      } catch {
        /* ignore storage restrictions */
      }
    }
  }

  private readDismissed(): boolean {
    if (!this.isBrowser) return false;
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  }
}
