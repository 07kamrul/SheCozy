import { Pipe, PipeTransform, inject } from '@angular/core';

import { I18nStore, Params } from './i18n.store';
import { MessageKey } from './i18n/en';
import { Message } from './i18n/message';

/** `{{ 'nav.home' | t }}` or `{{ text.title | t }}`. Impure so it re-evaluates when the locale signal changes. */
@Pipe({ name: 't', pure: false })
export class TPipe implements PipeTransform {
  private readonly i18n = inject(I18nStore);

  transform(text: MessageKey | Message, params?: Params): string {
    return this.i18n.t(text, params);
  }
}
