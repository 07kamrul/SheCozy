import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { CategoryNode } from '../core/api.types';
import { AuthStore } from '../core/auth.store';
import { telLink } from '../core/brand';
import { CompareStore } from '../core/compare.store';
import { NumPipe } from '../core/format';
import { I18nStore } from '../core/i18n.store';
import { SettingsStore } from '../core/settings.store';
import { TPipe } from '../core/t.pipe';
import { DialogDirective } from '../shared/dialog.directive';
import { IconComponent } from '../shared/icon';
import { LanguageToggleComponent } from './language-toggle';
import { StoreLogoComponent } from './store-logo';

const ROW = 'flex min-h-11 items-center gap-3 rounded-md px-2 hover:bg-brand-50';

/** Menu of phones and tablets: categories with their types, then everything else the desktop header offers. */
@Component({
  selector: 'sc-menu-drawer',
  imports: [
    DialogDirective,
    IconComponent,
    LanguageToggleComponent,
    NumPipe,
    RouterLink,
    StoreLogoComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-50 lg:hidden"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="'header.menu' | t"
      (scDialog)="closed.emit()"
    >
      <div class="absolute inset-0 bg-plum/45 backdrop-blur-[2px]" (click)="closed.emit()"></div>
      <aside
        class="absolute inset-y-0 left-0 flex w-80 max-w-[86vw] flex-col overflow-y-auto overscroll-contain rounded-r-3xl border-r border-line/60 bg-cream shadow-xl"
      >
        <div class="flex items-center justify-between gap-2 py-3 pl-5 pr-2">
          <sc-store-logo />
          <button
            type="button"
            class="icon-btn"
            [attr.aria-label]="'header.closeMenu' | t"
            (click)="closed.emit()"
          >
            <sc-icon name="x" class="size-6" />
          </button>
        </div>

        <div class="px-5 pb-3">
          <a routerLink="/one-click-order" class="btn-primary w-full" (click)="closed.emit()">
            <sc-icon name="zap" class="size-4" />{{ 'header.oneClickOrder' | t }}
          </a>
        </div>

        <ul class="flex-1 border-t border-line px-3 py-2">
          @for (category of categories(); track category.id) {
            <li>
              <div class="flex items-center">
                <a
                  [routerLink]="['/category', category.slug]"
                  class="flex min-h-12 flex-1 items-center rounded-md px-2 font-serif text-lg hover:bg-brand-50"
                  (click)="closed.emit()"
                  >{{ name(category) }}</a
                >
                @if (category.children.length) {
                  <button
                    type="button"
                    class="icon-btn"
                    [attr.aria-expanded]="expanded() === category.id"
                    [attr.aria-label]="i18n.t('header.showMore', { name: name(category) })"
                    (click)="toggle(category.id)"
                  >
                    <sc-icon
                      name="chevron-down"
                      class="transition-transform"
                      [class.rotate-180]="expanded() === category.id"
                    />
                  </button>
                }
              </div>
              @if (expanded() === category.id) {
                <ul class="mb-2 ml-3 border-l border-brand-200 pl-3">
                  @for (child of category.children; track child.id) {
                    <li>
                      <a
                        [routerLink]="['/category', child.slug]"
                        class="flex min-h-11 items-center rounded-md px-2 hover:bg-brand-50"
                        (click)="closed.emit()"
                        >{{ name(child) }}</a
                      >
                    </li>
                  }
                </ul>
              }
            </li>
          }
        </ul>

        <ul class="border-t border-line px-3 py-3 text-sm font-medium">
          <li>
            <a routerLink="/account/wishlist" [class]="row" (click)="closed.emit()">
              <sc-icon name="heart" class="text-brand-400" />{{ 'header.wishlist' | t }}
            </a>
          </li>
          @if (compareEnabled()) {
            <li>
              <a routerLink="/compare" [class]="row" (click)="closed.emit()">
                <sc-icon name="arrow-left-right" class="text-brand-400" />{{ 'header.compare' | t }}
                @if (compare.count() > 0) {
                  <span class="text-muted">({{ compare.count() | num }})</span>
                }
              </a>
            </li>
          }
          <li>
            <a routerLink="/track-order" [class]="row" (click)="closed.emit()">
              <sc-icon name="package-search" class="text-brand-400" />{{ 'topbar.track' | t }}
            </a>
          </li>
          <li>
            <a routerLink="/blog" [class]="row" (click)="closed.emit()">
              <sc-icon name="book-open" class="text-brand-400" />{{ 'header.blog' | t }}
            </a>
          </li>
          <li>
            <a routerLink="/faq" [class]="row" (click)="closed.emit()">
              <sc-icon name="circle-question-mark" class="text-brand-400" />{{
                'header.helpFaq' | t
              }}
            </a>
          </li>
          @if (phone(); as phone) {
            <li>
              <a [href]="telLink(phone)" [class]="row">
                <sc-icon name="phone" class="text-brand-400" />{{ phone }}
              </a>
            </li>
          }
        </ul>

        <div class="flex items-center justify-between gap-3 border-t border-line px-5 py-4">
          <sc-language-toggle />
          @if (!auth.isLoggedIn()) {
            <a
              routerLink="/login"
              class="text-sm font-semibold text-brand-600 underline"
              (click)="closed.emit()"
              >{{ 'header.signIn' | t }}</a
            >
          }
        </div>
      </aside>
    </div>
  `,
})
export class MenuDrawerComponent {
  protected readonly auth = inject(AuthStore);
  protected readonly compare = inject(CompareStore);
  protected readonly i18n = inject(I18nStore);
  private readonly store = inject(SettingsStore);

  readonly categories = input.required<readonly CategoryNode[]>();
  readonly closed = output<void>();

  protected readonly phone = computed(() => this.store.brand().phone);
  protected readonly compareEnabled = computed(() => this.store.settings().features.compare);
  protected readonly expanded = signal<number | null>(null);
  protected readonly row = ROW;
  protected readonly telLink = telLink;

  protected toggle(id: number): void {
    this.expanded.update((open) => (open === id ? null : id));
  }

  protected name(category: CategoryNode): string {
    return this.i18n.pick(category.name_en, category.name_bn);
  }
}
