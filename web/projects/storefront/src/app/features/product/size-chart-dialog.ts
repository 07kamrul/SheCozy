import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import { SizeChart, SizeChartTab } from '../../core/api.types';

/** Default 3-tab bilingual Size Guide (Bra, Panty, Nighty) shown when a product lacks a custom multi-tab chart. */
export const DEFAULT_SIZE_CHART_TABS: readonly SizeChartTab[] = [
  {
    title: 'Bra Size',
    columns: ['Under Bust / নিচের মাপ (ইঞ্চি)', 'Over Bust / উপরের মাপ (ইঞ্চি)', 'Cup / কাপ'],
    rows: [
      ['32', '26" – 28"', '31" – 33"', 'A / B'],
      ['34', '28" – 30"', '33" – 35"', 'B / C'],
      ['36', '30" – 32"', '35" – 37"', 'B / C'],
      ['38', '32" – 34"', '37" – 39"', 'C / D'],
      ['40', '34" – 36"', '39" – 41"', 'C / D'],
      ['42', '36" – 38"', '41" – 43"', 'D'],
    ],
    note: 'বিঃদ্রঃ সঠিক ফিটিংয়ের জন্য ফিতা দিয়ে বুকের নিচের মাপ (Under Bust) ও উপরের মাপ (Over Bust) মেপে সাইজ নির্বাচন করুন।',
  },
  {
    title: 'Panty Size',
    columns: ['Waist / কোমর (ইঞ্চি)', 'Hip / হিপ (ইঞ্চি)'],
    rows: [
      ['S', '24" – 26"', '34" – 36"'],
      ['M', '26" – 28"', '36" – 38"'],
      ['L', '28" – 30"', '38" – 40"'],
      ['XL', '30" – 32"', '40" – 42"'],
      ['XXL', '32" – 35"', '42" – 45"'],
      ['Free Size', '26" – 34"', '34" – 42"'],
    ],
    note: 'বিঃদ্রঃ হাইজিন কারণে প্যান্টি রিটার্ন বা এক্সচেঞ্জযোগ্য নয়। দুই সাইজের মাঝামাঝি হলে বড় সাইজটি বেছে নিন।',
  },
  {
    title: 'Nighty Size',
    columns: ['Bra Size Fit', 'Chest / বডি (ইঞ্চি)', 'Length / লম্বা (ইঞ্চি)'],
    rows: [
      ['M', '34', '36" – 38"', '52" – 54"'],
      ['L', '36', '38" – 40"', '53" – 55"'],
      ['XL', '38', '40" – 42"', '54" – 56"'],
      ['XXL', '40 – 42', '42" – 44"', '55" – 56"'],
      ['Free Size (Stretchable)', '32 – 38 Fits', '32" – 40"', '52" – 55"'],
    ],
    note: 'বিঃদ্রঃ Free Size Nighty গুলো স্ট্রেচেবল/অ্যাডজাস্টেবল হওয়ায় ৩২ থেকে ৩৮ বডি সাইজ পর্যন্ত আরামদায়কভাবে ফিট হবে।',
  },
];

@Component({
  selector: 'sc-size-chart-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="title()"
      (keydown.escape)="closed.emit()"
    >
      <div class="absolute inset-0 bg-black/50" (click)="closed.emit()"></div>
      <div
        class="relative max-h-[88vh] w-full max-w-2xl overflow-hidden rounded-t-xl bg-white shadow-2xl sm:rounded-xl"
      >
        <div class="flex items-center justify-between bg-brand-500 px-5 py-3.5 text-white">
          <h2 class="flex items-center gap-2 text-base font-bold sm:text-lg">
            <span aria-hidden="true">📏</span> {{ title() }}
          </h2>
          <button
            type="button"
            class="flex h-8 w-8 items-center justify-center rounded-full text-2xl leading-none hover:bg-white/15"
            aria-label="Close size chart"
            (click)="closed.emit()"
          >
            ×
          </button>
        </div>

        <div class="max-h-[75vh] overflow-auto p-5">
          @if (tabs().length > 1) {
            <div class="mb-4 grid grid-cols-3 gap-1 rounded-lg bg-gray-100 p-1" role="tablist">
              @for (t of tabs(); track t.title; let i = $index) {
                <button
                  type="button"
                  role="tab"
                  class="rounded-md px-3 py-2 text-xs font-semibold transition sm:text-sm"
                  [class]="
                    i === active()
                      ? 'bg-brand-500 text-white shadow-sm'
                      : 'text-ink hover:text-brand-600'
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
            <div class="overflow-x-auto rounded-lg border border-line">
              <table class="w-full border-collapse text-center text-sm">
                <thead>
                  <tr class="bg-brand-50 text-brand-700">
                    <th class="border-b border-line p-2.5 font-bold">Size</th>
                    @for (c of t.columns; track c) {
                      <th class="border-b border-l border-line p-2.5 font-bold capitalize">{{ c }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (row of t.rows; track $index) {
                    <tr class="even:bg-gray-50/60">
                      @for (cell of row; track $index) {
                        <td
                          class="border-b border-line p-2.5"
                          [class.border-l]="!$first"
                          [class.font-bold]="$first"
                        >
                          {{ cell }}
                        </td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            @if (t.note) {
              <p class="mt-3 rounded-lg bg-brand-50/70 p-3 text-xs leading-relaxed text-ink">
                {{ t.note }}
              </p>
            }
          } @else {
            <p class="text-sm text-muted">Size chart details are coming soon.</p>
          }
          <p class="mt-3 text-xs text-muted">
            Measurements are in inches. Between sizes? Choose the larger one for comfort.
          </p>
        </div>
      </div>
    </div>
  `,
})
export class SizeChartDialogComponent {
  readonly chart = input<SizeChart | null>(null);
  readonly closed = output<void>();
  protected readonly active = signal(0);
  protected readonly title = computed(() => this.chart()?.name || 'Size Guide / সাইজ চার্ট (Inch)');
  protected readonly tabs = computed(() => {
    const custom = this.chart()?.content?.tabs;
    return custom && custom.length > 0 ? custom : DEFAULT_SIZE_CHART_TABS;
  });
  protected readonly tab = computed(() => this.tabs()[this.active()] ?? null);
}
