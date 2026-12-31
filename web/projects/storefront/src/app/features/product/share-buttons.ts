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

import { I18nStore } from '../../core/i18n.store';
import { facebookShareLink, whatsappLink } from '../../core/share-links';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { IconComponent } from '../../shared/icon';

/** S10: native share sheet when available, otherwise Facebook / WhatsApp / copy link. */
@Component({
  selector: 'sc-share-buttons',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center text-sm font-semibold' },
  template: `
    @if (canNativeShare()) {
      <button
        type="button"
        class="inline-flex min-h-11 items-center gap-2 transition hover:text-brand-600"
        (click)="nativeShare()"
      >
        <sc-icon name="share-2" />{{ 'share.label' | t }}
      </button>
    } @else {
      <span class="mr-1">{{ 'share.label' | t }}</span>
      <a
        [href]="facebook()"
        target="_blank"
        rel="noopener noreferrer"
        class="icon-btn"
        [attr.aria-label]="'share.facebook' | t"
      >
        <sc-icon name="facebook" />
      </a>
      <a
        [href]="whatsapp()"
        target="_blank"
        rel="noopener noreferrer"
        class="icon-btn"
        [attr.aria-label]="'share.whatsapp' | t"
      >
        <sc-icon name="whatsapp" />
      </a>
      <button
        type="button"
        class="icon-btn"
        [attr.aria-label]="(isCopied() ? 'share.copied' : 'share.copy') | t"
        (click)="copy()"
      >
        <sc-icon [name]="isCopied() ? 'check' : 'copy'" />
      </button>
    }
  `,
})
export class ShareButtonsComponent {
  readonly title = input.required<string>();
  /** Path of the page to share, e.g. /product/soft-bra */
  readonly path = input.required<string>();

  private readonly document = inject(DOCUMENT);
  private readonly i18n = inject(I18nStore);
  private readonly toasts = inject(Toasts);
  protected readonly canNativeShare = signal(false);
  protected readonly isCopied = signal(false);

  protected readonly url = computed(() => (this.document.location?.origin ?? '') + this.path());
  protected readonly facebook = computed(() => facebookShareLink(this.url()));
  protected readonly whatsapp = computed(() => whatsappLink('', `${this.title()} ${this.url()}`));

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
        this.toasts.error(this.i18n.t('share.failed'));
    }
  }

  protected async copy(): Promise<void> {
    try {
      await this.document.defaultView!.navigator.clipboard.writeText(this.url());
      this.isCopied.set(true);
      this.toasts.success(this.i18n.t('share.copied'));
    } catch {
      this.toasts.error(this.i18n.t('share.copyFailed'));
    }
  }
}
