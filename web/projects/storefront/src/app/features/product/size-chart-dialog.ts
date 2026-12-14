import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import { SizeChart } from '../../core/api.types';

@Component({
  selector: 'sc-size-chart-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="chart().name"
      (keydown.escape)="closed.emit()"
    >
      <div class="absolute inset-0 bg-black/50" (click)="closed.emit()"></div>
      <div
        class="relative max-h-[85vh] w-full max-w-2xl overflow-auto rounded-t-xl bg-white p-5 sm:rounded-xl"
      >
        <div class="mb-4 flex items-center justify-between">
          <h2 class="text-lg font-bold">{{ chart().name }}</h2>
          <button
            class="text-2xl leading-none"
            aria-label="Close size chart"
            (click)="closed.emit()"
          >
            ×
          </button>
        </div>
        @if (tabs().length > 1) {
          <div class="mb-4 flex gap-2 border-b border-line" role="tablist">
            @for (t of tabs(); track t.title; let i = $index) {
              <button
                role="tab"
                class="-mb-px border-b-2 px-3 py-2 text-sm font-semibold"
                [class]="
                  i === active()
                    ? 'border-brand-500 text-brand-600'
                    : 'border-transparent text-muted'
                "
                [attr.aria-selected]="i === active()"
                (click)="active.set(i)"
              >
                {{ t.title }}
              </button>
            }
          </div>
        }
        @if (tab(); as t) {
          <div class="overflow-x-auto">
            <table class="w-full border-collapse text-center text-sm">
              <thead>
                <tr class="bg-brand-50">
                  <th class="border border-line p-2">Size</th>
                  @for (c of t.columns; track c) {
                    <th class="border border-line p-2 capitalize">{{ c }}</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (row of t.rows; track $index) {
                  <tr>
                    @for (cell of row; track $index) {
                      <td class="border border-line p-2" [class.font-semibold]="$first">
                        {{ cell }}
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (t.note) {
            <p class="mt-3 text-xs text-muted">{{ t.note }}</p>
          }
        } @else {
          <p class="text-sm text-muted">Size chart details are coming soon.</p>
        }
        <p class="mt-4 text-xs text-muted">
          Measurements are in inches. Between sizes? Choose the larger one for comfort.
        </p>
      </div>
    </div>
  `,
})
export class SizeChartDialogComponent {
  readonly chart = input.required<SizeChart>();
  readonly closed = output<void>();
  protected readonly active = signal(0);
  protected readonly tabs = computed(() => this.chart().content.tabs ?? []);
  protected readonly tab = computed(() => this.tabs()[this.active()] ?? null);
}
