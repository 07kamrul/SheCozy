import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { CategoryNode } from '../core/api.types';
import { AuthStore } from '../core/auth.store';
import { telLink } from '../core/brand';
import { CartStore } from '../core/cart.store';
import { CompareStore } from '../core/compare.store';
import { I18nStore } from '../core/i18n.store';
import { CatalogService } from '../core/services';
import { SettingsStore } from '../core/settings.store';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from '../shared/icon';
import { LoadFailedComponent } from '../shared/load-failed';
import { CategoryNavComponent } from './category-nav';
import { LanguageToggleComponent } from './language-toggle';
import { MenuDrawerComponent } from './menu-drawer';
import { MiniCartComponent } from './mini-cart';
import { NotificationBellComponent } from './notification-bell';
import { SearchBoxComponent } from './search-box';
import { StoreLogoComponent } from './store-logo';

/**
 * Logo in the middle, search on the left, account and cart on the right. On phones the search field and the
 * shortcuts sit below the sticky row and scroll away with the page.
 */
@Component({
  selector: 'sc-header',
  imports: [
    CategoryNavComponent,
    IconComponent,
    LanguageToggleComponent,
    LoadFailedComponent,
    MenuDrawerComponent,
    MiniCartComponent,
    NotificationBellComponent,
    RouterLink,
    SearchBoxComponent,
    StoreLogoComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="hidden border-b border-line text-[13px] lg:block">
      <div class="container-sc flex h-11 items-center justify-between gap-6">
        <div class="flex items-center gap-6">
          <a
            routerLink="/track-order"
            class="inline-flex items-center gap-1.5 hover:text-brand-600"
          >
            <sc-icon name="package-search" class="size-4 text-brand-400" />{{ 'topbar.track' | t }}
          </a>
          @if (brand().phone; as phone) {
            <a
              [href]="telLink(phone)"
              class="inline-flex items-center gap-1.5 hover:text-brand-600"
            >
              <sc-icon name="phone" class="size-4 text-brand-400" />{{ phone }}
            </a>
          }
        </div>
        <div class="flex items-center gap-5">
          @if (!auth.isLoggedIn()) {
            <a routerLink="/login" class="hover:text-brand-600">{{ 'header.signIn' | t }}</a>
            <a routerLink="/register" class="font-semibold text-brand-600 hover:underline">{{
              'header.register' | t
            }}</a>
          }
          <sc-language-toggle />
        </div>
      </div>
    </div>

    <header class="sticky top-0 z-40 border-b border-line bg-cream/95 backdrop-blur">
      <div
        class="container-sc grid h-14 grid-cols-[1fr_auto_1fr] items-center gap-2 lg:h-20 lg:gap-8"
      >
        <div class="flex items-center">
          <button
            type="button"
            class="icon-btn -ml-2.5 lg:hidden"
            [attr.aria-label]="'header.openMenu' | t"
            (click)="menuOpen.set(true)"
          >
            <sc-icon name="menu" class="size-6" />
          </button>
          <sc-language-toggle compact class="lg:hidden" />
          <sc-search-box class="hidden w-full max-w-sm lg:block" />
        </div>
        <a routerLink="/" class="min-w-0"><sc-store-logo /></a>
        <nav
          class="-mr-2.5 flex items-center justify-end"
          [attr.aria-label]="'header.yourShop' | t"
        >
          <a
            [routerLink]="auth.isLoggedIn() ? '/account' : '/login'"
            class="icon-btn hidden sm:inline-flex"
            [attr.aria-label]="accountLabel()"
            [title]="accountLabel()"
          >
            <sc-icon name="user-round" class="size-6" />
          </a>
          <a
            routerLink="/account/wishlist"
            class="icon-btn"
            [attr.aria-label]="'header.wishlist' | t"
            [title]="'header.wishlist' | t"
          >
            <sc-icon name="heart" class="size-6" />
          </a>
          @if (compareEnabled()) {
            <a
              routerLink="/compare"
              class="icon-btn hidden sm:inline-flex"
              [attr.aria-label]="
                ('header.compare' | t) + (compare.count() ? ', ' + compare.count() : '')
              "
              [title]="'header.compare' | t"
            >
              <sc-icon name="arrow-left-right" class="size-6" />
              @if (compare.count() > 0) {
                <span class="count-badge">{{ compare.count() }}</span>
              }
            </a>
          }
          <sc-notification-bell class="hidden sm:block" />
          <div class="group/cart relative">
            <button
              type="button"
              class="icon-btn"
              [attr.aria-label]="i18n.t('header.openCart', { count: cart.count() })"
              (click)="cart.drawerOpen.set(true)"
            >
              <sc-icon name="shopping-bag" class="size-6" />
              @if (cart.count() > 0) {
                <span class="count-badge">{{ cart.count() }}</span>
              }
            </button>
            <sc-mini-cart />
          </div>
        </nav>
      </div>
      <sc-category-nav class="hidden lg:block" [categories]="categories()" />
    </header>

    <div class="space-y-3 pt-3 lg:hidden">
      <div class="container-sc"><sc-search-box /></div>
      <nav
        class="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1 sm:px-6"
        [attr.aria-label]="'header.shortcuts' | t"
      >
        <a
          routerLink="/one-click-order"
          class="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-brand-500 px-4 text-sm font-semibold text-white"
        >
          <sc-icon name="zap" class="size-4" />{{ 'header.oneClickOrder' | t }}
        </a>
        @for (category of categories(); track category.id) {
          <a [routerLink]="['/category', category.slug]" class="chip">{{
            i18n.pick(category.name_en, category.name_bn)
          }}</a>
        }
        <a routerLink="/track-order" class="chip">{{ 'topbar.track' | t }}</a>
        <a routerLink="/blog" class="chip">{{ 'header.blog' | t }}</a>
      </nav>
    </div>

    @defer (when menuOpen(); prefetch on idle) {
      @if (menuOpen()) {
        <sc-menu-drawer [categories]="categories()" (closed)="menuOpen.set(false)" />
      }
    } @error {
      <sc-load-failed />
    }
  `,
})
export class HeaderComponent {
  protected readonly auth = inject(AuthStore);
  protected readonly cart = inject(CartStore);
  protected readonly categories = toSignal(
    inject(CatalogService)
      .categoryTree()
      .pipe(catchError(() => of([] as CategoryNode[]))),
    { initialValue: [] as CategoryNode[] },
  );
  protected readonly i18n = inject(I18nStore);
  protected readonly compare = inject(CompareStore);
  private readonly store = inject(SettingsStore);
  protected readonly brand = this.store.brand;
  protected readonly telLink = telLink;
  protected readonly compareEnabled = computed(() => this.store.settings().features.compare);
  protected readonly menuOpen = signal(false);
  protected readonly accountLabel = computed(() =>
    this.i18n.t(this.auth.isLoggedIn() ? 'header.account' : 'header.signIn'),
  );
}
