import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { FacetValue, Facets } from '../../core/api.types';
import { NumPipe, formatTaka } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { MessageKey } from '../../core/i18n/en';
import { inSizeOrder } from '../../core/size-order';
import { TPipe } from '../../core/t.pipe';
import { shortList } from './facet-list';

export interface FilterSelection {
  size: string[];
  color: string[];
  brand: string[];
  price_min: number | null;
  price_max: number | null;
  in_stock: boolean;
}

export type FilterKey = 'size' | 'color' | 'brand';

interface FacetGroup {
  code: FilterKey;
  label: MessageKey;
  shown: FacetValue[];
  total: number;
  isLong: boolean;
  isOpen: boolean;
}

/** A list with more values than this is folded to the most common ones: a shop soon has dozens of colours. */
const LONG = 16;
const FOLDED = 12;
const LABELS = { size: 'filter.size', color: 'filter.color' } as const;
const CHIP =
  'inline-flex h-10 items-center gap-1.5 rounded border px-3 text-xs font-bold transition';
const LINK = 'py-1 text-sm font-bold text-brand-500 underline underline-offset-4';

/** Presentational facet panel: emits the next selection; the page writes it to the URL. */
@Component({
  selector: 'sc-filters-panel',
  imports: [NumPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6 divide-y divide-line [&>*:not(:last-child)]:pb-6">
      @if (activeCount() > 0) {
        <button type="button" [class]="link" (click)="clear.emit()">
          {{ 'filter.clear' | t: { count: activeCount() } }}
        </button>
      }

      <label class="flex min-h-10 cursor-pointer items-center gap-3 text-sm">
        <input
          type="checkbox"
          class="size-5 accent-brand-500"
          [checked]="selection().in_stock"
          (change)="toggleStock()"
        />
        {{ 'filter.inStock' | t }}
      </label>

      @for (group of groups(); track group.code) {
        <fieldset>
          <legend class="mb-3 text-base font-bold text-plum">{{ group.label | t }}</legend>
          <div class="flex flex-wrap gap-2">
            @for (v of group.shown; track v.value) {
              @let on = isOn(group.code, v.value);
              <button
                type="button"
                [class]="
                  chip +
                  (on
                    ? ' border-brand-500 bg-brand-500 text-white'
                    : ' border-line bg-white hover:border-brand-400')
                "
                [attr.aria-pressed]="on"
                (click)="toggle(group.code, v.value)"
              >
                @if (v.color_hex) {
                  <span
                    class="-ml-1 size-4 rounded-full border border-field"
                    [style.background-color]="v.color_hex"
                  ></span>
                }
                {{ i18n.pick(v.label, v.label_bn) }}
                <span class="text-xs" [class.text-muted]="!on">{{ v.count | num }}</span>
              </button>
            }
          </div>
          @if (group.isLong) {
            <button
              type="button"
              [class]="link + ' mt-2'"
              [attr.aria-expanded]="group.isOpen"
              (click)="fold(group.code)"
            >
              {{ (group.isOpen ? 'filter.fewer' : 'filter.all') | t: { count: group.total } }}
            </button>
          }
        </fieldset>
      }

      @if (facets()?.brands?.length) {
        <fieldset>
          <legend class="mb-2 text-base font-bold text-plum">{{ 'filter.brand' | t }}</legend>
          @for (b of facets()!.brands!; track b.slug) {
            <label class="flex min-h-10 cursor-pointer items-center gap-3 text-sm">
              <input
                type="checkbox"
                class="size-5 accent-brand-500"
                [checked]="isOn('brand', b.slug)"
                (change)="toggle('brand', b.slug)"
              />
              <span class="flex-1">{{ b.name }}</span>
              <span class="text-xs text-muted">{{ b.count | num }}</span>
            </label>
          }
        </fieldset>
      }

      <fieldset>
        <legend class="mb-2 text-base font-bold text-plum">{{ 'filter.price' | t }}</legend>
        @if (priceRange(); as range) {
          <p class="mb-2.5 text-sm text-muted">{{ range }}</p>
        }
        <form
          class="grid grid-cols-[1fr_auto_1fr] items-center gap-2"
          (submit)="applyPrice($event, min.value, max.value)"
        >
          <input
            #min
            type="number"
            min="0"
            inputmode="numeric"
            class="input px-3"
            placeholder="৳"
            [attr.aria-label]="'filter.min' | t"
            [value]="selection().price_min ?? ''"
          />
          <span class="text-muted" aria-hidden="true">–</span>
          <input
            #max
            type="number"
            min="0"
            inputmode="numeric"
            class="input px-3"
            placeholder="৳"
            [attr.aria-label]="'filter.max' | t"
            [value]="selection().price_max ?? ''"
          />
          <button class="btn-outline col-span-3">{{ 'filter.apply' | t }}</button>
        </form>
      </fieldset>
    </div>
  `,
})
export class FiltersPanelComponent {
  protected readonly i18n = inject(I18nStore);
  readonly facets = input<Facets | null | undefined>(null);
  readonly selection = input.required<FilterSelection>();
  readonly changed = output<FilterSelection>();
  readonly clear = output<void>();

  protected readonly chip = CHIP;
  protected readonly link = LINK;
  private readonly open = signal<ReadonlySet<FilterKey>>(new Set());

  protected readonly groups = computed<FacetGroup[]>(() =>
    (['size', 'color'] as const).flatMap((code) => {
      const values = this.facets()?.attributes?.[code] ?? [];
      if (!values.length) return [];
      const sorted = code === 'size' ? inSizeOrder(values, (v) => v.label) : values;
      const isLong = sorted.length > LONG;
      const isOpen = this.open().has(code);
      const limit = isLong && !isOpen ? FOLDED : sorted.length;
      const shown = shortList(sorted, limit, (v) => this.isOn(code, v.value));
      return [{ code, label: LABELS[code], shown, total: sorted.length, isLong, isOpen }];
    }),
  );

  protected readonly priceRange = computed(() => {
    const { min, max } = this.facets()?.price ?? {};
    if (!min || !max) return null;
    const taka = (price: string): string => formatTaka(price, 'whole', this.i18n.locale());
    return this.i18n.t('filter.priceRange', { min: taka(min), max: taka(max) });
  });

  protected readonly activeCount = computed(() => activeFilters(this.selection()));

  protected isOn(key: FilterKey, value: string): boolean {
    return this.selection()[key].includes(value);
  }

  protected toggle(key: FilterKey, value: string): void {
    const current = this.selection()[key];
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    this.changed.emit({ ...this.selection(), [key]: next });
  }

  protected toggleStock(): void {
    this.changed.emit({ ...this.selection(), in_stock: !this.selection().in_stock });
  }

  protected fold(key: FilterKey): void {
    this.open.update((open) =>
      open.has(key) ? new Set([...open].filter((k) => k !== key)) : new Set([...open, key]),
    );
  }

  protected applyPrice(event: Event, min: string, max: string): void {
    event.preventDefault();
    const toNum = (v: string): number | null =>
      v.trim() === '' || Number.isNaN(Number(v)) ? null : Math.max(0, Number(v));
    let lo = toNum(min);
    let hi = toNum(max);
    if (lo !== null && hi !== null && lo > hi) [lo, hi] = [hi, lo];
    this.changed.emit({ ...this.selection(), price_min: lo, price_max: hi });
  }
}

/** How many filters are set. A price range counts as one. */
export function activeFilters(s: FilterSelection): number {
  const hasPrice = s.price_min !== null || s.price_max !== null;
  return s.size.length + s.color.length + s.brand.length + Number(hasPrice) + Number(s.in_stock);
}
