import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { errorMessage } from '../../core/api';
import { NamedPipe, NumPipe } from '../../core/format';
import { I18nStore, messageOf } from '../../core/i18n.store';
import { LocalDatePipe } from '../../core/local-date';
import { Seo } from '../../core/seo';
import { ReturnsService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { PaginationComponent } from '../../shared/pagination';
import { ErrorStateComponent } from '../../shared/state-views';
import { returnStatusLook } from './return-status';
import { RETURNS_TEXT, RETURN_REASONS, RETURN_STATUS, RETURN_TYPES } from './returns.text';

@Component({
  selector: 'sc-returns-page',
  imports: [
    ErrorStateComponent,
    LocalDatePipe,
    NamedPipe,
    NumPipe,
    PaginationComponent,
    RouterLink,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-4xl">
      <h1 class="page-title">{{ text.title | t }}</h1>
      <section class="card-soft mt-6 flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div class="max-w-lg">
          <h2 class="card-title">{{ text.request | t }}</h2>
          <p class="mt-1 text-sm text-muted">{{ text.how | t }}</p>
        </div>
        <a routerLink="/account/orders" class="btn-primary">{{ text.chooseOrder | t }}</a>
      </section>

      <h2 class="mt-8 mb-4 text-2xl">{{ text.past | t }}</h2>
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
            <li class="card p-5 text-sm">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="text-base font-bold">
                  {{ r.type | named: types }} {{ r.code }} · {{ text.order | t }}
                  <a
                    [routerLink]="['/account/orders', r.order_code]"
                    class="text-brand-500 underline underline-offset-4"
                    >{{ r.order_code }}</a
                  >
                </p>
                <span class="badge" [class]="statusLook(r.status)">{{
                  r.status | named: statuses
                }}</span>
              </div>
              <p class="mt-1 text-muted">
                {{ text.requested | t: { date: (r.created_at | localDate) } }} ·
                {{ r.reason | named: reasons }}
              </p>
              @if (r.items.length) {
                <ul class="mt-2 list-inside list-disc">
                  @for (it of r.items; track $index) {
                    <li>
                      {{ i18n.pick(it.product_name, it.product_name_bn) }}
                      @if (it.variant_label) {
                        ({{ i18n.pick(it.variant_label, it.variant_label_bn) }})
                      }
                      × {{ it.qty | num }}
                    </li>
                  }
                </ul>
              }
              @if (r.description) {
                <p class="mt-2">{{ r.description }}</p>
              }
              @if (r.resolution_note) {
                <p class="mt-3 rounded-md bg-brand-100 px-4 py-3">
                  <b>{{ 'reviews.reply' | t }}</b> {{ r.resolution_note }}
                </p>
              }
            </li>
          } @empty {
            <li class="text-sm text-muted">{{ text.none | t }}</li>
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
  protected readonly i18n = inject(I18nStore);
  protected readonly text = RETURNS_TEXT;
  protected readonly types = RETURN_TYPES;
  protected readonly reasons = RETURN_REASONS;
  protected readonly statuses = RETURN_STATUS;
  protected readonly statusLook = returnStatusLook;
  protected readonly page = signal(1);
  protected readonly returns = rxResource({
    params: () => this.page(),
    stream: ({ params }) => this.service.mine(params),
  });
  protected readonly errorText = computed(() => errorMessage(this.returns.error()));

  constructor() {
    inject(Seo).set(messageOf('account.returns'));
  }
}
