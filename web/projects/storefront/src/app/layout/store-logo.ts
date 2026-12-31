import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { BUILT_IN_MARK } from '../core/brand';
import { I18nStore } from '../core/i18n.store';
import { SettingsStore } from '../core/settings.store';

/** The uploaded logo, or a small ribbon bow with the shop's name until an admin uploads one. */
@Component({
  selector: 'sc-store-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 items-center gap-2' },
  template: `
    @if (brand().logo_url; as logo) {
      <img
        [src]="logo"
        [alt]="i18n.storeName()"
        class="h-9 w-auto max-w-40 object-contain lg:h-12 lg:max-w-56"
      />
    } @else {
      <img
        [src]="mark"
        alt=""
        width="36"
        height="36"
        class="size-7 shrink-0 max-[359px]:hidden lg:size-8"
      />
      <span class="truncate font-serif text-[1.375rem] font-semibold text-plum lg:text-2xl">{{
        i18n.storeName()
      }}</span>
    }
  `,
})
export class StoreLogoComponent {
  protected readonly mark = BUILT_IN_MARK;
  protected readonly brand = inject(SettingsStore).brand;
  protected readonly i18n = inject(I18nStore);
}
