import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { Shipment, StatusEvent } from '../core/api.types';
import { OrderStatusPipe, hasFailed } from '../core/format';
import { IconComponent } from './icon';

/** Blush card with everything that has happened to an order, and the courier's tracking number. */
@Component({
  selector: 'sc-order-timeline',
  imports: [DatePipe, IconComponent, OrderStatusPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (history().length || shipments().length) {
      <section class="card-soft p-5 sm:p-6">
        <h2 class="card-title">Delivery timeline</h2>
        <ol class="mt-4 space-y-4" aria-label="Order timeline">
          @for (e of history(); track $index) {
            @let failed = hasFailed(e.to_status);
            <li class="flex gap-3">
              <span
                class="flex size-6 shrink-0 items-center justify-center rounded-full border-2"
                [class]="failed ? 'border-error text-error' : 'border-success text-success'"
                aria-hidden="true"
                ><sc-icon [name]="failed ? 'x' : 'check'" class="size-3.5"
              /></span>
              <div class="min-w-0 text-sm">
                <p class="font-bold">{{ e.to_status | orderStatus }}</p>
                <p class="text-muted">{{ e.created_at | date: 'd MMM y, h:mm a' }}</p>
                @if (e.note) {
                  <p>{{ e.note }}</p>
                }
              </div>
            </li>
          }
        </ol>
        @for (s of shipments(); track s.id) {
          <p class="mt-4 flex gap-3 border-t border-line pt-4 text-sm">
            <sc-icon name="truck" class="size-6 text-brand-500" />
            <span class="min-w-0">
              <b class="capitalize">{{ s.courier }}</b>
              @if (s.tracking_code) {
                · Tracking: <span class="font-mono wrap-anywhere">{{ s.tracking_code }}</span>
              }
              · <span class="capitalize">{{ s.status.replaceAll('_', ' ') }}</span>
            </span>
          </p>
        }
      </section>
    }
  `,
})
export class OrderTimelineComponent {
  readonly history = input<StatusEvent[]>([]);
  readonly shipments = input<Shipment[]>([]);
  protected readonly hasFailed = hasFailed;
}
