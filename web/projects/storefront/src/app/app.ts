import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { BottomNavComponent } from './layout/bottom-nav';
import { CartDrawerComponent } from './layout/cart-drawer';
import { FloatingContactComponent } from './layout/floating-contact';
import { FooterComponent } from './layout/footer';
import { HeaderComponent } from './layout/header';
import { TopBannerComponent } from './layout/top-banner';
import { ToastHostComponent } from './layout/toast-host';
import { QuickAddDialogComponent } from './shared/quick-add-dialog';
import { ImageSearchDialogComponent } from './shared/image-search/image-search-dialog';
import { ConsentBannerComponent } from './layout/consent-banner';
import { InstallPromptComponent } from './layout/install-prompt';
import { AffiliateRef } from './core/affiliate-ref';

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
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a
      href="#main"
      class="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[70] focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >Skip to content</a
    >
    <sc-top-banner />
    <sc-header />
    <main id="main" class="min-h-[60vh] pb-16 lg:pb-0">
      <router-outlet />
    </main>
    <sc-footer />
    <sc-cart-drawer />
    <sc-floating-contact />
    <sc-bottom-nav />
    <sc-quick-add-dialog />
    <sc-image-search-dialog />
    <sc-install-prompt />
    <sc-consent-banner />
    <sc-toast-host />
  `,
})
export class App {
  constructor() {
    // Starts capturing ?ref=CODE affiliate links as early as possible.
    inject(AffiliateRef);
  }
}
