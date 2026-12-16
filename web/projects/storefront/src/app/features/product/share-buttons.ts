import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import { facebookShareLink, whatsappLink } from '../../core/share-links';
import { Toasts } from '../../core/toasts';

/** S10: native share sheet when available, otherwise Facebook / WhatsApp / copy link. */
@Component({
  selector: 'sc-share-buttons',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mt-4 flex flex-wrap items-center gap-2 text-sm">
      <span class="font-semibold text-muted">Share:</span>
      @if (canNativeShare()) {
        <button class="btn border border-line px-3 py-1.5" (click)="nativeShare()">
          <span aria-hidden="true">↗</span> Share
        </button>
      } @else {
        <a
          [href]="facebook()"
          target="_blank"
          rel="noopener"
          class="btn bg-[#1877f2] px-3 py-1.5 text-white hover:opacity-90"
          aria-label="Share on Facebook"
          >Facebook</a
        >
        <a
          [href]="whatsapp()"
          target="_blank"
          rel="noopener"
          class="btn bg-[#25d366] px-3 py-1.5 text-white hover:opacity-90"
          aria-label="Share on WhatsApp"
          >WhatsApp</a
        >
        <button class="btn border border-line px-3 py-1.5" (click)="copy()">
          {{ copied() ? 'Copied ✓' : 'Copy link' }}
        </button>
      }
    </div>
  `,
})
export class ShareButtonsComponent {
  readonly title = input.required<string>();
  /** Path of the page to share, e.g. /product/soft-bra */
  readonly path = input.required<string>();

  private readonly document = inject(DOCUMENT);
  private readonly toasts = inject(Toasts);
  protected readonly canNativeShare = signal(false);
  protected readonly copied = signal(false);

  protected readonly url = computed(
    () => (this.document.location?.origin ?? '') + this.path(),
  );
  protected readonly facebook = computed(() => facebookShareLink(this.url()));
  protected readonly whatsapp = computed(() =>
    whatsappLink('', `${this.title()} ${this.url()}`),
  );

  constructor() {
    // Decided after hydration so server and first client render match.
    afterNextRender(() => {
      const nav = this.document.defaultView?.navigator;
      this.canNativeShare.set(typeof nav?.share === 'function');
    });
  }

  protected async nativeShare(): Promise<void> {
    try {
      await this.document.defaultView!.navigator.share({ title: this.title(), url: this.url() });
    } catch (err) {
      // AbortError = the shopper closed the sheet; not an error worth reporting.
      if (!(err instanceof DOMException && err.name === 'AbortError'))
        this.toasts.error('Could not open the share menu.');
    }
  }

  protected async copy(): Promise<void> {
    try {
      await this.document.defaultView!.navigator.clipboard.writeText(this.url());
      this.copied.set(true);
      this.toasts.success('Link copied');
    } catch {
      this.toasts.error('Could not copy the link. Please copy it from the address bar.');
    }
  }
}
