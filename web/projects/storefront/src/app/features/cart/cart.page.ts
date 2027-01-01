import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';

import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { CartStore } from '../../core/cart.store';
import { TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { QtyStepperComponent } from '../../shared/qty-stepper';
import { EmptyStateComponent } from '../../shared/state-views';

/** Editorial 2-column Luxury Shopping Bag with sticky Order Summary card and discreet packaging assurance. */
@Component({
  selector: 'sc-cart-page',
  imports: [
    EmptyStateComponent,
    IconComponent,
    NgOptimizedImage,
    QtyStepperComponent,
    RouterLink,
    TakaPipe,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc py-8 lg:py-12">
      @let c = cart.cart();
      @if (!c || c.items.length === 0) {
        <div class="mx-auto max-w-3xl rounded-3xl border border-line/60 bg-white p-8 shadow-sm">
          <sc-empty
            [title]="'cart.empty' | t"
            [text]="'cart.emptyText' | t"
            ctaLink="/shop"
            [ctaLabel]="'cart.start' | t"
          />
        </div>
      } @else {
        <div class="mb-6 flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h1 class="page-title">{{ 'cart.title' | t }}</h1>
            <p class="mt-1 text-sm text-muted">
              {{ cart.count() }}
              {{
                i18n.locale() === 'bn'
                  ? 'টি পণ্য আপনার ব্যাগে আছে'
                  : cart.count() === 1
                    ? 'item in your bag'
                    : 'items in your bag'
              }}
            </p>
          </div>
          <a
            routerLink="/shop"
            class="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-500 transition hover:text-brand-600 hover:underline underline-offset-4"
          >
            <sc-icon name="arrow-left" class="size-4" />
            <span>{{ i18n.locale() === 'bn' ? 'শপিং চালিয়ে যান' : 'Continue shopping' }}</span>
          </a>
        </div>

        <div class="grid gap-7 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start">
          <!-- Left: Editorial Bag Line Cards -->
          <ul class="space-y-4">
            @for (line of c.items; track line.id) {
              <li
                class="flex flex-col gap-4 rounded-2xl border border-line/60 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:p-5"
              >
                <a
                  [routerLink]="['/product', line.product_slug]"
                  class="relative h-28 w-24 shrink-0 overflow-hidden rounded-xl border border-line/40 bg-brand-50"
                >
                  <img
                    [ngSrc]="line.image_url || placeholder"
                    [alt]="line.product_name"
                    fill
                    sizes="96px"
                    class="object-cover"
                  />
                </a>
                <div class="flex min-w-0 flex-1 flex-col gap-2">
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <a
                        [routerLink]="['/product', line.product_slug]"
                        class="line-clamp-2 text-base font-semibold text-plum transition hover:text-brand-500"
                        >{{ line.product_name }}</a
                      >
                      @if (line.variant_label) {
                        <p
                          class="mt-1 inline-flex rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-muted"
                        >
                          {{ line.variant_label }}
                        </p>
                      }
                      @if (line.warning) {
                        <p class="mt-1 text-xs font-semibold text-warning">{{ line.warning }}</p>
                      }
                    </div>
                    <button
                      type="button"
                      class="flex size-9 shrink-0 items-center justify-center rounded-full border border-line/60 bg-brand-50/70 text-muted transition hover:border-brand-500 hover:bg-brand-500 hover:text-white"
                      [disabled]="cart.busy()"
                      [attr.aria-label]="'cart.remove' | t: { name: line.product_name }"
                      (click)="cart.remove(line.id)"
                    >
                      <sc-icon name="trash" class="size-4" />
                    </button>
                  </div>

                  <div class="mt-1 flex flex-wrap items-center justify-between gap-3 pt-1">
                    <sc-qty-stepper
                      [qty]="line.qty"
                      [max]="line.available"
                      [disabled]="cart.busy()"
                      (qtyChange)="cart.setQty(line.id, $event)"
                    />
                    <div class="text-right tabular-nums">
                      <p class="text-xs text-muted">{{ line.unit_price | taka }} × {{ line.qty }}</p>
                      <p class="text-base font-bold text-brand-500">{{ line.line_total | taka }}</p>
                    </div>
                  </div>
                </div>
              </li>
            }
          </ul>

          <!-- Right: Sticky Order Summary Card -->
          <aside class="lg:sticky lg:top-24">
            <div class="rounded-3xl border border-line/65 bg-white p-6 shadow-md">
              <h2 class="font-serif text-xl font-semibold text-plum">
                {{ i18n.locale() === 'bn' ? 'অর্ডার সারাংশ' : 'Order Summary' }}
              </h2>

              <dl class="mt-5 space-y-3 text-sm">
                <div class="flex justify-between">
                  <dt class="text-muted">{{ 'cart.subtotal' | t }}</dt>
                  <dd class="font-semibold text-plum tabular-nums">{{ c.subtotal | taka }}</dd>
                </div>
                @if (+c.discount > 0) {
                  <div class="flex justify-between text-success">
                    <dt>{{ 'cart.discount' | t }}</dt>
                    <dd class="font-semibold tabular-nums">−{{ c.discount | taka }}</dd>
                  </div>
                }
                <div class="flex justify-between">
                  <dt class="text-muted">
                    {{ i18n.locale() === 'bn' ? 'ডেলিভারি' : 'Delivery' }}
                  </dt>
                  <dd class="text-xs font-medium text-muted">
                    {{ i18n.locale() === 'bn' ? 'চেকআউটে হিসাব হবে' : 'Calculated at checkout' }}
                  </dd>
                </div>
                <div
                  class="flex items-baseline justify-between border-t border-line/60 pt-3.5 text-base font-bold"
                >
                  <dt class="text-plum">{{ i18n.locale() === 'bn' ? 'আনুমানিক মোট' : 'Estimated Total' }}</dt>
                  <dd class="text-xl text-brand-500 tabular-nums">{{ c.subtotal | taka }}</dd>
                </div>
              </dl>

              <a routerLink="/checkout" class="btn-primary mt-6 h-12 w-full text-[15px]">
                {{ 'cart.toCheckout' | t }}
                <sc-icon name="arrow-right" class="size-4" />
              </a>

              <div
                class="mt-5 flex items-start gap-2.5 rounded-2xl border border-line/55 bg-brand-50/85 p-3.5 text-xs text-muted"
              >
                <sc-icon name="package" class="mt-0.5 size-4 shrink-0 text-brand-500" />
                <p class="leading-relaxed">
                  {{
                    i18n.locale() === 'bn'
                      ? '১০০% গোপনীয় প্লেইন-বক্স প্যাকেজিং এবং সারাদেশে ক্যাশ অন ডেলিভারি।'
                      : 'Discreetly packed in an unmarked plain box with Cash on Delivery nationwide.'
                  }}
                </p>
              </div>
            </div>
          </aside>
        </div>
      }
    </div>
  `,
})
export class CartPage {
  protected readonly cart = inject(CartStore);
  protected readonly i18n = inject(I18nStore);
  protected readonly placeholder = PLACEHOLDER_IMAGE;

  constructor() {
    inject(Seo).set('Shopping cart');
  }
}
