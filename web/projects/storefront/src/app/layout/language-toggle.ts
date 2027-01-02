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
      <div
        class="inline-flex items-center rounded-full border border-line/70 bg-white p-[2px] font-bangla-label text-[11px] font-semibold shadow-xs"
        role="group"
        [attr.aria-label]="'header.language' | t"
      >
        @for (language of languages; track language.code) {
          @let on = i18n.locale() === language.code;
          <button
            type="button"
            class="rounded-full px-2.5 py-0.5 leading-tight transition pointer-coarse:min-h-10"
            [class]="on ? 'bg-brand-500 text-white shadow-xs' : 'text-plum hover:text-brand-500'"
            [lang]="language.code"
            [attr.aria-pressed]="on"
            (click)="i18n.set(language.code)"
          >
            {{ language.name }}
          </button>
        }
      </div>
    } @else {
      <div
        class="inline-flex items-center rounded-full border border-line/70 bg-white p-[2px] font-bangla-label text-xs font-semibold shadow-xs"
        role="group"
        [attr.aria-label]="'header.language' | t"
      >
        @for (language of languages; track language.code) {
          @let on = i18n.locale() === language.code;
          <button
            type="button"
            class="rounded-full px-3 py-1 transition"
            [class]="on ? 'bg-brand-500 text-white shadow-xs' : 'text-plum hover:text-brand-500'"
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
