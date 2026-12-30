import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';

import { SettingsStore } from '@shecozy/core/settings.store';
import { AdminAuth } from '../core/admin-auth';
import { filterNav, resolveQuickSearch, visibleNav } from './nav';

@Component({
  selector: 'sca-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-screen bg-gray-50">
      <aside
        class="fixed inset-y-0 left-0 z-30 flex w-60 -translate-x-full flex-col bg-ink text-gray-300 transition-transform lg:translate-x-0"
        [class.translate-x-0]="menuOpen()"
        aria-label="Admin navigation"
      >
        <a routerLink="/" class="flex items-center gap-2 px-5 py-4 text-lg font-bold text-white">
          {{ brand().name_en }}
          <span class="badge bg-brand-500 text-white">Admin</span>
        </a>
        <!-- Sidebar menu filter (Active eCommerce CMS parity) -->
        <div class="px-4 pb-3">
          <input
            type="search"
            class="w-full rounded-md border border-white/10 bg-white/10 px-3 py-1.5 text-xs text-white placeholder:text-gray-400 focus:border-brand-400 focus:outline-none"
            placeholder="Search in menu…"
            aria-label="Filter navigation menu"
            [value]="menuQuery()"
            (input)="menuQuery.set($any($event.target).value)"
          />
        </div>
        <nav class="flex-1 overflow-y-auto pb-6">
          @for (group of filteredNav(); track group.label) {
            <p
              class="px-5 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-gray-500"
            >
              {{ group.label }}
            </p>
            @for (item of group.items; track item.path) {
              <a
                [routerLink]="item.path"
                routerLinkActive="bg-white/10 text-white border-brand-400"
                [routerLinkActiveOptions]="{ exact: item.path === '/' || item.path === '/orders/new' }"
                class="block border-l-2 border-transparent px-5 py-1.5 text-sm hover:bg-white/5 hover:text-white"
                >{{ item.label }}</a
              >
            }
          } @empty {
            <p class="px-5 py-4 text-xs text-gray-400">No menu items match.</p>
          }
        </nav>
      </aside>
      @if (menuOpen()) {
        <div class="fixed inset-0 z-20 bg-black/40 lg:hidden" (click)="menuOpen.set(false)"></div>
      }

      <div class="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header
          class="sticky top-0 z-10 flex h-14 items-center justify-between gap-3 border-b border-line bg-white px-4"
        >
          <div class="flex flex-1 items-center gap-3">
            <button class="text-2xl lg:hidden" aria-label="Open menu" (click)="menuOpen.set(true)">
              ☰
            </button>
            <form
              class="hidden max-w-sm flex-1 sm:flex"
              role="search"
              (submit)="runQuickSearch($event)"
            >
              <input
                type="search"
                class="input w-full py-1.5 text-xs"
                placeholder="Jump to order (SC…), phone (01…), or product…"
                aria-label="Global quick search"
                [value]="quickQuery()"
                (input)="quickQuery.set($any($event.target).value)"
              />
            </form>
          </div>
          <div class="flex items-center gap-3">
            @if (canCreateOrder()) {
              <a
                routerLink="/orders/new"
                class="hidden rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-600 hover:bg-brand-100 md:inline-block"
                >+ POS Order</a
              >
            }
            <span class="hidden text-xs text-muted xl:block">
              <b class="text-ink">{{ auth.user()?.full_name || auth.user()?.email }}</b>
            </span>
            <a
              href="http://localhost:4200"
              target="_blank"
              rel="noopener"
              class="text-xs font-semibold text-brand-600 hover:underline sm:text-sm"
              >View store ↗</a
            >
            <button class="btn-outline py-1.5 text-xs sm:text-sm" (click)="logout()">Log out</button>
          </div>
        </header>
        <main class="flex-1 p-4 lg:p-6"><router-outlet /></main>
      </div>
    </div>
  `,
})
export class ShellComponent {
  protected readonly auth = inject(AdminAuth);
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

  protected async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}
