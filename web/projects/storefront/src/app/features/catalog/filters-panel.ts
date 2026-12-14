import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Facets } from '../../core/api.types';
import { TakaPipe } from '../../core/format';

export interface FilterSelection {
  size: string[];
  color: string[];
  brand: string[];
  price_min: number | null;
  price_max: number | null;
  in_stock: boolean;
}

export type FilterKey = 'size' | 'color' | 'brand';

const ATTRIBUTE_LABELS: Record<string, string> = { size: 'Size', color: 'Color' };

/** Presentational facet panel: emits the next selection; the page writes it to the URL. */
@Component({
  selector: 'sc-filters-panel',
  imports: [TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      @if (activeCount() > 0) {
        <button class="text-sm font-semibold text-brand-600 hover:underline" (click)="clear.emit()">
          Clear all filters ({{ activeCount() }})
        </button>
      }

      <label class="flex cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          class="h-4 w-4 accent-brand-500"
          [checked]="selection().in_stock"
          (change)="toggleStock()"
        />
        In stock only
      </label>

      @for (group of attributeGroups(); track group.code) {
        <fieldset>
          <legend class="mb-2 text-sm font-bold uppercase tracking-wide">{{ group.label }}</legend>
          <div class="flex flex-wrap gap-2">
            @for (v of group.values; track v.value) {
              @let on = isOn(group.code, v.value);
              <button
                type="button"
                class="flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition"
                [class]="
                  on
                    ? 'border-brand-500 bg-brand-500 text-white'
                    : 'border-line hover:border-brand-400'
                "
                [attr.aria-pressed]="on"
                (click)="toggle(group.code, v.value)"
              >
                @if (v.color_hex) {
                  <span
                    class="h-3.5 w-3.5 rounded-full border border-black/10"
                    [style.background]="v.color_hex"
                  ></span>
                }
                {{ v.label }} <span class="opacity-60">{{ v.count }}</span>
              </button>
            }
          </div>
        </fieldset>
      }

      @if (facets()?.brands?.length) {
        <fieldset>
          <legend class="mb-2 text-sm font-bold uppercase tracking-wide">Brand</legend>
          <div class="space-y-1.5">
            @for (b of facets()!.brands!; track b.slug) {
              <label class="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  class="h-4 w-4 accent-brand-500"
                  [checked]="isOn('brand', b.slug)"
                  (change)="toggle('brand', b.slug)"
                />
                <span class="flex-1">{{ b.name }}</span><span class="text-xs text-muted">{{
                  b.count
                }}</span>
              </label>
            }
          </div>
        </fieldset>
      }

      <fieldset>
        <legend class="mb-2 text-sm font-bold uppercase tracking-wide">Price</legend>
        @if (facets()?.price?.min) {
          <p class="mb-2 text-xs text-muted">
            {{ facets()!.price!.min | taka }} – {{ facets()!.price!.max | taka }}
          </p>
        }
        <form class="flex items-center gap-2" (submit)="applyPrice($event, min.value, max.value)">
          <input
            #min
            type="number"
            min="0"
            inputmode="numeric"
            class="input px-2 py-1.5"
            placeholder="Min"
            aria-label="Minimum price"
            [value]="selection().price_min ?? ''"
          />
          <span class="text-muted">–</span>
          <input
            #max
            type="number"
            min="0"
            inputmode="numeric"
            class="input px-2 py-1.5"
            placeholder="Max"
            aria-label="Maximum price"
            [value]="selection().price_max ?? ''"
          />
          <button class="btn-outline px-3 py-1.5">Go</button>
        </form>
      </fieldset>
    </div>
  `,
})
export class FiltersPanelComponent {
  readonly facets = input<Facets | null | undefined>(null);
  readonly selection = input.required<FilterSelection>();
  readonly changed = output<FilterSelection>();
  readonly clear = output<void>();

  protected readonly attributeGroups = computed(() =>
    Object.entries(this.facets()?.attributes ?? {})
      .filter(([code, values]) => (code === 'size' || code === 'color') && values.length > 0)
      .map(([code, values]) => ({
        code: code as FilterKey,
        label: ATTRIBUTE_LABELS[code] ?? code,
        values,
      })),
  );

  protected readonly activeCount = computed(() => {
    const s = this.selection();
    const priceActive = s.price_min !== null || s.price_max !== null ? 1 : 0;
    return s.size.length + s.color.length + s.brand.length + priceActive + (s.in_stock ? 1 : 0);
  });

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
