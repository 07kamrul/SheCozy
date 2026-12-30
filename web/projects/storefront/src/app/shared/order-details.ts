import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { OrderItem, Shipment, StatusEvent } from '../core/api.types';
import { OrderStatusPipe, TakaPipe } from '../core/format';
import { PLACEHOLDER_IMAGE } from '../core/brand';
import { IconComponent } from './icon';

/** Line items + status timeline + shipment info, shared by success, tracking and account pages. */
@Component({
  selector: 'sc-order-details',
  imports: [DatePipe, IconComponent, RouterLink, TakaPipe, OrderStatusPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="divide-y divide-line">
      @for (item of items(); track item.id) {
        <li class="flex gap-3 py-3">
          <img
            [src]="item.image_url || placeholder"
            [alt]="item.product_name"
            class="h-20 w-16 shrink-0 rounded bg-brand-50 object-cover"
            loading="lazy"
          />
          <div class="min-w-0 flex-1 text-sm">
            <a
              [routerLink]="['/product', item.product_slug]"
              class="line-clamp-2 font-semibold hover:text-brand-600"
              >{{ item.product_name }}</a
            >
            <p class="text-muted">
              {{ item.variant_label }} · {{ item.unit_price | taka }} × {{ item.qty }}
            </p>
          </div>
          <p class="shrink-0 text-sm font-bold">{{ item.line_total | taka }}</p>
        </li>
      }
    </ul>

    @if (shipments().length) {
      <div class="mt-4 rounded-lg bg-brand-50 p-3 text-sm">
        @for (s of shipments(); track s.id) {
          <p>
            <sc-icon name="truck" class="mr-1 inline-block size-4 align-[-0.2em] text-brand-500" />
            <b class="capitalize">{{ s.courier }}</b>
            @if (s.tracking_code) {
              · Tracking: <span class="font-mono">{{ s.tracking_code }}</span>
            }
            · <span class="capitalize">{{ s.status.replaceAll('_', ' ') }}</span>
          </p>
        }
      </div>
    }

    @if (history().length) {
      <ol class="mt-5 space-y-3 border-l-2 border-brand-200 pl-4" aria-label="Order timeline">
        @for (e of history(); track $index) {
          <li class="relative">
            <span class="absolute -left-[1.4rem] top-1 h-3 w-3 rounded-full bg-brand-500"></span>
            <p class="text-sm font-semibold">{{ e.to_status | orderStatus }}</p>
            <p class="text-xs text-muted">{{ e.created_at | date: 'd MMM y, h:mm a' }}</p>
            @if (e.note) {
              <p class="text-xs text-gray-600">{{ e.note }}</p>
            }
          </li>
        }
      </ol>
    }
  `,
})
export class OrderDetailsComponent {
  readonly items = input.required<OrderItem[]>();
  readonly history = input<StatusEvent[]>([]);
  readonly shipments = input<Shipment[]>([]);
  protected readonly placeholder = PLACEHOLDER_IMAGE;
}
