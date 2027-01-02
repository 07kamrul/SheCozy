import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { I18nStore } from '../core/i18n.store';
import { PageContext } from '../core/page-context';
import { SettingsStore } from '../core/settings.store';
import {
  messengerLink,
  normalizeWhatsappNumber,
  productInquiryText,
  whatsappLink,
} from '../core/share-links';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from '../shared/icon';

const ROUND =
  'flex size-12 items-center justify-center rounded-full border border-line/50 shadow-lg transition duration-200 hover:scale-105 lg:size-13';

/**
 * Floating WhatsApp FAB (white circular button with green WhatsApp icon) + optional Messenger widget,
 * positioned to match brashopbd.com (.whatsapp-float).
 */
@Component({
  selector: 'sc-floating-contact',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (whatsapp() || messenger()) {
      <div
        class="fixed right-[15px] z-30 flex flex-col gap-3 transition-[bottom] lg:bottom-[20%] lg:right-5"
        [class]="page.stickyBarVisible() ? 'bottom-36' : 'bottom-20'"
      >
        @if (messenger(); as href) {
          <a
            [href]="href"
            target="_blank"
            rel="noopener noreferrer"
            [class]="round + ' bg-[#0866c6] text-white'"
            [attr.aria-label]="'contact.messenger' | t"
          >
            <sc-icon name="messenger" class="size-7 lg:size-8" />
          </a>
        }
        @if (whatsapp(); as href) {
          <a
            [href]="href"
            target="_blank"
            rel="noopener noreferrer"
            [class]="round + ' bg-white text-[#25d366]' + (page.hasOrderButton() ? ' max-lg:hidden' : '')"
            [attr.aria-label]="'contact.whatsapp' | t"
          >
            <sc-icon name="whatsapp" class="size-8 lg:size-9" />
          </a>
        }
      </div>
    }
  `,
})
export class FloatingContactComponent {
  protected readonly page = inject(PageContext);
  private readonly i18n = inject(I18nStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly origin = inject(DOCUMENT).location?.origin ?? '';
  protected readonly round = ROUND;

  protected readonly whatsapp = computed(() => {
    const number = normalizeWhatsappNumber(this.settings().whatsapp_number);
    if (!number) return null;
    const product = this.page.product();
    if (!product) return whatsappLink(number);
    const url = this.origin + product.path;
    return whatsappLink(number, productInquiryText(this.i18n, product.name, url));
  });

  protected readonly messenger = computed(() => {
    const s = this.settings();
    return s.features.messenger_chat ? messengerLink(s.messenger_page_id) : null;
  });
}
