import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { TakaPipe } from '../../core/format';

/** D4: mobile action bar shown once the main buy buttons scroll out of view. */
@Component({
  selector: 'sc-sticky-buy-bar',
  imports: [TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-x-0 bottom-14 z-30 flex items-center gap-2 border-t border-line bg-white p-2 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] transition-transform duration-200 lg:hidden"
      [class]="visible() ? 'translate-y-0' : 'translate-y-[200%]'"
      [attr.aria-hidden]="!visible()"
      [attr.inert]="visible() ? null : ''"
    >
      <span class="shrink-0 px-1 text-base font-bold text-brand-600">{{ price() | taka }}</span>
      <button class="btn-outline flex-1 px-2" [disabled]="busy()" (click)="addToCart.emit()">
        Add to cart
      </button>
      <button class="btn-primary flex-1 px-2" [disabled]="busy()" (click)="buyNow.emit()">
        Buy now
      </button>
    </div>
  `,
})
export class StickyBuyBarComponent {
  readonly price = input.required<string>();
  readonly visible = input(false);
  readonly busy = input(false);
  readonly addToCart = output<void>();
  readonly buyNow = output<void>();
}
