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
import { Message, bothOf } from '../../core/i18n/message';
import { TPipe } from '../../core/t.pipe';
import { DialogDirective } from '../../shared/dialog.directive';
import { IconComponent } from '../../shared/icon';
import { TabListDirective } from '../../shared/tab-list.directive';
import { defaultSizeChart } from './default-size-chart';
import { tableIn } from './size-chart';

const USUAL_TITLE: Message = { en: 'Size Guide (Inch)', bn: 'সাইজ চার্ট (ইঞ্চি)' };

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
        class="relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-t-[12px] bg-white shadow-xl sm:rounded-[12px]"
      >
        <div class="flex items-center justify-between bg-bs-modal px-5 py-3.5 text-white">
          <h2 id="size-chart-title" class="text-[17px] font-bold text-white">
            {{ title() | t }}
          </h2>
          <button
            type="button"
            class="flex size-8 items-center justify-center rounded-full text-white/90 transition hover:bg-white/20 hover:text-white"
            [attr.aria-label]="'common.close' | t"
            (click)="closed.emit()"
          >
            <sc-icon name="x" class="size-5" />
          </button>
        </div>

        <div class="p-5 sm:p-6">
        @if (tabs().length > 1) {
          <div
            scTabList
            role="tablist"
            class="flex gap-1 rounded-[8px] bg-[#f8f9fa] p-1"
            aria-labelledby="size-chart-title"
          >
            @for (item of tabs(); track item.title; let i = $index) {
              <button
                type="button"
                role="tab"
                class="min-h-9 flex-1 rounded-[6px] px-2 text-sm font-semibold transition"
                [class]="i === open() ? 'bg-bs-modal text-white shadow-xs' : 'text-ink hover:text-bs-modal'"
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
            class="mt-4 overflow-x-auto rounded-[8px] border border-[#f8bbd0]"
            [attr.role]="tabs().length > 1 ? 'tabpanel' : null"
            [attr.aria-labelledby]="tabs().length > 1 ? 'size-tab-' + open() : null"
          >
            <table class="w-full text-center text-sm">
              <thead class="bg-[#fff0f5] text-[#c2185b]">
                <tr>
                  <th scope="col" class="px-2 py-3 font-semibold">{{ 'sizeChart.size' | t }}</th>
                  @for (column of table.columns; track $index) {
                    <th scope="col" class="px-2 py-3 font-semibold">{{ column }}</th>
                  }
                </tr>
              </thead>
              <tbody class="divide-y divide-[#f0f1f6]">
                @for (row of table.rows; track $index) {
                  <tr>
                    @for (cell of row; track $index) {
                      @if ($first) {
                        <th scope="row" class="px-2 py-2.5 font-semibold text-ink">{{ cell }}</th>
                      } @else {
                        <td class="px-2 py-2.5 tabular-nums text-[#444444]">{{ cell }}</td>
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
            class="font-semibold text-bs-modal underline underline-offset-4"
            (click)="closed.emit()"
            >{{ 'sizeChart.howTo' | t }}</a
          >
        </p>
        </div>
      </div>
    </div>
  `,
})
export class SizeChartDialogComponent {
  private readonly i18n = inject(I18nStore);
  readonly chart = input<SizeChart | null>(null);
  readonly closed = output<void>();

  protected readonly title = computed<Message>(() => {
    const own = this.chart();
    return own?.name ? bothOf(own.name, own.content?.name_bn) : USUAL_TITLE;
  });
  protected readonly open = signal(0);
  protected readonly tabs = computed(() => {
    const own = this.chart()?.content;
    return own?.tabs?.length
      ? own.tabs.map((tab) => tableIn(tab, this.i18n, own.words_bn))
      : defaultSizeChart(this.i18n);
  });
  protected readonly tab = computed(() => this.tabs()[this.open()] ?? null);
}
