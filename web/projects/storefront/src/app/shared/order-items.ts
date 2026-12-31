import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { OrderItem } from '../core/api.types';
import { PLACEHOLDER_IMAGE } from '../core/brand';
import { TakaPipe } from '../core/format';

/** What was ordered, shared by the success, tracking and account pages. */
@Component({
  selector: 'sc-order-items',
  imports: [RouterLink, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <ul class="divide-y divide-line">
      @for (item of items(); track item.id) {
        <li class="flex gap-4 py-4 first:pt-0 last:pb-0">
          <img
            [src]="item.image_url || placeholder"
            [alt]="item.product_name"
            class="h-24 w-18 shrink-0 rounded-md bg-brand-50 object-cover"
            loading="lazy"
          />
          <div class="min-w-0 flex-1 text-sm">
            <a
              [routerLink]="['/product', item.product_slug]"
              class="line-clamp-2 text-base font-bold hover:text-brand-600"
              >{{ item.product_name }}</a
            >
            <p class="mt-0.5 text-muted">
              @if (item.variant_label) {
                {{ item.variant_label }} ·
              }
              {{ item.unit_price | taka }} × {{ item.qty }}
            </p>
            <p class="mt-1 font-bold text-brand-500">{{ item.line_total | taka }}</p>
          </div>
        </li>
      }
    </ul>
  `,
})
export class OrderItemsComponent {
  readonly items = input.required<OrderItem[]>();
  protected readonly placeholder = PLACEHOLDER_IMAGE;
}
