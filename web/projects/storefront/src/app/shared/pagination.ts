import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { TPipe } from '../core/t.pipe';
import { IconComponent } from './icon';

const WINDOW = 2;

@Component({
  selector: 'sc-pagination',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (pages() > 1) {
      <nav
        class="mt-10 flex flex-wrap items-center justify-center gap-1.5"
        [attr.aria-label]="'pages.label' | t"
      >
        <button
          type="button"
          class="btn border border-line bg-white px-3 hover:border-brand-300 hover:text-brand-600 sm:pr-4"
          [disabled]="page() <= 1"
          [attr.aria-label]="'pages.previous' | t"
          (click)="go(page() - 1)"
        >
          <sc-icon name="chevron-left" class="size-4" />
          <span class="max-sm:hidden">{{ 'pages.previous' | t }}</span>
        </button>
        @for (n of numbers(); track $index) {
          @if (n === 0) {
            <span class="px-1 text-muted">…</span>
          } @else {
            <button
              type="button"
              class="btn min-w-11 border px-3"
              [class]="
                n === page()
                  ? 'border-brand-500 bg-brand-500 text-white'
                  : 'border-line bg-white hover:border-brand-300 hover:text-brand-600'
              "
              [attr.aria-label]="'pages.page' | t: { n }"
              [attr.aria-current]="n === page() ? 'page' : null"
              (click)="go(n)"
            >
              {{ n }}
            </button>
          }
        }
        <button
          type="button"
          class="btn border border-line bg-white px-3 hover:border-brand-300 hover:text-brand-600 sm:pl-4"
          [disabled]="page() >= pages()"
          [attr.aria-label]="'pages.next' | t"
          (click)="go(page() + 1)"
        >
          <span class="max-sm:hidden">{{ 'pages.next' | t }}</span>
          <sc-icon name="chevron-right" class="size-4" />
        </button>
      </nav>
    }
  `,
})
export class PaginationComponent {
  readonly page = input(1);
  readonly total = input(0);
  readonly limit = input(24);
  readonly pageChange = output<number>();

  protected readonly pages = computed(() =>
    Math.max(1, Math.ceil(this.total() / Math.max(1, this.limit()))),
  );

  /** Page numbers with 0 as an ellipsis marker: 1 … 4 5 [6] 7 8 … 20 */
  protected readonly numbers = computed(() => {
    const last = this.pages();
    const cur = this.page();
    const out: number[] = [];
    for (let n = 1; n <= last; n++) {
      if (n === 1 || n === last || Math.abs(n - cur) <= WINDOW) out.push(n);
      else if (out[out.length - 1] !== 0) out.push(0);
    }
    return out;
  });

  protected go(n: number): void {
    if (n >= 1 && n <= this.pages() && n !== this.page()) this.pageChange.emit(n);
  }
}
