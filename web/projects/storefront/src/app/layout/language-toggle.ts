import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { I18nStore } from '../core/i18n.store';
import { TPipe } from '../core/t.pipe';

/** Dual pill EN / বাংলা language switcher matching the reference header toggle. */
@Component({
  selector: 'sc-language-toggle',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="inline-flex items-center rounded-full bg-gray-100 p-0.5 text-xs font-semibold"
      role="group"
      [attr.aria-label]="'header.language' | t"
    >
      <button
        type="button"
        lang="en"
        class="rounded-full px-2.5 py-0.5 transition"
        [class]="
          i18n.locale() === 'en'
            ? 'bg-brand-500 text-white shadow-sm'
            : 'text-ink hover:text-brand-600'
        "
        [attr.aria-pressed]="i18n.locale() === 'en'"
        (click)="i18n.set('en')"
      >
        English
      </button>
      <button
        type="button"
        lang="bn"
        class="rounded-full px-2.5 py-0.5 transition"
        [class]="
          i18n.locale() === 'bn'
            ? 'bg-brand-500 text-white shadow-sm'
            : 'text-ink hover:text-brand-600'
        "
        [attr.aria-pressed]="i18n.locale() === 'bn'"
        (click)="i18n.set('bn')"
      >
        বাংলা
      </button>
    </div>
  `,
})
export class LanguageToggleComponent {
  protected readonly i18n = inject(I18nStore);
}
