import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';

import { AdminAuth } from '../core/admin-auth';
import { visibleNav } from './nav';

@Component({
  selector: 'sca-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-screen bg-gray-50">
      <aside
        class="fixed inset-y-0 left-0 z-30 w-60 -translate-x-full overflow-y-auto bg-ink text-gray-300 transition-transform lg:translate-x-0"
        [class.translate-x-0]="menuOpen()"
        aria-label="Admin navigation"
      >
        <a routerLink="/" class="flex items-center gap-2 px-5 py-4 text-lg font-bold text-white">
          <span class="text-brand-400">She</span>Cozy
          <span class="badge bg-brand-500 text-white">Admin</span>
        </a>
        <nav class="pb-6">
          @for (group of nav(); track group.label) {
            <p
              class="px-5 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-gray-500"
            >
              {{ group.label }}
            </p>
            @for (item of group.items; track item.path) {
              <a
                [routerLink]="item.path"
                routerLinkActive="bg-white/10 text-white border-brand-400"
                [routerLinkActiveOptions]="{ exact: item.path === '/' }"
                class="block border-l-2 border-transparent px-5 py-1.5 text-sm hover:bg-white/5 hover:text-white"
                >{{ item.label }}</a
              >
            }
          }
        </nav>
      </aside>
      @if (menuOpen()) {
        <div class="fixed inset-0 z-20 bg-black/40 lg:hidden" (click)="menuOpen.set(false)"></div>
      }

      <div class="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header
          class="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-line bg-white px-4"
        >
          <button class="text-2xl lg:hidden" aria-label="Open menu" (click)="menuOpen.set(true)">
            ☰
          </button>
          <span class="hidden text-sm text-muted lg:block"
            >Signed in as
            <b class="text-ink">{{ auth.user()?.full_name || auth.user()?.email }}</b></span
          >
          <div class="flex items-center gap-3">
            <a
              href="http://localhost:4200"
              target="_blank"
              rel="noopener"
              class="text-sm font-semibold text-brand-600 hover:underline"
              >View store ↗</a
            >
            <button class="btn-outline py-1.5" (click)="logout()">Log out</button>
          </div>
        </header>
        <main class="flex-1 p-4 lg:p-6"><router-outlet /></main>
      </div>
    </div>
  `,
})
export class ShellComponent {
  protected readonly auth = inject(AdminAuth);
  private readonly router = inject(Router);
  protected readonly menuOpen = signal(false);
  protected readonly nav = computed(() => {
    this.auth.permissions();
    return visibleNav((p) => this.auth.can(p));
  });

  constructor() {
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.menuOpen.set(false));
  }

  protected async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}
