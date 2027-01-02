import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

import { Shipment, StatusEvent } from '../core/api.types';
import { NamedPipe, OrderStatusPipe, hasFailed } from '../core/format';
import { I18nStore } from '../core/i18n.store';
import { LocalDatePipe } from '../core/local-date';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from './icon';
import { COURIERS, ORDER_TEXT, SHIPMENT_STATUS } from './order.text';

/** Blush card with everything that has happened to an order, and the courier's tracking number. */
@Component({
  selector: 'sc-order-timeline',
  imports: [IconComponent, LocalDatePipe, NamedPipe, OrderStatusPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (history().length || shipments().length) {
      <section class="card-soft p-5 sm:p-6">
        <h2 class="card-title">{{ text.timeline | t }}</h2>
        <ol class="mt-4 space-y-4" [attr.aria-label]="text.timeline | t">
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
                <p class="text-muted">{{ e.created_at | localDate: 'time' }}</p>
                @if (e.note) {
                  <p>{{ i18n.pick(e.note, e.note_bn) }}</p>
                }
              </div>
            </li>
          }
        </ol>
        @for (s of shipments(); track s.id) {
          <p class="mt-4 flex gap-3 border-t border-line pt-4 text-sm">
            <sc-icon name="truck" class="size-6 text-brand-500" />
            <span class="min-w-0">
              <b>{{ s.courier | named: couriers }}</b>
              @if (s.tracking_code) {
                · {{ text.tracking | t }}
                <span class="font-mono wrap-anywhere">{{ s.tracking_code }}</span>
              }
              · {{ s.status | named: shipmentStatus }}
            </span>
          </p>
        }
      </section>
    }
  `,
})
export class OrderTimelineComponent {
  protected readonly i18n = inject(I18nStore);
  protected readonly text = ORDER_TEXT;
  protected readonly couriers = COURIERS;
  protected readonly shipmentStatus = SHIPMENT_STATUS;
  readonly history = input<StatusEvent[]>([]);
  readonly shipments = input<Shipment[]>([]);
  protected readonly hasFailed = hasFailed;
}
