import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { I18nStore } from '../core/i18n.store';
import { TPipe } from '../core/t.pipe';

/** EN ⇄ বাংলা switch; shows the language you will switch to. */
@Component({
  selector: 'sc-language-toggle',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="rounded border border-current px-2 py-0.5 text-xs font-semibold hover:text-brand-400"
      [attr.aria-label]="'header.language' | t"
      [attr.lang]="i18n.locale() === 'en' ? 'bn' : 'en'"
      (click)="i18n.toggle()"
    >
      {{ i18n.locale() === 'en' ? 'বাংলা' : 'English' }}
    </button>
  `,
})
export class LanguageToggleComponent {
  protected readonly i18n = inject(I18nStore);
}
