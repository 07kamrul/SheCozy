import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { Facets } from '../../core/api.types';
import { TPipe } from '../../core/t.pipe';
import { DialogDirective } from '../../shared/dialog.directive';
import { IconComponent } from '../../shared/icon';
import { FilterSelection, FiltersPanelComponent } from './filters-panel';

/** The filters of a product list on phones and tablets, where they don't fit beside the products. */
@Component({
  selector: 'sc-filters-dialog',
  imports: [DialogDirective, FiltersPanelComponent, IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-50 lg:hidden"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="'filter.title' | t"
      (scDialog)="closed.emit()"
    >
      <div class="absolute inset-0 bg-ink/50" (click)="closed.emit()"></div>
      <aside
        class="absolute inset-y-0 right-0 flex w-[24rem] max-w-[90vw] flex-col rounded-l-2xl bg-cream shadow-xl"
      >
        <div class="flex items-center justify-between py-3 pl-5 pr-2">
          <h2 class="text-2xl">{{ 'filter.title' | t }}</h2>
          <button
            type="button"
            class="icon-btn"
            [attr.aria-label]="'filter.close' | t"
            (click)="closed.emit()"
          >
            <sc-icon name="x" class="size-6" />
          </button>
        </div>
        <div class="flex-1 overflow-y-auto overscroll-contain px-5 pb-6">
          <sc-filters-panel
            [facets]="facets()"
            [selection]="selection()"
            (changed)="changed.emit($event)"
            (clear)="clear.emit()"
          />
        </div>
        <div class="border-t border-line p-4">
          <button type="button" class="btn-primary w-full" (click)="closed.emit()">
            {{ (total() === 1 ? 'filter.showOne' : 'filter.showMany') | t: { count: total() } }}
          </button>
        </div>
      </aside>
    </div>
  `,
})
export class FiltersDialogComponent {
  readonly facets = input.required<Facets | null>();
  readonly selection = input.required<FilterSelection>();
  /** How many products match right now. */
  readonly total = input.required<number>();
  readonly changed = output<FilterSelection>();
  readonly clear = output<void>();
  readonly closed = output<void>();
}
