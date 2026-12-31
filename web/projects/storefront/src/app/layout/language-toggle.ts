import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  inject,
  input,
} from '@angular/core';

import { I18nStore, Locale } from '../core/i18n.store';
import { TPipe } from '../core/t.pipe';

interface Language {
  code: Locale;
  name: string;
}

/** Each language is written in itself, so people find theirs whatever the page is in. */
const LANGUAGES: readonly Language[] = [
  { code: 'en', name: 'English' },
  { code: 'bn', name: 'বাংলা' },
];

/** Switches between English and Bangla: both names side by side, or only the other one where space is tight. */
@Component({
  selector: 'sc-language-toggle',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (compact()) {
      <button
        type="button"
        class="inline-flex h-11 items-center rounded-full px-2.5 font-bangla-label text-xs font-semibold text-plum transition hover:border-brand-500 hover:text-brand-600 lg:border lg:border-line lg:px-3.5"
        [lang]="other().code"
        (click)="i18n.set(other().code)"
      >
        {{ other().name }}
      </button>
    } @else {
      <div
        class="inline-flex items-center rounded-full bg-brand-50 p-0.5 font-bangla-label text-xs font-semibold"
        role="group"
        [attr.aria-label]="'header.language' | t"
      >
        @for (language of languages; track language.code) {
          @let on = i18n.locale() === language.code;
          <button
            type="button"
            class="rounded-full px-3 py-1 transition"
            [class]="on ? 'bg-white text-brand-600 shadow-sm' : 'text-ink hover:text-brand-600'"
            [lang]="language.code"
            [attr.aria-pressed]="on"
            (click)="i18n.set(language.code)"
          >
            {{ language.name }}
          </button>
        }
      </div>
    }
  `,
})
export class LanguageToggleComponent {
  protected readonly i18n = inject(I18nStore);
  readonly compact = input(false, { transform: booleanAttribute });
  protected readonly languages = LANGUAGES;
  protected readonly other = computed(() =>
    LANGUAGES.find((language) => language.code !== this.i18n.locale())!,
  );
}
