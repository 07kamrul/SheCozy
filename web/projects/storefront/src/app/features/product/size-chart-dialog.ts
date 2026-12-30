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

import { SizeChart } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { TPipe } from '../../core/t.pipe';
import { DialogDirective } from '../../shared/dialog.directive';
import { IconComponent } from '../../shared/icon';
import { TabListDirective } from '../../shared/tab-list.directive';
import { defaultSizeChart } from './default-size-chart';

/** Measurements for each size: the product's own chart, or the shop's usual one. */
@Component({
  selector: 'sc-size-chart-dialog',
  imports: [DialogDirective, IconComponent, RouterLink, TPipe, TabListDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="size-chart-title"
      (scDialog)="closed.emit()"
    >
      <div class="absolute inset-0 bg-ink/50" (click)="closed.emit()"></div>
      <div
        class="relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-5 sm:rounded-2xl sm:p-7"
      >
        <button
          type="button"
          class="icon-btn absolute right-2 top-2"
          [attr.aria-label]="'common.close' | t"
          (click)="closed.emit()"
        >
          <sc-icon name="x" class="size-6" />
        </button>
        <h2 id="size-chart-title" class="pr-10 text-2xl leading-tight sm:text-3xl">
          {{ chart()?.name || ('sizeChart.title' | t) }}
        </h2>

        @if (tabs().length > 1) {
          <div
            scTabList
            role="tablist"
            class="mt-5 flex gap-1 rounded-full bg-brand-50 p-1"
            aria-labelledby="size-chart-title"
          >
            @for (item of tabs(); track item.title; let i = $index) {
              <button
                type="button"
                role="tab"
                class="min-h-10 flex-1 rounded-full px-2 text-sm font-semibold transition"
                [class]="i === open() ? 'bg-brand-500 text-white' : 'hover:text-brand-600'"
                [id]="'size-tab-' + i"
                aria-controls="size-panel"
                [attr.aria-selected]="i === open()"
                [tabIndex]="i === open() ? 0 : -1"
                (click)="open.set(i)"
              >
                {{ item.title }}
              </button>
            }
          </div>
        }

        @if (tab(); as table) {
          <div
            id="size-panel"
            class="mt-4 overflow-x-auto rounded-2xl border border-line"
            [attr.role]="tabs().length > 1 ? 'tabpanel' : null"
            [attr.aria-labelledby]="tabs().length > 1 ? 'size-tab-' + open() : null"
          >
            <table class="w-full text-center text-sm">
              <thead class="bg-brand-50">
                <tr>
                  <th scope="col" class="px-2 py-3 font-semibold">{{ 'sizeChart.size' | t }}</th>
                  @for (column of table.columns; track $index) {
                    <th scope="col" class="px-2 py-3 font-semibold">{{ column }}</th>
                  }
                </tr>
              </thead>
              <tbody class="divide-y divide-line">
                @for (row of table.rows; track $index) {
                  <tr>
                    @for (cell of row; track $index) {
                      @if ($first) {
                        <th scope="row" class="px-2 py-3 font-semibold">{{ cell }}</th>
                      } @else {
                        <td class="px-2 py-3 tabular-nums">{{ cell }}</td>
                      }
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (table.note) {
            <p class="mt-4 text-sm leading-relaxed">{{ table.note }}</p>
          }
        }
        <p class="mt-2 text-sm leading-relaxed text-muted">
          {{ 'sizeChart.tip' | t }}
          <a
            routerLink="/page/size-guide"
            class="font-semibold text-brand-600 underline underline-offset-4"
            (click)="closed.emit()"
            >{{ 'sizeChart.howTo' | t }}</a
          >
        </p>
      </div>
    </div>
  `,
})
export class SizeChartDialogComponent {
  private readonly i18n = inject(I18nStore);
  readonly chart = input<SizeChart | null>(null);
  readonly closed = output<void>();

  protected readonly open = signal(0);
  protected readonly tabs = computed(() => {
    const own = this.chart()?.content?.tabs;
    return own?.length ? own : defaultSizeChart(this.i18n);
  });
  protected readonly tab = computed(() => this.tabs()[this.open()] ?? null);
}
