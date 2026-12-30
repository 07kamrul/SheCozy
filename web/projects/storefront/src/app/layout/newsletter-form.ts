import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../core/api';
import { I18nStore } from '../core/i18n.store';
import { ContentService } from '../core/services';
import { TPipe } from '../core/t.pipe';
import { Toasts } from '../core/toasts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Newsletter sign-up: one e-mail field with its button inside. */
@Component({
  selector: 'sc-newsletter-form',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="relative max-w-md" (submit)="subscribe($event, email)">
      <input
        #email
        type="email"
        required
        autocomplete="email"
        [placeholder]="'footer.emailPlaceholder' | t"
        [attr.aria-label]="'footer.emailPlaceholder' | t"
        class="h-12 w-full rounded-full border pl-5 pr-28 text-base outline-none transition focus:ring-3 sm:text-sm"
        [class]="
          dark()
            ? 'border-white/40 bg-white/10 text-white placeholder:text-white/70 focus:border-white focus:ring-white/20'
            : 'border-field bg-white placeholder:text-gray-400 focus:border-brand-500 focus:ring-brand-100'
        "
      />
      <button
        class="absolute inset-y-1 right-1 rounded-full bg-brand-500 px-5 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:opacity-60"
        [disabled]="sending()"
      >
        {{ 'footer.join' | t }}
      </button>
    </form>
  `,
})
export class NewsletterFormComponent {
  private readonly content = inject(ContentService);
  private readonly i18n = inject(I18nStore);
  private readonly toasts = inject(Toasts);

  /** For use on the dark footer. */
  readonly dark = input(false);
  protected readonly sending = signal(false);

  protected async subscribe(event: Event, field: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const email = field.value.trim();
    if (!EMAIL_RE.test(email)) {
      this.toasts.error(this.i18n.t('newsletter.invalid'));
      return;
    }
    this.sending.set(true);
    try {
      await firstValueFrom(this.content.subscribe(email));
      field.value = '';
      this.toasts.success(this.i18n.t('newsletter.done'));
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.sending.set(false);
    }
  }
}
