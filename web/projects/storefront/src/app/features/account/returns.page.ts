import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { errorMessage } from '../../core/api';
import { Seo } from '../../core/seo';
import { ReturnsService } from '../../core/services';
import { PaginationComponent } from '../../shared/pagination';
import { ErrorStateComponent } from '../../shared/state-views';
import { returnStatusChip } from './return-status';

@Component({
  selector: 'sc-returns-page',
  imports: [RouterLink, DatePipe, PaginationComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-4xl">
      <h1 class="page-title">Returns &amp; exchanges</h1>
      <section class="card-soft mt-6 flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div class="max-w-lg">
          <h2 class="card-title">Request a return or exchange</h2>
          <p class="mt-1 text-sm text-muted">
            Open the delivered order and choose the items. Requests are accepted within 3 days of
            delivery.
          </p>
        </div>
        <a routerLink="/account/orders" class="btn-primary">Choose an order</a>
      </section>

      <h2 class="mt-8 mb-4 text-2xl">Past requests</h2>
      @if (returns.error()) {
        <sc-error [message]="errorText()" (retry)="returns.reload()" />
      } @else if (returns.isLoading() && !returns.hasValue()) {
        <div class="space-y-4">
          @for (i of [1, 2]; track i) {
            <div class="skeleton h-24 rounded-card"></div>
          }
        </div>
      } @else if (returns.hasValue()) {
        <ul class="space-y-4">
          @for (r of returns.value().items; track r.code) {
            @let chip = chipFor(r.status);
            <li class="card p-5 text-sm">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="text-base font-bold">
                  <span class="capitalize">{{ r.type }}</span> {{ r.code }} · Order
                  <a
                    [routerLink]="['/account/orders', r.order_code]"
                    class="text-brand-500 underline underline-offset-4"
                    >{{ r.order_code }}</a
                  >
                </p>
                <span class="badge" [class]="chip.classes">{{ chip.label }}</span>
              </div>
              <p class="mt-1 text-muted">
                Requested {{ r.created_at | date: 'd MMM y' }} · {{ r.reason.replaceAll('_', ' ') }}
              </p>
              @if (r.items.length) {
                <ul class="mt-2 list-inside list-disc">
                  @for (it of r.items; track $index) {
                    <li>
                      {{ it.product_name }}
                      @if (it.variant_label) {
                        ({{ it.variant_label }})
                      }
                      × {{ it.qty }}
                    </li>
                  }
                </ul>
              }
              @if (r.description) {
                <p class="mt-2">{{ r.description }}</p>
              }
              @if (r.resolution_note) {
                <p class="mt-3 rounded-md bg-brand-100 px-4 py-3">
                  <b>Our reply:</b> {{ r.resolution_note }}
                </p>
              }
            </li>
          } @empty {
            <li class="text-sm text-muted">You have not made any requests yet.</li>
          }
        </ul>
        <sc-pagination
          class="mt-8 block"
          [page]="page()"
          [limit]="10"
          [total]="returns.value().meta.total"
          (pageChange)="page.set($event)"
        />
      }
    </div>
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
