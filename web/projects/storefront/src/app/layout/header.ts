import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { CategoryNode } from '../core/api.types';
import { AuthStore } from '../core/auth.store';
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
 * Logo, search and the shopper's own buttons in one row with the categories below. On phones the search field and
 * the shortcuts sit below the sticky row and scroll away with the page.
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
    <header class="sticky top-0 z-40 border-b border-line bg-cream">
      <div
        class="container-sc grid h-14 grid-cols-[1fr_auto_1fr] items-center gap-2 lg:h-16 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-8 xl:grid-cols-[1fr_minmax(0,36rem)_1fr]"
      >
        <div class="flex items-center lg:hidden">
          <button
            type="button"
            class="icon-btn -ml-2.5"
            [attr.aria-label]="'header.openMenu' | t"
            (click)="menuOpen.set(true)"
          >
            <sc-icon name="menu" class="size-6" />
          </button>
          <sc-language-toggle compact />
        </div>
        <a routerLink="/" class="min-w-0 justify-self-start"><sc-store-logo /></a>
        <sc-search-box class="hidden w-full lg:block" />
        <nav
          class="-mr-2.5 flex items-center justify-end lg:mr-0 lg:gap-1"
          [attr.aria-label]="'header.yourShop' | t"
        >
          <sc-language-toggle compact class="hidden lg:block" />
          <a
            routerLink="/track-order"
            class="icon-btn hidden lg:inline-flex"
            [attr.aria-label]="'topbar.track' | t"
            [title]="'topbar.track' | t"
          >
            <sc-icon name="package-search" class="size-6" />
          </a>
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
              class="icon-btn lg:w-auto lg:gap-2 lg:bg-brand-100 lg:px-5 lg:hover:bg-brand-200"
              [attr.aria-label]="i18n.t('header.openCart', { count: cart.count() })"
              (click)="cart.drawerOpen.set(true)"
            >
              <sc-icon name="shopping-bag" class="size-6 lg:size-5 lg:text-brand-500" />
              @if (cart.count() > 0) {
                <span class="count-badge lg:hidden">{{ cart.count() }}</span>
              }
              <span class="hidden text-sm font-bold tabular-nums lg:block">{{ cart.count() }}</span>
            </button>
            <sc-mini-cart />
          </div>
        </nav>
      </div>
      <sc-category-nav class="container-sc hidden lg:block" [categories]="categories()" />
    </header>

    <div class="space-y-3 pt-3 lg:hidden">
      <div class="container-sc"><sc-search-box /></div>
      <nav
        class="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-1"
        [attr.aria-label]="'header.shortcuts' | t"
      >
        <a
          routerLink="/one-click-order"
          class="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-brand-500 px-4 text-xs font-bold text-white"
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
  protected readonly compareEnabled = computed(() => this.store.settings().features.compare);
  protected readonly menuOpen = signal(false);
  protected readonly accountLabel = computed(() =>
    this.i18n.t(this.auth.isLoggedIn() ? 'header.account' : 'header.signIn'),
  );
}
