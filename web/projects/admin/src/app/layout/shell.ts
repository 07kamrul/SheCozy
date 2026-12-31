import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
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
    '(document:keydown.escape)': 'menuOpen.set(false)',
  },
  template: `
    <div class="flex min-h-screen bg-cream">
      <!-- Deep Plum Stitch Sidebar -->
      <aside
        class="fixed inset-y-0 left-0 z-30 flex w-60 -translate-x-full flex-col bg-sidebar text-on-sidebar transition-transform duration-200 lg:translate-x-0"
        [class.translate-x-0]="menuOpen()"
        aria-label="Admin navigation"
      >
        <div class="flex h-16 items-center justify-between px-4">
          <a routerLink="/" class="flex items-center gap-2 text-lg font-bold tracking-tight text-white">
            <span>{{ brand().name_en }}</span>
            <span class="rounded-md bg-brand-400 px-2 py-0.5 text-[11px] font-bold text-white">
              Admin
            </span>
          </a>
          <button
            type="button"
            class="rounded-md p-1.5 text-on-sidebar-muted hover:bg-sidebar-active hover:text-white lg:hidden"
            aria-label="Close navigation menu"
            (click)="menuOpen.set(false)"
          >
            <sca-icon name="close" [size]="18" />
          </button>
        </div>

        <!-- Sidebar menu filter -->
        <div class="px-3 pb-3">
          <div class="relative">
            <sca-icon
              name="search"
              [size]="15"
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-sidebar-muted"
            />
            <input
              type="search"
              class="w-full rounded-lg border border-white/10 bg-sidebar-active/90 py-2 pl-9 pr-3 text-xs text-on-sidebar placeholder:text-on-sidebar-muted focus:border-brand-300 focus:outline-none focus:ring-1 focus:ring-brand-300"
              placeholder="Search in menu…"
              aria-label="Filter navigation menu"
              [value]="menuQuery()"
              (input)="menuQuery.set($any($event.target).value)"
            />
          </div>
        </div>

        <nav class="no-scrollbar flex-1 space-y-1 overflow-y-auto px-2.5 pb-6">
          @for (group of filteredNav(); track group.label) {
            <p
              class="px-3 pb-1 pt-3.5 text-[10px] font-bold uppercase tracking-widest text-on-sidebar-muted/80"
            >
              {{ group.label }}
            </p>
            @for (item of group.items; track item.path) {
              <a
                [routerLink]="item.path"
                routerLinkActive="bg-sidebar-active text-white font-semibold shadow-[inset_2px_0_0_0_#f9dbdf]"
                [routerLinkActiveOptions]="{ exact: item.path === '/' || item.path === '/orders/new' }"
                class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-on-sidebar/85 transition hover:bg-sidebar-active/60 hover:text-white"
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
          class="fixed inset-0 z-20 bg-black/45 backdrop-blur-[1px] lg:hidden"
          (click)="menuOpen.set(false)"
        ></div>
      }

      <!-- Content Shell -->
      <div class="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header
          class="sticky top-0 z-10 flex h-16 items-center justify-between gap-3 border-b border-line/70 bg-white/95 px-4 backdrop-blur-sm lg:px-6"
        >
          <div class="flex flex-1 items-center gap-3">
            <button
              type="button"
              class="rounded-lg p-2 text-ink hover:bg-surface-low lg:hidden"
              aria-label="Open menu"
              (click)="menuOpen.set(true)"
            >
              <sca-icon name="menu" [size]="20" />
            </button>
            <form
              class="relative hidden max-w-md flex-1 sm:block"
              role="search"
              (submit)="runQuickSearch($event)"
            >
              <sca-icon
                name="search"
                [size]="16"
                class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted/70"
              />
              <input
                type="search"
                class="input w-full py-2 pl-9 text-xs sm:text-sm"
                placeholder="Jump to order (SC…), phone (01…), or product…"
                aria-label="Global quick search"
                [value]="quickQuery()"
                (input)="quickQuery.set($any($event.target).value)"
              />
            </form>
          </div>

          <div class="flex items-center gap-2.5 sm:gap-3.5">
            @if (canCreateOrder()) {
              <a
                routerLink="/orders/new"
                class="hidden items-center gap-1 rounded-full bg-brand-100 px-3.5 py-1.5 text-xs font-bold text-brand-500 transition hover:bg-brand-200 md:inline-flex"
              >
                <sca-icon name="plus" [size]="13" />
                <span>POS Order</span>
              </a>
            }
            <span class="hidden text-xs font-semibold text-ink xl:inline-block">
              {{ auth.user()?.full_name || auth.user()?.email }}
            </span>
            @if (storeLink.home(); as store) {
              <a
                [href]="store"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1 text-xs font-semibold text-brand-500 hover:underline sm:text-sm"
              >
                <span>View store</span>
                <sca-icon name="external" [size]="13" />
              </a>
            }
            <button
              type="button"
              class="btn-outline px-3 py-1.5 text-xs font-semibold text-ink"
              (click)="logout()"
            >
              Log out
            </button>
          </div>
        </header>

        <main class="flex-1 p-4 lg:p-6">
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
      .subscribe(() => this.menuOpen.set(false));
  }

  protected runQuickSearch(event: Event): void {
    event.preventDefault();
    const target = resolveQuickSearch(this.quickQuery());
    if (!target) return;
    this.quickQuery.set('');
    void this.router.navigate(target.commands, { queryParams: target.queryParams });
  }

  protected logout(): void {
    void this.router.navigateByUrl('/login', { info: LOG_OUT });
  }
}
