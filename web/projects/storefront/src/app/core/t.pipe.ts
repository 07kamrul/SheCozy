import { Pipe, PipeTransform, inject } from '@angular/core';

import { I18nStore } from './i18n.store';
import { MessageKey } from './i18n/en';

/** `{{ 'nav.home' | t }}`. Impure so it re-evaluates when the locale signal changes. */
@Pipe({ name: 't', pure: false })
export class TPipe implements PipeTransform {
  private readonly i18n = inject(I18nStore);

  transform(key: MessageKey, params?: Readonly<Record<string, string | number>>): string {
    return this.i18n.t(key, params);
  }
}
