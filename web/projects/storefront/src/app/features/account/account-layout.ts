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
    <div class="container-sc py-7 lg:py-10">
      <!-- Luxury Velvet Plum Member Header -->
      <div
        class="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-linear-to-r from-plum via-brand-800 to-brand-700 p-6 text-white shadow-md sm:p-7"
      >
        <div>
          <p class="text-[11px] font-semibold uppercase tracking-[0.18em] text-champagne">
            {{ 'header.account' | t }}
          </p>
          <h1 class="mt-1 font-serif text-2xl font-semibold text-white sm:text-3xl">
            {{ auth.user()?.full_name || auth.user()?.phone || auth.user()?.email }}
          </h1>
          @if (auth.user()?.phone) {
            <p class="mt-0.5 font-mono text-xs text-brand-200/85">{{ auth.user()?.phone }}</p>
          }
        </div>
        <button
          type="button"
          class="inline-flex h-10 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white transition hover:bg-white/20"
          (click)="logout()"
        >
          <sc-icon name="log-out" class="size-4" /> {{ 'account.logout' | t }}
        </button>
      </div>

      <nav
        class="no-scrollbar -mx-4 mb-7 flex gap-2 overflow-x-auto border-b border-line/60 px-4 pb-4 lg:mx-0 lg:px-0"
        [attr.aria-label]="'header.account' | t"
      >
        @for (item of nav; track item.path) {
          <a
            [routerLink]="item.path"
            routerLinkActive="bg-brand-500 text-white shadow-sm hover:bg-brand-600"
            #link="routerLinkActive"
            [class]="
              tab +
              (link.isActive
                ? ''
                : ' border border-line/65 bg-white text-plum hover:border-brand-300 hover:bg-brand-50')
            "
          >
            <sc-icon [name]="item.icon" class="size-4" /> {{ item.label | t }}
          </a>
        }
      </nav>
      <router-outlet />
    </div>
  `,
})
export class AccountLayout {
  protected readonly auth = inject(AuthStore);
  private readonly cart = inject(CartStore);
  private readonly router = inject(Router);
  protected readonly nav = NAV;
  protected readonly tab =
    'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-xs font-semibold transition duration-200';

  protected async logout(): Promise<void> {
    await this.auth.logout();
    this.cart.reset();
    await this.router.navigateByUrl('/');
  }
}
