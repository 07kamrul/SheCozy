import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { TakaPipe } from '../../core/format';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';

/** Buy buttons above the bottom bar of phones and tablets while the ones on the page are out of sight. */
@Component({
  selector: 'sc-sticky-buy-bar',
  imports: [IconComponent, TPipe, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-x-0 bottom-[calc(3.9375rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-2 border-t border-line bg-white px-3 py-2 shadow-[0_-6px_18px_-8px_rgb(63_42_58/0.18)] transition-transform duration-200 lg:hidden"
      [class]="visible() ? 'translate-y-0' : 'translate-y-[200%]'"
      [attr.inert]="visible() ? null : ''"
    >
      @if (whatsapp(); as href) {
        <button
          type="button"
          class="flex size-12 shrink-0 items-center justify-center rounded-full border border-brand-500 text-brand-600 transition active:scale-95 disabled:opacity-50"
          [attr.aria-label]="'product.addToCart' | t"
          [disabled]="busy()"
          (click)="addToCart.emit()"
        >
          <sc-icon name="shopping-bag" />
        </button>
        <button
          type="button"
          class="btn-primary h-12 min-w-0 flex-1 flex-col gap-0 px-2 py-0 leading-tight"
          [disabled]="busy()"
          (click)="buyNow.emit()"
        >
          {{ 'product.buyNow' | t }}
          <span class="text-xs font-medium">{{ price() | taka }}</span>
        </button>
        <a
          [href]="href"
          target="_blank"
          rel="noopener noreferrer"
          class="btn-whatsapp h-12 min-w-0 flex-1 gap-2 px-2 py-0 text-[13px] leading-tight"
        >
          <sc-icon name="whatsapp" class="size-6" />
          <span class="w-min min-w-[4.75rem]">{{ 'order.whatsapp' | t }}</span>
        </a>
      } @else {
        <span class="shrink-0 px-1 font-semibold text-brand-600">{{ price() | taka }}</span>
        <button
          type="button"
          class="btn-outline h-12 flex-1 px-2"
          [disabled]="busy()"
          (click)="addToCart.emit()"
        >
          {{ 'product.addToCart' | t }}
        </button>
        <button
          type="button"
          class="btn-primary h-12 flex-1 px-2"
          [disabled]="busy()"
          (click)="buyNow.emit()"
        >
          {{ 'product.buyNow' | t }}
        </button>
      }
    </div>
  `,
})
export class StickyBuyBarComponent {
  readonly price = input.required<string | number>();
  readonly visible = input(false);
  readonly busy = input(false);
  /** Link that opens the chat, or null while the shop has no WhatsApp number. */
  readonly whatsapp = input<string | null>(null);
  readonly addToCart = output<void>();
  readonly buyNow = output<void>();
}
