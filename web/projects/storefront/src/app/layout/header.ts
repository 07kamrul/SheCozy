import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { catchError, of } from 'rxjs';

import { AuthStore } from '../core/auth.store';
import { CompareStore } from '../core/compare.store';
import { I18nStore } from '../core/i18n.store';
import { SettingsStore } from '../core/settings.store';
import { TPipe } from '../core/t.pipe';
import { CartStore } from '../core/cart.store';
import { CategoryNode } from '../core/api.types';
import { CatalogService } from '../core/services';
import { LanguageToggleComponent } from './language-toggle';
import { MiniCartComponent } from './mini-cart';
import { NotificationBellComponent } from './notification-bell';
import { SearchBoxComponent } from './search-box';

export const HOTLINE = '+880 1700-000000';

@Component({
  selector: 'sc-header',
  imports: [
    RouterLink,
    RouterLinkActive,
    SearchBoxComponent,
    NotificationBellComponent,
    MiniCartComponent,
    LanguageToggleComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Utility top bar (visible on all breakpoints like reference .top-navbar) -->
    <div class="border-b border-line bg-white text-xs text-ink">
      <div class="container-sc flex h-9 items-center justify-between gap-3">
        <sc-language-toggle />
        <div class="flex items-center gap-3 sm:gap-4">
          <a [href]="'tel:' + hotlineHref" class="hidden hover:text-brand-600 md:inline">☎ {{ hotline }}</a>
          <a routerLink="/track-order" class="font-medium hover:text-brand-600">{{ 'topbar.track' | t }}</a>
          @if (!auth.isLoggedIn()) {
            <a routerLink="/login" class="hidden font-medium hover:text-brand-600 lg:inline">{{ 'header.signIn' | t }}</a>
            <a routerLink="/register" class="hidden font-medium text-brand-600 hover:underline lg:inline">{{ 'header.register' | t }}</a>
          }
        </div>
      </div>
    </div>

    <!-- Main header -->
    <header class="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
      <div class="container-sc flex h-16 items-center gap-3 sm:h-20 sm:gap-6">
        <button class="-ml-1 p-2 lg:hidden" [attr.aria-label]="'header.openMenu' | t" (click)="menuOpen.set(true)">
          <svg
            class="h-6 w-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <a routerLink="/" class="shrink-0" aria-label="SheCozy home">
          <img src="/logo.svg" alt="SheCozy" width="160" height="35" class="h-8 w-auto sm:h-9" />
        </a>
        <div class="hidden flex-1 md:block"><sc-search-box /></div>
        <nav class="ml-auto flex items-center gap-1 sm:gap-3" aria-label="Account">
          <a
            [routerLink]="auth.isLoggedIn() ? '/account' : '/login'"
            class="flex flex-col items-center p-2 text-xs hover:text-brand-600"
          >
            <svg
              class="h-6 w-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
            </svg>
            <span class="hidden sm:block">{{ (auth.isLoggedIn() ? 'header.account' : 'header.signIn') | t }}</span>
          </a>
          <a
            routerLink="/account/wishlist"
            class="hidden flex-col items-center p-2 text-xs hover:text-brand-600 sm:flex"
          >
            <svg
              class="h-6 w-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            >
              <path
                d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6C19 16.5 12 21 12 21z"
              />
            </svg>
            <span>{{ 'header.wishlist' | t }}</span>
          </a>
          @if (compareEnabled()) {
            <a
              routerLink="/compare"
              class="relative hidden flex-col items-center p-2 text-xs hover:text-brand-600 sm:flex"
            >
              <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />
              </svg>
              <span>{{ 'header.compare' | t }}</span>
              @if (compare.count() > 0) {
                <span class="absolute right-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-500 px-1 text-[11px] font-bold text-white">{{ compare.count() }}</span>
              }
            </a>
          }
          <sc-notification-bell />
          <div class="group/cart relative">
          <button
            class="relative flex flex-col items-center p-2 text-xs hover:text-brand-600"
            (click)="cart.drawerOpen.set(true)"
            aria-label="Open cart"
          >
            <svg
              class="h-6 w-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            >
              <path d="M6 7h12l-1 13H7L6 7z" />
              <path d="M9 7a3 3 0 0 1 6 0" />
            </svg>
            <span class="hidden sm:block">{{ 'header.cart' | t }}</span>
            @if (cart.count() > 0) {
              <span
                class="absolute right-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-500 px-1 text-[11px] font-bold text-white"
                >{{ cart.count() }}</span
              >
            }
          </button>
          <sc-mini-cart />
          </div>
        </nav>
      </div>
      <div class="container-sc pb-3 md:hidden"><sc-search-box /></div>

      <!-- Mobile horizontal quick nav strip (1-Click Order, Track Order, Blog, Categories) -->
      <nav
        class="border-t border-line bg-white lg:hidden"
        aria-label="Quick links"
      >
        <div class="container-sc flex items-center gap-2 overflow-x-auto py-2 text-xs font-semibold">
          <a
            routerLink="/one-click-order"
            class="shrink-0 rounded-full bg-gradient-to-r from-brand-600 to-brand-400 px-3 py-1.5 text-white shadow-sm"
            >✨ {{ 'header.oneClickOrder' | t }}</a
          >
          <a routerLink="/blog" class="shrink-0 rounded-full bg-brand-50 px-3 py-1.5 text-brand-700"
            >📖 {{ 'header.blog' | t }}</a
          >
          @for (cat of categories(); track cat.id) {
            <a
              [routerLink]="['/category', cat.slug]"
              class="shrink-0 whitespace-nowrap px-2 py-1 text-ink hover:text-brand-600"
              >{{ i18n.pick(cat.name_en, cat.name_bn) }}</a
            >
          }
        </div>
      </nav>

      <!-- Category bar (desktop) -->
      <nav class="hidden bg-brand-500 lg:block" aria-label="Categories">
        <ul class="container-sc flex items-center gap-1 text-sm font-semibold text-white">
          <li class="py-1.5 pr-1">
            <a
              routerLink="/one-click-order"
              routerLinkActive="ring-2 ring-white"
              class="inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-brand-600 shadow-sm transition hover:bg-brand-50"
            >
              ✨ {{ 'header.oneClickOrder' | t }}
            </a>
          </li>
          <li>
            <a
              routerLink="/blog"
              routerLinkActive="bg-brand-700"
              class="block px-3 py-3 hover:bg-brand-600"
              >📖 {{ 'header.blog' | t }}</a
            >
          </li>
          @for (cat of categories(); track cat.id) {
            <li class="group relative">
              <a
                [routerLink]="['/category', cat.slug]"
                routerLinkActive="bg-brand-700"
                class="block whitespace-nowrap px-3 py-3 hover:bg-brand-600"
              >
                {{ i18n.pick(cat.name_en, cat.name_bn) }}
                @if (cat.children.length) {
                  <span aria-hidden="true">▾</span>
                }
              </a>
              @if (cat.children.length) {
                <ul
                  class="invisible absolute left-0 top-full z-50 min-w-52 rounded-b-md bg-white py-2 text-ink opacity-0 shadow-lg transition group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
                >
                  @for (child of cat.children; track child.id) {
                    <li>
                      <a
                        [routerLink]="['/category', child.slug]"
                        class="block px-4 py-2 font-medium hover:bg-brand-50 hover:text-brand-600"
                        >{{ i18n.pick(child.name_en, child.name_bn) }}</a
                      >
                    </li>
                  }
                </ul>
              }
            </li>
          }
          <li class="ml-auto">
            <a
              routerLink="/shop"
              [queryParams]="{ sort: 'best_selling' }"
              class="block whitespace-nowrap px-3 py-3 hover:bg-brand-600"
              >{{ 'header.bestSellers' | t }}</a
            >
          </li>
        </ul>
      </nav>
    </header>

    <!-- Mobile menu drawer -->
    @if (menuOpen()) {
      <div class="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
        <div class="absolute inset-0 bg-black/40" (click)="menuOpen.set(false)"></div>
        <aside
          class="absolute inset-y-0 left-0 flex w-80 max-w-[85vw] flex-col overflow-y-auto bg-white shadow-xl"
        >
          <div class="flex items-center justify-between border-b border-line p-4">
            <img src="/logo.svg" alt="SheCozy" width="140" height="31" class="h-8 w-auto" />
            <button
              class="p-2 text-2xl leading-none"
              aria-label="Close menu"
              (click)="menuOpen.set(false)"
            >
              ×
            </button>
          </div>
          <ul class="flex-1 py-2">
            @for (cat of categories(); track cat.id) {
              <li class="border-b border-line/60">
                <div class="flex items-center">
                  <a
                    [routerLink]="['/category', cat.slug]"
                    class="flex-1 px-4 py-3 font-semibold"
                    (click)="menuOpen.set(false)"
                    >{{ i18n.pick(cat.name_en, cat.name_bn) }}</a
                  >
                  @if (cat.children.length) {
                    <button
                      class="px-4 py-3 text-muted"
                      [attr.aria-expanded]="expanded() === cat.id"
                      (click)="toggle(cat)"
                    >
                      {{ expanded() === cat.id ? '−' : '+' }}
                    </button>
                  }
                </div>
                @if (expanded() === cat.id) {
                  <ul class="bg-brand-50/60 pb-2">
                    @for (child of cat.children; track child.id) {
                      <li>
                        <a
                          [routerLink]="['/category', child.slug]"
                          class="block px-8 py-2 text-sm"
                          (click)="menuOpen.set(false)"
                          >{{ i18n.pick(child.name_en, child.name_bn) }}</a
                        >
                      </li>
                    }
                  </ul>
                }
              </li>
            }
          </ul>
          <div class="space-y-2 border-t border-line p-4 text-sm">
            <a
              routerLink="/one-click-order"
              class="inline-flex w-full items-center justify-center rounded-full bg-gradient-to-r from-brand-600 to-brand-400 px-4 py-2 font-semibold text-white"
              (click)="menuOpen.set(false)"
              >✨ {{ 'header.oneClickOrder' | t }}</a
            >
            <a routerLink="/blog" class="block pt-1" (click)="menuOpen.set(false)"
              >📖 {{ 'header.blog' | t }}</a
            >
            <a routerLink="/track-order" class="block" (click)="menuOpen.set(false)"
              >📦 {{ 'topbar.track' | t }}</a
            >
            <a routerLink="/faq" class="block" (click)="menuOpen.set(false)">{{ 'header.helpFaq' | t }}</a>
            <a [href]="'tel:' + hotlineHref" class="block">☎ {{ hotline }}</a>
            <div class="pt-2"><sc-language-toggle /></div>
          </div>
        </aside>
      </div>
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
  private readonly settings = inject(SettingsStore).settings;
  protected readonly compareEnabled = computed(() => this.settings().features.compare);
  protected readonly menuOpen = signal(false);
  protected readonly expanded = signal<number | null>(null);
  protected readonly hotline = HOTLINE;
  protected readonly hotlineHref = HOTLINE.replace(/[^+\d]/g, '');

  protected toggle(cat: CategoryNode): void {
    this.expanded.update((id) => (id === cat.id ? null : cat.id));
  }
}
