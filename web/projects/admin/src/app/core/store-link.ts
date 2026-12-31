import { Injectable, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { Api } from '@shecozy/core/api';

/** Where shoppers see the store. The server knows the address (SC_STOREFRONT_URL). */
@Injectable({ providedIn: 'root' })
export class StoreLink {
  private readonly api = inject(Api);
  private readonly storefront = rxResource({
    stream: () => this.api.get<{ url: string }>('/admin/storefront'),
  });

  /** Null until the address is known, or when it is not a web address. */
  readonly home = computed(() => {
    const url = this.storefront.hasValue() ? this.storefront.value().url : '';
    return /^https?:\/\//.test(url) ? url : null;
  });

  product(slug: string): string | null {
    const home = this.home();
    return home && `${home}/product/${encodeURIComponent(slug)}`;
  }
}
