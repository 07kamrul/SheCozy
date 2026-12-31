import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { BottomNavComponent } from './layout/bottom-nav';
import { CartDrawerComponent } from './layout/cart-drawer';
import { FloatingContactComponent } from './layout/floating-contact';
import { FooterComponent } from './layout/footer';
import { HeaderComponent } from './layout/header';
import { TopBannerComponent } from './layout/top-banner';
import { ToastHostComponent } from './layout/toast-host';
import { LoadFailedComponent } from './shared/load-failed';
import { QuickAddDialogComponent } from './shared/quick-add-dialog';
import { QuickAddStore } from './shared/quick-add.store';
import { ImageSearchDialogComponent } from './shared/image-search/image-search-dialog';
import { ImageSearchStore } from './shared/image-search/image-search.store';
import { ConsentBannerComponent } from './layout/consent-banner';
import { InstallPromptComponent } from './layout/install-prompt';
import { AffiliateRef } from './core/affiliate-ref';
import { CartStore } from './core/cart.store';
import { TPipe } from './core/t.pipe';

@Component({
  selector: 'sc-root',
  imports: [
    RouterOutlet,
    HeaderComponent,
    TopBannerComponent,
    FooterComponent,
    CartDrawerComponent,
    BottomNavComponent,
    ToastHostComponent,
    FloatingContactComponent,
    QuickAddDialogComponent,
    ImageSearchDialogComponent,
    ConsentBannerComponent,
    InstallPromptComponent,
    LoadFailedComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a
      href="#main"
      class="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[70] focus:rounded-full focus:bg-white focus:px-4 focus:py-2"
      >{{ 'common.skip' | t }}</a
    >
    <sc-top-banner />
    <sc-header />
    <main id="main" class="min-h-[80vh]">
      <router-outlet />
    </main>
    <sc-footer />
    <sc-floating-contact />
    <sc-bottom-nav />
    <!-- Their code comes once the page is ready, so that the first page opens sooner. -->
    @defer (when cart.drawerOpen(); prefetch on idle) {
      <sc-cart-drawer />
    } @error {
      <sc-load-failed />
    }
    @defer (when quickAdd.product(); prefetch on idle) {
      <sc-quick-add-dialog />
    } @error {
      <sc-load-failed />
    }
    @defer (when imageSearch.open(); prefetch on idle) {
      <sc-image-search-dialog />
    } @error {
      <sc-load-failed />
    }
    <sc-install-prompt />
    <sc-consent-banner />
    <sc-toast-host />
  `,
})
export class App {
  protected readonly cart = inject(CartStore);
  protected readonly quickAdd = inject(QuickAddStore);
  protected readonly imageSearch = inject(ImageSearchStore);

  constructor() {
    // Starts capturing ?ref=CODE affiliate links as early as possible.
    inject(AffiliateRef);
  }
}
