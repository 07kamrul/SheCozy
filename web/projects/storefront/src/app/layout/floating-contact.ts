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

/** Floating WhatsApp (S8) + optional Messenger (S16) buttons, bottom-right above the mobile nav. */
@Component({
  selector: 'sc-floating-contact',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (whatsapp() || messenger()) {
      <div
        class="fixed right-3 z-30 flex flex-col gap-3 transition-[bottom] lg:bottom-6 lg:right-6"
        [class]="page.stickyBarVisible() ? 'bottom-36' : 'bottom-20'"
      >
        @if (messenger(); as href) {
          <a
            [href]="href"
            target="_blank"
            rel="noopener"
            class="flex h-12 w-12 items-center justify-center rounded-full bg-[#0084ff] text-white shadow-lg transition hover:scale-105"
            aria-label="Chat with us on Messenger"
          >
            <svg class="h-6 w-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path
                d="M12 2C6.36 2 2 6.13 2 11.7c0 2.91 1.19 5.44 3.14 7.17.16.15.26.35.27.57l.05 1.78a.8.8 0 0 0 1.12.71l1.98-.87a.8.8 0 0 1 .53-.04c.91.25 1.88.38 2.91.38 5.64 0 10-4.13 10-9.7S17.64 2 12 2zm6 7.46-2.94 4.66a1.5 1.5 0 0 1-2.17.4l-2.34-1.75a.6.6 0 0 0-.72 0l-3.16 2.4c-.42.32-.97-.18-.69-.63l2.94-4.66a1.5 1.5 0 0 1 2.17-.4l2.34 1.75a.6.6 0 0 0 .72 0l3.16-2.4c.42-.32.97.18.69.63z"
              />
            </svg>
          </a>
        }
        @if (whatsapp(); as href) {
          <a
            [href]="href"
            target="_blank"
            rel="noopener"
            class="flex h-12 w-12 items-center justify-center rounded-full bg-[#25d366] text-white shadow-lg transition hover:scale-105"
            aria-label="Chat with us on WhatsApp"
          >
            <svg class="h-7 w-7" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path
                d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.14-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12.04 21.5h-.01a9.43 9.43 0 0 1-4.8-1.32l-.35-.2-3.57.94.95-3.48-.22-.36a9.4 9.4 0 0 1-1.44-5.02c0-5.2 4.24-9.44 9.45-9.44 2.52 0 4.9.99 6.68 2.77a9.38 9.38 0 0 1 2.76 6.68c0 5.21-4.24 9.44-9.45 9.44zm8.04-17.48A11.3 11.3 0 0 0 12.04.7C5.77.7.67 5.8.67 12.06c0 2 .52 3.96 1.52 5.68L.57 23.65l6.04-1.58a11.33 11.33 0 0 0 5.43 1.38h.01c6.27 0 11.37-5.1 11.37-11.37 0-3.04-1.18-5.89-3.34-8.04z"
              />
            </svg>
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
