import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { errorMessage } from '../../core/api';
import { Seo } from '../../core/seo';
import { ReturnsService } from '../../core/services';
import { PaginationComponent } from '../../shared/pagination';
import { EmptyStateComponent, ErrorStateComponent } from '../../shared/state-views';
import { returnStatusChip } from './return-status';

@Component({
  selector: 'sc-returns-page',
  imports: [RouterLink, DatePipe, PaginationComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-4 text-2xl sm:text-3xl">Returns &amp; exchanges</h1>
    @if (returns.error()) {
      <sc-error [message]="errorText()" (retry)="returns.reload()" />
    } @else if (returns.isLoading() && !returns.hasValue()) {
      <div class="space-y-3">@for (i of [1, 2]; track i) { <div class="skeleton h-24"></div> }</div>
    } @else if (returns.hasValue() && returns.value().items.length === 0) {
      <sc-empty title="No return requests" text="Request a return or exchange from a delivered order." ctaLink="/account/orders" />
    } @else if (returns.hasValue()) {
      <ul class="space-y-3">
        @for (r of returns.value().items; track r.code) {
          @let chip = chipFor(r.status);
          <li class="card p-4 text-sm">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="font-bold">{{ r.code }} <span class="font-normal text-muted">· {{ r.type }}</span></p>
              <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" [class]="chip.classes">{{ chip.label }}</span>
            </div>
            <p class="mt-1 text-muted">
              {{ r.created_at | date: 'd MMM y' }} · Order
              <a [routerLink]="['/account/orders', r.order_code]" class="font-semibold text-brand-600 underline">{{ r.order_code }}</a>
              · {{ r.reason.replace('_', ' ') }}
            </p>
            @if (r.items.length) {
              <ul class="mt-2 list-inside list-disc">
                @for (it of r.items; track $index) { <li>{{ it.product_name || 'Item' }}@if (it.qty) { × {{ it.qty }} }</li> }
              </ul>
            }
            @if (r.description) { <p class="mt-2">{{ r.description }}</p> }
            @if (r.resolution_note) { <p class="mt-2 rounded bg-brand-50 p-2"><b>Our reply:</b> {{ r.resolution_note }}</p> }
          </li>
        }
      </ul>
      <sc-pagination [page]="page()" [limit]="10" [total]="returns.value().meta.total" (pageChange)="page.set($event)" />
    }
  `,
})
export class ReturnsPage {
  private readonly service = inject(ReturnsService);
  protected readonly page = signal(1);
  protected readonly returns = rxResource({
    params: () => this.page(),
    stream: ({ params }) => this.service.mine(params),
  });
  protected readonly errorText = computed(() => errorMessage(this.returns.error()));
  protected readonly chipFor = returnStatusChip;

  constructor() {
    inject(Seo).set('Returns');
  }
}
