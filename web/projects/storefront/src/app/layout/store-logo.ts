import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { BUILT_IN_MARK } from '../core/brand';
import { I18nStore } from '../core/i18n.store';
import { SettingsStore } from '../core/settings.store';

/** The uploaded logo, or a small ribbon bow with the shop's name until an admin uploads one. */
@Component({
  selector: 'sc-store-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center' },
  template: `
    @if (brand().logo_url; as logo) {
      <img [src]="logo" [alt]="i18n.storeName()" class="h-9 w-auto max-w-44 object-contain sm:h-10" />
    } @else {
      <img [src]="mark" alt="" width="36" height="36" class="h-9 w-9" />
      <span class="ml-2 text-xl font-bold">{{ i18n.storeName() }}</span>
    }
  `,
})
export class StoreLogoComponent {
  protected readonly mark = BUILT_IN_MARK;
  protected readonly brand = inject(SettingsStore).brand;
  protected readonly i18n = inject(I18nStore);
}
