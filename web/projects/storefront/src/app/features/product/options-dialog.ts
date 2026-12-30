import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { ProductAttribute, Variant } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { MessageKey } from '../../core/i18n/en';
import { TPipe } from '../../core/t.pipe';
import { DialogDirective } from '../../shared/dialog.directive';
import { IconComponent } from '../../shared/icon';
import { OptionChoice, OptionPickerComponent } from '../../shared/option-picker';
import { Selection, matchVariant, missingOptions } from './variant-picker';

/** Asks for the options that are still missing when someone presses a buy button, then goes on from there. */
@Component({
  selector: 'sc-options-dialog',
  imports: [DialogDirective, IconComponent, OptionPickerComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="options-title"
      (scDialog)="closed.emit()"
    >
      <div class="absolute inset-0 bg-ink/50" (click)="closed.emit()"></div>
      <div
        class="relative max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-5 sm:rounded-2xl sm:p-7"
      >
        <button
          type="button"
          class="icon-btn absolute right-2 top-2"
          [attr.aria-label]="'common.close' | t"
          (click)="closed.emit()"
        >
          <sc-icon name="x" class="size-6" />
        </button>
        <h2 id="options-title" class="pr-10 text-2xl leading-tight">
          {{ 'product.selectOptionsTitle' | t }}
        </h2>
        <p class="mt-1.5 min-h-5 text-sm text-muted">
          @if (missing(); as attrs) {
            {{ 'product.selectOptionsHint' | t: { attrs } }}
          }
        </p>
        <sc-option-picker
          class="mt-5"
          [attributes]="attributes()"
          [variants]="variants()"
          [selection]="selection()"
          (chosen)="chosen.emit($event)"
        />
        @if (variant()?.in_stock === false) {
          <p class="mt-4 text-sm font-semibold text-red-700" role="alert">
            {{ 'product.outOfStock' | t }}
          </p>
        }
        <button
          type="button"
          class="btn-primary mt-6 h-12 w-full"
          [disabled]="!variant()?.in_stock || busy()"
          (click)="confirmed.emit()"
        >
          {{ action() | t }}
        </button>
      </div>
    </div>
  `,
})
export class OptionsDialogComponent {
  private readonly i18n = inject(I18nStore);
  readonly attributes = input.required<readonly ProductAttribute[]>();
  readonly variants = input.required<readonly Variant[]>();
  readonly selection = input.required<Selection>();
  /** Text of the button the shopper pressed. */
  readonly action = input.required<MessageKey>();
  /** The item is on its way to the cart. */
  readonly busy = input(false);
  readonly chosen = output<OptionChoice>();
  readonly confirmed = output<void>();
  readonly closed = output<void>();

  protected readonly variant = computed(() =>
    matchVariant(this.attributes(), this.variants(), this.selection()),
  );
  protected readonly missing = computed(() =>
    this.i18n.list(
      missingOptions(this.attributes(), this.selection()).map((attribute) =>
        this.i18n.pick(attribute.name_en, attribute.name_bn),
      ),
    ),
  );
}
