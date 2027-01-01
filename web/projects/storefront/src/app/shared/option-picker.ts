import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { AttributeValue, ProductAttribute, Variant } from '../core/api.types';
import { I18nStore } from '../core/i18n.store';
import { inSizeOrder } from '../core/size-order';
import { TPipe } from '../core/t.pipe';
import { Selection, isValueAvailable } from '../features/product/variant-picker';

export interface OptionChoice {
  attributeId: number;
  valueId: number;
}

const PILL =
  'inline-flex h-11 min-w-13 items-center justify-center gap-2 rounded-full border px-4 text-xs font-semibold transition duration-200';

/** Buttons for size, colour and any other option of a product. Sold-out ones can be chosen for a stock alert. */
@Component({
  selector: 'sc-option-picker',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block space-y-5' },
  template: `
    @for (option of options(); track option.id) {
      <fieldset>
        <legend class="mb-2.5 text-sm font-semibold text-plum">
          {{ i18n.pick(option.name_en, option.name_bn) }}:
          <span class="font-medium text-brand-500">{{ chosenName(option) }}</span>
        </legend>
        <div class="flex flex-wrap gap-2">
          @for (value of option.values; track value.id) {
            @let on = selection()[option.id] === value.id;
            @let available = isAvailable(option.id, value.id);
            @let label = available ? name(value) : ('option.soldOut' | t: { name: name(value) });
            <button
              type="button"
              [class]="
                pill +
                (on
                  ? ' border-brand-500 bg-brand-500 text-white shadow-sm'
                  : available
                    ? ' border-line/85 bg-white text-plum hover:border-brand-400 hover:bg-brand-50 hover:text-brand-500'
                    : ' border-dashed border-line bg-brand-50/40 text-muted') +
                (available ? '' : ' line-through')
              "
              [attr.aria-label]="label"
              [attr.aria-pressed]="on"
              (click)="chosen.emit({ attributeId: option.id, valueId: value.id })"
            >
              @if (value.color_hex) {
                <span
                  class="size-4 shrink-0 rounded-full border border-black/15 shadow-xs"
                  [style.background-color]="value.color_hex"
                ></span>
              }
              {{ name(value) }}
            </button>
          }
        </div>
      </fieldset>
    }
  `,
})
export class OptionPickerComponent {
  protected readonly i18n = inject(I18nStore);
  readonly attributes = input.required<readonly ProductAttribute[]>();
  readonly variants = input.required<readonly Variant[]>();
  readonly selection = input.required<Selection>();
  readonly chosen = output<OptionChoice>();

  protected readonly pill = PILL;
  protected readonly options = computed(() =>
    this.attributes().map((attribute) =>
      attribute.code === 'size'
        ? { ...attribute, values: inSizeOrder(attribute.values, (value) => value.label_en) }
        : attribute,
    ),
  );

  protected name(value: AttributeValue): string {
    return this.i18n.pick(value.label_en, value.label_bn);
  }

  protected chosenName(attribute: ProductAttribute): string {
    const value = attribute.values.find((v) => v.id === this.selection()[attribute.id]);
    return value ? this.name(value) : '';
  }

  protected isAvailable(attributeId: number, valueId: number): boolean {
    return isValueAvailable(attributeId, valueId, this.variants(), this.selection());
  }
}
