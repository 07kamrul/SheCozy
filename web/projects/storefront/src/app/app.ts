import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { BottomNavComponent } from './layout/bottom-nav';
import { CartDrawerComponent } from './layout/cart-drawer';
import { FloatingContactComponent } from './layout/floating-contact';
import { FooterComponent } from './layout/footer';
import { HeaderComponent } from './layout/header';
import { ToastHostComponent } from './layout/toast-host';
import { QuickAddDialogComponent } from './shared/quick-add-dialog';

@Component({
  selector: 'sc-root',
  imports: [
    RouterOutlet,
    HeaderComponent,
    FooterComponent,
    CartDrawerComponent,
    BottomNavComponent,
    ToastHostComponent,
    FloatingContactComponent,
    QuickAddDialogComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a
      href="#main"
      class="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[70] focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >Skip to content</a
    >
    <sc-header />
    <main id="main" class="min-h-[60vh] pb-16 lg:pb-0">
      <router-outlet />
    </main>
    <sc-footer />
    <sc-cart-drawer />
    <sc-floating-contact />
    <sc-bottom-nav />
    <sc-quick-add-dialog />
    <sc-toast-host />
  `,
})
export class App {}
