import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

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
  'flex size-13 items-center justify-center rounded-full text-white shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl';

/**
 * Floating WhatsApp (S8) + optional Messenger (S16) buttons, bottom-right above the mobile nav. On small
 * screens the WhatsApp one steps aside while a product page has its own "Order on WhatsApp".
 */
@Component({
  selector: 'sc-floating-contact',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (whatsapp() || messenger()) {
      <div
        class="fixed right-4 z-30 flex flex-col gap-3 transition-[bottom] lg:bottom-6 lg:right-6"
        [class]="page.stickyBarVisible() ? 'bottom-36' : 'bottom-20'"
      >
        @if (messenger(); as href) {
          <a
            [href]="href"
            target="_blank"
            rel="noopener noreferrer"
            [class]="round + ' bg-[#0866c6]'"
            [attr.aria-label]="'contact.messenger' | t"
          >
            <sc-icon name="messenger" class="size-7" />
          </a>
        }
        @if (whatsapp(); as href) {
          <a
            [href]="href"
            target="_blank"
            rel="noopener noreferrer"
            [class]="round + ' bg-whatsapp' + (page.hasOrderButton() ? ' max-lg:hidden' : '')"
            [attr.aria-label]="'contact.whatsapp' | t"
          >
            <sc-icon name="whatsapp" class="size-7" />
          </a>
        }
      </div>
    }
  `,
})
export class FloatingContactComponent {
  protected readonly page = inject(PageContext);
  private readonly settings = inject(SettingsStore).settings;
  private readonly origin = inject(DOCUMENT).location?.origin ?? '';
  protected readonly round = ROUND;

  protected readonly whatsapp = computed(() => {
    const number = normalizeWhatsappNumber(this.settings().whatsapp_number);
    if (!number) return null;
    const product = this.page.product();
    const text = product ? productInquiryText(product.name, this.origin + product.path) : null;
    return whatsappLink(number, text);
  });

  protected readonly messenger = computed(() => {
    const s = this.settings();
    return s.features.messenger_chat ? messengerLink(s.messenger_page_id) : null;
  });
}
