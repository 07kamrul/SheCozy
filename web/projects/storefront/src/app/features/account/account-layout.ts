import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';

const NAV = [
  { path: 'orders', label: 'account.orders', icon: 'package' },
  { path: 'returns', label: 'account.returns', icon: 'undo-2' },
  { path: 'wishlist', label: 'account.wishlist', icon: 'heart' },
  { path: 'addresses', label: 'account.addresses', icon: 'map-pin' },
  { path: 'affiliate', label: 'account.affiliate', icon: 'handshake' },
  { path: 'profile', label: 'account.profile', icon: 'user-round' },
] as const;

@Component({
  selector: 'sc-account-layout',
  imports: [IconComponent, RouterOutlet, RouterLink, RouterLinkActive, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-6 lg:py-8">
      <nav
        class="no-scrollbar -mx-4 mb-6 flex gap-2 overflow-x-auto border-b border-line px-4 pb-4 lg:mx-0 lg:px-0"
        aria-label="Account"
      >
        @for (item of nav; track item.path) {
          <a
            [routerLink]="item.path"
            routerLinkActive="bg-brand-500 text-white hover:bg-brand-600"
            #link="routerLinkActive"
            [class]="tab + (link.isActive ? '' : ' bg-brand-100 text-plum hover:bg-brand-200')"
          >
            <sc-icon [name]="item.icon" class="size-4" /> {{ item.label | t }}
          </a>
        }
        <button type="button" [class]="tab + ' text-muted hover:bg-brand-100'" (click)="logout()">
          <sc-icon name="log-out" class="size-4" /> {{ 'account.logout' | t }}
        </button>
      </nav>
      <router-outlet />
    </div>
  `,
})
export class AccountLayout {
  private readonly auth = inject(AuthStore);
  private readonly cart = inject(CartStore);
  private readonly router = inject(Router);
  protected readonly nav = NAV;
  protected readonly tab =
    'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-xs font-bold transition';

  protected async logout(): Promise<void> {
    await this.auth.logout();
    this.cart.reset();
    await this.router.navigateByUrl('/');
  }
}
