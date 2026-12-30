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
    <div class="container-sc py-6">
      <p class="mb-5 font-serif text-2xl">Hi, {{ auth.user()?.full_name || 'there' }}</p>
      <div class="grid gap-6 md:grid-cols-[220px_1fr]">
        <nav class="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-col md:px-0" aria-label="Account">
          @for (item of nav; track item.path) {
            <a
              [routerLink]="item.path"
              routerLinkActive="bg-brand-500 text-white hover:bg-brand-600"
              [routerLinkActiveOptions]="{ exact: false }"
              class="flex min-h-11 shrink-0 items-center gap-2.5 rounded-full px-4 text-sm font-semibold hover:bg-brand-100"
            >
              <sc-icon [name]="item.icon" class="size-5" /> {{ item.label | t }}
            </a>
          }
          <button
            type="button"
            class="flex min-h-11 shrink-0 items-center gap-2.5 rounded-full px-4 text-sm font-semibold text-muted hover:bg-brand-100"
            (click)="logout()"
          >
            <sc-icon name="log-out" class="size-5" /> {{ 'account.logout' | t }}
          </button>
        </nav>
        <section class="min-w-0"><router-outlet /></section>
      </div>
    </div>
  `,
})
export class AccountLayout {
  protected readonly auth = inject(AuthStore);
  private readonly cart = inject(CartStore);
  private readonly router = inject(Router);
  protected readonly nav = NAV;

  protected async logout(): Promise<void> {
    await this.auth.logout();
    this.cart.reset();
    await this.router.navigateByUrl('/');
  }
}
