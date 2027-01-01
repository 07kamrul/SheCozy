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
import { WishlistStore } from '../core/wishlist.store';
import { IconComponent } from '../shared/icon';
import { ImageSearchStore } from '../shared/image-search/image-search.store';
import { LoadFailedComponent } from '../shared/load-failed';
import { CategoryNavComponent } from './category-nav';
import { LanguageToggleComponent } from './language-toggle';
import { MenuDrawerComponent } from './menu-drawer';
import { MiniCartComponent } from './mini-cart';
import { NotificationBellComponent } from './notification-bell';
import { SearchBoxComponent } from './search-box';
import { StoreLogoComponent } from './store-logo';

/**
 * brashopbd.com-style header: Top utility bar (language pill, phone, wishlist/cart counts, login/signup, track order),
 * unified desktop logo + search + 1-Click Order pill + Blog ribbon + category nav, and compact mobile bar.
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
    <!-- Top Utility Row -->
    <div class="border-b border-[#f0f1f6] bg-white">
      <div class="container-sc flex min-h-[30px] items-center justify-between gap-3 py-1">
        <sc-language-toggle compact />

        <div class="flex items-center gap-3 text-[12.5px] font-semibold text-[#222222]">
          <a
            routerLink="/track-order"
            class="inline-flex items-center gap-1 transition hover:text-bs-util"
          >
            <sc-icon name="package-search" class="size-3.5 text-bs-util" />
            <span>{{ 'topbar.track' | t }}</span>
          </a>

          @if (brand().phone; as phone) {
            <a
              [href]="telLink(phone)"
              class="hidden items-center gap-1 transition hover:text-bs-util lg:inline-flex"
            >
              <sc-icon name="phone" class="size-3.5 text-bs-util" />
              <span>{{ phone }}</span>
            </a>
          }

          <a
            routerLink="/account/wishlist"
            class="hidden items-center gap-1 transition hover:text-bs-util lg:inline-flex"
          >
            <sc-icon name="heart" class="size-3.5 text-bs-util" />
            <span>{{ 'header.wishlist' | t }}</span>
            <span
              class="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-bs-util px-1 text-[10px] font-bold text-white"
              >{{ wishlist.ids().size }}</span
            >
          </a>

          <div class="group/cart relative hidden lg:block">
            <a
              routerLink="/cart"
              class="inline-flex items-center gap-1 transition hover:text-bs-util"
              [attr.aria-label]="i18n.t('header.openCart', { count: cart.count() })"
            >
              <sc-icon name="shopping-bag" class="size-3.5 text-bs-util" />
              <span>{{ 'nav.cart' | t }}</span>
              <span
                class="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-bs-util px-1 text-[10px] font-bold text-white"
                >{{ cart.count() }}</span
              >
            </a>
            <sc-mini-cart />
          </div>

          @if (auth.isLoggedIn()) {
            <a
              routerLink="/account"
              class="hidden items-center gap-1 transition hover:text-bs-util lg:inline-flex"
            >
              <sc-icon name="user-round" class="size-3.5 text-bs-util" />
              <span>{{ 'header.account' | t }}</span>
            </a>
            <sc-notification-bell class="hidden lg:block" />
          } @else {
            <a
              routerLink="/users/login"
              class="hidden items-center gap-1 transition hover:text-bs-util lg:inline-flex"
            >
              <span>{{ 'header.signIn' | t }}</span>
            </a>
            <span class="hidden text-[#d1d5db] lg:inline">|</span>
            <a
              routerLink="/users/registration"
              class="hidden items-center gap-1 transition hover:text-bs-util lg:inline-flex"
            >
              <span>{{ i18n.locale() === 'bn' ? 'সাইন আপ' : 'Sign Up' }}</span>
            </a>
          }
        </div>
      </div>
    </div>

    <!-- Main Sticky Header -->
    <header class="sticky top-0 z-40 border-b border-[#f0f0f0] bg-white shadow-xs">
      <!-- Desktop unified bar -->
      <div
        class="container-sc hidden min-h-[63px] flex-wrap items-center gap-x-3 gap-y-2 py-2 lg:flex xl:flex-nowrap"
      >
        <a routerLink="/" class="shrink-0"><sc-store-logo /></a>

        <sc-search-box class="w-[240px] shrink-0 xl:w-[295px]" />

        <a
          routerLink="/one-click-order"
          class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-linear-to-br from-bs-cta to-bs-cta-end px-4 py-1.5 text-[13px] font-bold text-white shadow-[0_4px_12px_rgba(230,0,103,0.25)] transition hover:brightness-95"
        >
          <sc-icon name="zap" class="size-3.5" />
          <span class="flex items-baseline gap-0.5 leading-none">
            @if (i18n.locale() === 'bn') {
              <span class="text-[1.4em] font-black leading-none">১</span>
              <span>ক্লিকেই অর্ডার</span>
            } @else {
              <span class="text-[1.3em] font-black leading-none">1</span>
              <span>-Click Order</span>
            }
          </span>
        </a>

        <a
          routerLink="/blog"
          class="inline-flex shrink-0 items-center gap-1.5 rounded-[4px] bg-bs-cta px-4 py-2 text-[11.5px] font-bold text-white shadow-xs transition hover:bg-bs-hover"
        >
          <sc-icon name="book-open" class="size-3.5" />
          <span>{{ 'header.blog' | t }}</span>
        </a>

        <sc-category-nav class="min-w-0 flex-1" [categories]="categories()" />
      </div>

      <!-- Mobile compact bar -->
      <div class="container-sc flex h-13 items-center justify-between gap-2 lg:hidden">
        <div class="flex items-center gap-1">
          <button
            type="button"
            class="icon-btn -ml-2 size-9"
            [attr.aria-label]="'header.openMenu' | t"
            (click)="menuOpen.set(true)"
          >
            <sc-icon name="menu" class="size-5" />
          </button>
          <a routerLink="/" class="min-w-0"><sc-store-logo /></a>
        </div>

        <div class="flex items-center gap-2">
          @if (imageSearchEnabled()) {
            <button
              type="button"
              class="flex flex-col items-center justify-center px-1 text-bs-search"
              [attr.aria-label]="'search.byPhoto' | t"
              (click)="imageSearch.show()"
            >
              <sc-icon name="camera" class="size-5" />
              <span class="text-[9px] font-bold leading-none">{{
                i18n.locale() === 'bn' ? 'ছবি দিয়ে খুঁজুন' : 'Search by image'
              }}</span>
            </button>
          }
          <button
            type="button"
            class="icon-btn size-9"
            [attr.aria-label]="'search.label' | t"
            (click)="mobileSearchOpen.set(!mobileSearchOpen())"
          >
            <sc-icon name="search" class="size-5" />
          </button>
        </div>
      </div>

      @if (mobileSearchOpen()) {
        <div class="container-sc border-t border-[#f0f1f6] py-2 lg:hidden">
          <sc-search-box />
        </div>
      }

      <!-- Mobile horizontal category bar -->
      <nav
        class="no-scrollbar flex items-center gap-2 overflow-x-auto border-t border-[#f0f0f0] bg-white px-3 py-2 lg:hidden"
        [attr.aria-label]="'header.shortcuts' | t"
      >
        <a
          routerLink="/one-click-order"
          class="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-linear-to-br from-bs-cta to-bs-cta-end px-3 text-[11.5px] font-bold text-white shadow-xs"
        >
          <sc-icon name="zap" class="size-3.5" />{{ 'header.oneClickOrder' | t }}
        </a>
        <a
          routerLink="/blog"
          class="inline-flex h-8 shrink-0 items-center gap-1 rounded-[4px] bg-bs-cta px-3 text-[11.5px] font-bold text-white"
        >
          <sc-icon name="book-open" class="size-3.5" />{{ 'header.blog' | t }}
        </a>
        @for (category of categories(); track category.id) {
          <a
            [routerLink]="['/category', category.slug]"
            class="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full border border-[#e5e7eb] bg-[#f8f9fa] px-3 text-[11.5px] font-semibold text-[#222222]"
            >{{ i18n.pick(category.name_en, category.name_bn) }}</a
          >
        }
      </nav>
    </header>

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
  protected readonly wishlist = inject(WishlistStore);
  protected readonly imageSearch = inject(ImageSearchStore);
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
  protected readonly imageSearchEnabled = computed(
    () => this.store.settings().features.image_search,
  );
  protected readonly menuOpen = signal(false);
  protected readonly mobileSearchOpen = signal(false);
  protected readonly accountLabel = computed(() =>
    this.i18n.t(this.auth.isLoggedIn() ? 'header.account' : 'header.signIn'),
  );
}
