import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';

import { SettingsStore } from '@shecozy/core/settings.store';
import { AdminAuth } from '../core/admin-auth';
import { LOG_OUT } from '../core/guards';
import { StoreLink } from '../core/store-link';
import { IconComponent } from '../shared/icon';
import { filterNav, resolveQuickSearch, visibleNav } from './nav';

@Component({
  selector: 'sca-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'closeOverlays()',
  },
  template: `
    <div class="flex min-h-screen bg-cream">
      <!-- Luxury Rose-Plum Operations Sidebar -->
      <aside
        class="fixed inset-y-0 left-0 z-30 flex w-64 -translate-x-full flex-col bg-linear-to-b from-[#2c1721] via-sidebar to-[#3f2330] text-on-sidebar shadow-xl transition-transform duration-200 lg:translate-x-0 [&_:focus-visible]:outline-champagne"
        [class.translate-x-0]="menuOpen()"
        aria-label="Admin navigation"
      >
        <div class="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <a routerLink="/" class="flex items-center gap-2.5 text-white">
            <span class="font-serif text-xl font-semibold tracking-tight">{{ brand().name_en }}</span>
            <span
              class="rounded-full border border-champagne/40 bg-champagne/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-champagne"
            >
              Admin
            </span>
          </a>
          <button
            type="button"
            class="inline-flex size-11 items-center justify-center rounded-lg text-on-sidebar-muted hover:bg-sidebar-active hover:text-white lg:hidden"
            aria-label="Close navigation menu"
            (click)="menuOpen.set(false)"
          >
            <sca-icon name="close" [size]="18" />
          </button>
        </div>

        <!-- Sidebar menu filter -->
        <div class="px-3.5 py-3.5">
          <div class="relative">
            <sca-icon
              name="search"
              [size]="15"
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-sidebar-muted"
            />
            <input
              type="search"
              class="w-full rounded-xl border border-white/10 bg-white/8 py-2 pl-9 pr-3 text-xs text-on-sidebar placeholder:text-on-sidebar-muted/80 focus:border-champagne/60 focus:bg-white/12 focus:outline-none focus:ring-1 focus:ring-champagne/50"
              placeholder="Search in menu…"
              aria-label="Filter navigation menu"
              [value]="menuQuery()"
              (input)="menuQuery.set($any($event.target).value)"
            />
          </div>
        </div>

        <nav class="no-scrollbar flex-1 space-y-1 overflow-y-auto px-3 pb-6">
          @for (group of filteredNav(); track group.label) {
            <p
              class="px-3 pb-1 pt-4 text-[10px] font-bold uppercase tracking-[0.16em] text-champagne/75"
            >
              {{ group.label }}
            </p>
            @for (item of group.items; track item.path) {
              <a
                [routerLink]="item.path"
                routerLinkActive="bg-white/12 text-white font-semibold shadow-[inset_3px_0_0_0_#c49a6c]"
                [routerLinkActiveOptions]="{ exact: item.path === '/' || item.path === '/orders/new' }"
                class="flex items-center gap-2.5 rounded-xl px-3 py-2 max-lg:min-h-11 text-[13px] font-medium text-on-sidebar/80 transition hover:bg-white/8 hover:text-white"
              >
                <sca-icon [name]="item.icon" [size]="16" class="opacity-85" />
                <span class="truncate">{{ item.label }}</span>
              </a>
            }
          } @empty {
            <p class="px-3 py-6 text-center text-xs text-on-sidebar-muted">No menu items match.</p>
          }
        </nav>
      </aside>

      @if (menuOpen()) {
        <div
          class="fixed inset-0 z-20 bg-plum/50 backdrop-blur-[2px] lg:hidden"
          (click)="menuOpen.set(false)"
        ></div>
      }

      <!-- Content Shell -->
      <div class="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header
          class="sticky top-0 z-10 flex h-16 items-center justify-between gap-2 border-b border-line/65 bg-white/90 px-2 sm:gap-3 sm:px-4 shadow-[0_4px_20px_-10px_rgba(56,33,44,0.1)] backdrop-blur-md lg:px-7"
        >
          <div class="flex min-w-0 flex-1 items-center gap-1 sm:gap-3">
            <button
              type="button"
              class="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-plum hover:bg-surface-low lg:hidden"
              aria-label="Open menu"
              (click)="menuOpen.set(true)"
            >
              <sca-icon name="menu" [size]="20" />
            </button>
            <button
              #searchToggle
              type="button"
              class="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-plum hover:bg-surface-low sm:hidden"
              aria-label="Search"
              aria-controls="quick-search"
              [attr.aria-expanded]="searchOpen()"
              (click)="toggleSearch()"
            >
              <sca-icon name="search" [size]="20" />
            </button>
            <!-- One form: a row under the bar on phones, part of the bar from sm up. -->
            <form
              id="quick-search"
              class="max-sm:absolute max-sm:inset-x-0 max-sm:top-full max-sm:border-b max-sm:border-line/65 max-sm:bg-white max-sm:p-3 max-sm:shadow-lg sm:max-w-md sm:flex-1"
              [class.max-sm:hidden]="!searchOpen()"
              role="search"
              (submit)="runQuickSearch($event)"
            >
              <div class="relative">
                <sca-icon
                  name="search"
                  [size]="16"
                  class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted/70"
                />
                <input
                  #searchInput
                  type="search"
                  enterkeyhint="search"
                  class="input w-full rounded-full bg-surface-low/70 py-2 pl-10 focus:bg-white"
                  placeholder="Order (SC…), phone or product"
                  aria-label="Global quick search"
                  [value]="quickQuery()"
                  (input)="quickQuery.set($any($event.target).value)"
                />
              </div>
            </form>
          </div>

          <div class="flex shrink-0 items-center gap-2 sm:gap-3.5">
            @if (canCreateOrder()) {
              <a
                routerLink="/orders/new"
                class="hidden items-center gap-1.5 rounded-full bg-brand-500 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-brand-400 md:inline-flex"
              >
                <sca-icon name="plus" [size]="13" />
                <span>POS Order</span>
              </a>
            }
            <div class="hidden items-center gap-2 xl:inline-flex">
              <span
                class="flex size-7 items-center justify-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-500"
              >
                {{ (auth.user()?.full_name || auth.user()?.email || 'S').slice(0, 1).toUpperCase() }}
              </span>
              <span class="max-w-40 truncate text-xs font-semibold text-plum">
                {{ auth.user()?.full_name || auth.user()?.email }}
              </span>
            </div>
            @if (storeLink.home(); as store) {
              <a
                [href]="store"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center justify-center gap-1 rounded-full border border-line/80 bg-surface-low/70 px-3 py-1.5 text-xs font-semibold text-brand-500 transition hover:border-brand-300 hover:bg-brand-50 max-md:min-h-11 max-md:min-w-11"
              >
                <span class="max-sm:sr-only">View store</span>
                <sca-icon name="external" [size]="13" />
              </a>
            }
            <button
              type="button"
              class="btn-outline whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold text-plum"
              (click)="logout()"
            >
              Log out
            </button>
          </div>
        </header>

        <main class="flex-1 p-4 sm:p-5 lg:p-7">
          <div class="mx-auto w-full max-w-[1440px]">
            <router-outlet />
          </div>
        </main>
      </div>
    </div>
  `,
})
export class ShellComponent {
  protected readonly auth = inject(AdminAuth);
  protected readonly storeLink = inject(StoreLink);
  protected readonly brand = inject(SettingsStore).brand;
  private readonly router = inject(Router);
  protected readonly menuOpen = signal(false);
  protected readonly menuQuery = signal('');
  protected readonly quickQuery = signal('');
  /** Only matters on phones, where the search is a row of its own. */
  protected readonly searchOpen = signal(false);
  private readonly searchInput = viewChild.required<ElementRef<HTMLInputElement>>('searchInput');
  private readonly searchToggle = viewChild.required<ElementRef<HTMLButtonElement>>('searchToggle');
  private readonly changeDetector = inject(ChangeDetectorRef);

  protected readonly canCreateOrder = computed(() => this.auth.can('orders.write'));
  private readonly nav = computed(() => {
    this.auth.permissions();
    return visibleNav((p) => this.auth.can(p));
  });
  protected readonly filteredNav = computed(() => filterNav(this.nav(), this.menuQuery()));

  constructor() {
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.menuOpen.set(false);
        this.searchOpen.set(false);
      });
  }

  protected toggleSearch(): void {
    this.searchOpen.update((open) => !open);
    if (!this.searchOpen()) return;
    // Shown and focused within the tap: iPhones open the keyboard for nothing later.
    this.changeDetector.detectChanges();
    this.searchInput().nativeElement.focus();
  }

  protected closeOverlays(): void {
    this.menuOpen.set(false);
    if (!this.searchOpen()) return;
    this.searchOpen.set(false);
    this.searchToggle().nativeElement.focus();
  }

  protected runQuickSearch(event: Event): void {
    event.preventDefault();
    const target = resolveQuickSearch(this.quickQuery());
    if (!target) return;
    this.quickQuery.set('');
    this.searchOpen.set(false);
    void this.router.navigate(target.commands, { queryParams: target.queryParams });
  }

  protected logout(): void {
    void this.router.navigateByUrl('/login', { info: LOG_OUT });
  }
}
