import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { CategoryNode } from '../core/api.types';
import { AuthStore } from '../core/auth.store';
import { telLink } from '../core/brand';
import { CartStore } from '../core/cart.store';
import { CompareStore } from '../core/compare.store';
import { NumPipe } from '../core/format';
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
 * Editorial luxury boutique header: soft silk utility bar (language toggle, track order, hotline,
 * wishlist, bag with mini-cart, account), frosted sticky desktop navigation bar with rounded search,
 * 1-Click Order pill, editorial Journal link, and refined mobile bar.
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
    NumPipe,
    RouterLink,
    SearchBoxComponent,
    StoreLogoComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Top Utility Strip -->
    <div class="hidden border-b border-line/50 bg-brand-50/90 lg:block">
      <div class="container-sc flex min-h-[34px] items-center justify-between gap-3 py-1">
        <div class="flex items-center gap-3">
          <sc-language-toggle compact />
          <span
            class="hidden items-center gap-1.5 text-[11.5px] font-medium text-muted md:inline-flex"
          >
            <sc-icon name="package" class="size-3.5 text-brand-400" />
            <span>{{
              i18n.locale() === 'bn'
                ? '১০০% গোপনীয় সাধারণ বাক্সে ডেলিভারি'
                : '100% Discreet Plain-Box Delivery'
            }}</span>
          </span>
        </div>

        <div class="flex items-center gap-3.5 text-[12px] font-semibold text-plum">
          <a
            routerLink="/track-order"
            class="inline-flex items-center gap-1.5 transition hover:text-brand-500"
          >
            <sc-icon name="package-search" class="size-3.5 text-brand-400" />
            <span>{{ 'topbar.track' | t }}</span>
          </a>

          @if (brand().phone; as phone) {
            <a
              [href]="telLink(phone)"
              class="hidden items-center gap-1.5 transition hover:text-brand-500 lg:inline-flex"
            >
              <sc-icon name="phone" class="size-3.5 text-brand-400" />
              <span>{{ phone }}</span>
            </a>
          }

          <a
            routerLink="/account/wishlist"
            class="hidden items-center gap-1.5 transition hover:text-brand-500 lg:inline-flex"
          >
            <sc-icon name="heart" class="size-3.5 text-brand-400" />
            <span>{{ 'header.wishlist' | t }}</span>
            <span
              class="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-100 px-1 text-[10px] font-bold text-brand-500 tabular-nums"
              >{{ wishlist.ids().size | num }}</span
            >
          </a>

          <div class="group/cart relative hidden lg:block">
            <a
              routerLink="/cart"
              class="inline-flex items-center gap-1.5 transition hover:text-brand-500"
              [attr.aria-label]="i18n.t('header.openCart', { count: cart.count() })"
            >
              <sc-icon name="shopping-bag" class="size-3.5 text-brand-400" />
              <span>{{ 'nav.cart' | t }}</span>
              <span
                class="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white tabular-nums"
                >{{ cart.count() | num }}</span
              >
            </a>
            <sc-mini-cart />
          </div>

          @if (auth.isLoggedIn()) {
            <a
              routerLink="/account"
              class="hidden items-center gap-1.5 transition hover:text-brand-500 lg:inline-flex"
            >
              <sc-icon name="user-round" class="size-3.5 text-brand-400" />
              <span>{{ 'header.account' | t }}</span>
            </a>
            <sc-notification-bell class="hidden lg:block" />
          } @else {
            <a
              routerLink="/users/login"
              class="hidden items-center gap-1 transition hover:text-brand-500 lg:inline-flex"
            >
              <span>{{ 'header.signIn' | t }}</span>
            </a>
            <span class="hidden text-line lg:inline">·</span>
            <a
              routerLink="/users/registration"
              class="hidden items-center gap-1 text-brand-500 transition hover:text-brand-600 lg:inline-flex"
            >
              <span>{{ i18n.locale() === 'bn' ? 'সাইন আপ' : 'Sign Up' }}</span>
            </a>
          }
        </div>
      </div>
    </div>

    <!-- Main Sticky Boutique Header -->
    <header
      class="sticky top-0 z-40 border-b border-line/60 bg-white/92 shadow-[0_4px_24px_-12px_rgba(42,22,31,0.12)] backdrop-blur-md"
    >
      <!-- Desktop unified bar -->
      <div class="container-sc hidden flex-wrap items-center gap-x-5 pt-3 pb-1 lg:flex">
        <a routerLink="/" class="shrink-0"><sc-store-logo /></a>

        <sc-search-box class="mx-auto w-full max-w-xl min-w-0 flex-1" />

        <a
          routerLink="/one-click-order"
          class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-linear-to-r from-brand-500 to-brand-400 px-4 py-2 text-[12.5px] font-semibold text-white shadow-[0_6px_18px_-4px_rgba(111,36,55,0.4)] transition duration-200 hover:brightness-105 active:scale-[0.98]"
        >
          <sc-icon name="zap" class="size-3.5 text-champagne-soft" />
          <span class="flex items-baseline gap-0.5 leading-none">
            <span class="text-[1.2em] font-bold leading-none">{{ oneClick().digit }}</span>
            <span>{{ oneClick().rest }}</span>
          </span>
        </a>

        <a
          routerLink="/blog"
          class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line/80 bg-brand-50 px-3.5 py-2 text-[12px] font-semibold text-plum transition hover:border-brand-300 hover:bg-brand-100 hover:text-brand-500"
        >
          <sc-icon name="book-open" class="size-3.5 text-brand-400" />
          <span>{{ 'header.blog' | t }}</span>
        </a>

        <sc-category-nav class="mt-2 min-w-0 basis-full" [categories]="categories()" />
      </div>

      <!-- Mobile compact bar -->
      <div class="container-sc flex h-14 items-center justify-between gap-2 lg:hidden">
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="icon-btn -ml-2 size-10"
            [attr.aria-label]="'header.openMenu' | t"
            (click)="menuOpen.set(true)"
          >
            <sc-icon name="menu" class="size-5" />
          </button>
          <a routerLink="/" class="min-w-0"><sc-store-logo /></a>
        </div>

        <div class="flex items-center gap-1.5">
          @if (imageSearchEnabled()) {
            <button
              type="button"
              class="inline-flex h-9 items-center gap-1 rounded-full border border-line/70 bg-brand-50 px-2.5 text-brand-500 transition hover:bg-brand-100"
              [attr.aria-label]="'search.byPhoto' | t"
              (click)="imageSearch.show()"
            >
              <sc-icon name="camera" class="size-4" />
              <span class="text-[10.5px] font-semibold leading-none">{{
                i18n.locale() === 'bn' ? 'ছবি সার্চ' : 'Visual'
              }}</span>
            </button>
          }
          <button
            type="button"
            class="icon-btn size-10 bg-brand-50/70"
            [attr.aria-label]="'search.label' | t"
            (click)="mobileSearchOpen.set(!mobileSearchOpen())"
          >
            <sc-icon name="search" class="size-5" />
          </button>
        </div>
      </div>

      @if (mobileSearchOpen()) {
        <div class="container-sc border-t border-line/50 bg-brand-50/40 py-2.5 lg:hidden">
          <sc-search-box />
        </div>
      }
    </header>

    <!-- Categories of phones. Outside the sticky bar, so that they leave the screen as the page is read. -->
    <nav
      data-testid="phone-categories"
      class="no-scrollbar flex items-center gap-2 overflow-x-auto border-b border-line/45 bg-white px-3 py-2 lg:hidden"
      [attr.aria-label]="'header.shortcuts' | t"
    >
      <a
        routerLink="/one-click-order"
        class="inline-flex h-9 pointer-coarse:h-11 shrink-0 items-center gap-1 rounded-full bg-brand-500 px-3.5 text-[11.5px] font-semibold text-white shadow-sm"
      >
        <sc-icon name="zap" class="size-3.5 text-champagne-soft" />{{ 'header.oneClickOrder' | t }}
      </a>
      <sc-language-toggle compact class="shrink-0" />
      <a
        routerLink="/blog"
        class="inline-flex h-9 pointer-coarse:h-11 shrink-0 items-center gap-1 rounded-full border border-line/80 bg-brand-50 px-3 text-[11.5px] font-semibold text-plum"
      >
        <sc-icon name="book-open" class="size-3.5 text-brand-400" />{{ 'header.blog' | t }}
      </a>
      @for (category of categories(); track category.id) {
        <a
          [routerLink]="['/category', category.slug]"
          class="inline-flex h-9 pointer-coarse:h-11 shrink-0 items-center whitespace-nowrap rounded-full border border-line/65 bg-white px-3.5 text-[11.5px] font-semibold text-ink transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-500"
          >{{ i18n.pick(category.name_en, category.name_bn) }}</a
        >
      }
    </nav>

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
  /** "1-Click Order" without its number, which is set larger. */
  protected readonly oneClick = computed(() => {
    const name = this.i18n.t('header.oneClickOrder');
    return { digit: name.charAt(0), rest: name.slice(1) };
  });
  protected readonly menuOpen = signal(false);
  protected readonly mobileSearchOpen = signal(false);
  protected readonly accountLabel = computed(() =>
    this.i18n.t(this.auth.isLoggedIn() ? 'header.account' : 'header.signIn'),
  );
}
