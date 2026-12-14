import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

const WINDOW = 2;

@Component({
  selector: 'sc-pagination',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (pages() > 1) {
      <nav class="mt-8 flex flex-wrap items-center justify-center gap-1" aria-label="Pagination">
        <button
          class="btn border border-line px-3"
          [disabled]="page() <= 1"
          (click)="go(page() - 1)"
        >
          ‹ Prev
        </button>
        @for (n of numbers(); track $index) {
          @if (n === 0) {
            <span class="px-2 text-muted">…</span>
          } @else {
            <button
              class="btn min-w-10 border px-3"
              [class]="n === page() ? 'border-brand-500 bg-brand-500 text-white' : 'border-line'"
              [attr.aria-current]="n === page() ? 'page' : null"
              (click)="go(n)"
            >
              {{ n }}
            </button>
          }
        }
        <button
          class="btn border border-line px-3"
          [disabled]="page() >= pages()"
          (click)="go(page() + 1)"
        >
          Next ›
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
