import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthStore } from '../../core/auth.store';
import { CartStore } from '../../core/cart.store';

const NAV = [
  { path: 'orders', label: 'My orders', icon: '📦' },
  { path: 'wishlist', label: 'Wishlist', icon: '♡' },
  { path: 'addresses', label: 'Addresses', icon: '📍' },
  { path: 'profile', label: 'Profile', icon: '👤' },
] as const;

@Component({
  selector: 'sc-account-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-6">
      <p class="mb-4 text-lg">
        Hi, <b>{{ auth.user()?.full_name || 'there' }}</b> 👋
      </p>
      <div class="grid gap-6 md:grid-cols-[220px_1fr]">
        <nav class="flex gap-2 overflow-x-auto md:flex-col" aria-label="Account">
          @for (item of nav; track item.path) {
            <a
              [routerLink]="item.path"
              routerLinkActive="bg-brand-500 text-white"
              [routerLinkActiveOptions]="{ exact: false }"
              class="shrink-0 rounded-lg px-4 py-2 text-sm font-semibold hover:bg-brand-50"
              >{{ item.icon }} {{ item.label }}</a
            >
          }
          <button
            class="shrink-0 rounded-lg px-4 py-2 text-left text-sm font-semibold text-muted hover:bg-brand-50"
            (click)="logout()"
          >
            ↩ Log out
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
