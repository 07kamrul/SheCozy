import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { TrackResult } from '../../core/api.types';
import { focusAfterRender } from '../../core/focus';
import { OrderStatusPipe, TakaPipe, statusLook } from '../../core/format';
import { I18nStore, messageOf } from '../../core/i18n.store';
import { Message } from '../../core/i18n/message';
import { LocalDatePipe } from '../../core/local-date';
import { Seo } from '../../core/seo';
import { OrderService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { OrderItemsComponent } from '../../shared/order-items';
import { OrderTimelineComponent } from '../../shared/order-timeline';
import { ORDER_TEXT } from '../../shared/order.text';
import { normalizeCode, normalizePhone } from '../checkout/checkout.logic';
import { TRACK_TEXT } from './track.text';

const STEPS = ['pending', 'confirmed', 'processing', 'shipped', 'delivered'] as const;

@Component({
  selector: 'sc-track-page',
  imports: [
    IconComponent,
    LocalDatePipe,
    OrderItemsComponent,
    OrderStatusPipe,
    OrderTimelineComponent,
    TakaPipe,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (result(); as r) {
      <div class="container-sc max-w-3xl py-8">
        <button
          type="button"
          class="inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-brand-500 hover:underline"
          (click)="back()"
        >
          <sc-icon name="arrow-left" class="size-4" /> {{ 'track.title' | t }}
        </button>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h1 #found class="page-title outline-none" tabindex="-1">
            {{ orderText.title | t: { code: r.code } }}
          </h1>
          <span class="badge" [class]="statusLook(r.status)">{{ r.status | orderStatus }}</span>
        </div>
        <p class="mt-1 text-sm text-muted">
          {{ orderText.placed | t: { date: (r.created_at | localDate) } }} ·
          {{ r.grand_total | taka }} ·
          {{ text.deliveringTo | t: { place: i18n.pick(r.address_hint, r.address_hint_bn) } }}
        </p>

        @if (stepIndex(r.status) >= 0) {
          <ol class="mt-6 grid grid-cols-5 gap-1.5 text-center text-[11px] sm:text-xs">
            @for (s of steps; track s; let i = $index) {
              <li [attr.aria-current]="i === stepIndex(r.status) ? 'step' : null">
                <div
                  class="mb-1.5 h-1.5 rounded-full"
                  [class]="i <= stepIndex(r.status) ? 'bg-brand-500' : 'bg-gray-200'"
                ></div>
                <span [class.font-bold]="i === stepIndex(r.status)">{{ s | orderStatus }}</span>
              </li>
            }
          </ol>
        }
        <sc-order-timeline class="mt-6" [history]="r.history" [shipments]="r.shipments" />
        <section class="card mt-6 p-5 sm:p-6">
          <h2 class="card-title mb-4">{{ 'track.items' | t }}</h2>
          <sc-order-items [items]="r.items" />
        </section>
      </div>
    } @else {
      <div class="container-sc max-w-lg py-12 sm:py-20">
        <form
          class="space-y-5 rounded-3xl border border-line/65 bg-white p-7 shadow-lg sm:p-9"
          novalidate
          (submit)="$event.preventDefault(); track()"
        >
          <div class="text-center">
            <span
              class="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-brand-100 text-brand-500"
            >
              <sc-icon name="package-search" class="size-7" />
            </span>
            <h1 class="page-title">{{ 'track.title' | t }}</h1>
            <p class="mt-2 text-sm leading-relaxed text-muted">{{ 'track.about' | t }}</p>
          </div>
          <label class="block">
            <span class="label">{{ 'track.code' | t }}</span>
            <input
              #codeField
              class="input font-mono uppercase"
              placeholder="SC100123"
              maxlength="20"
              [value]="orderCode()"
              (input)="orderCode.set($any($event.target).value)"
            />
          </label>
          <label class="block">
            <span class="label">{{ 'track.phone' | t }}</span>
            <input
              class="input"
              type="tel"
              inputmode="tel"
              autocomplete="tel"
              placeholder="01XXXXXXXXX"
              [value]="phone()"
              (input)="phone.set($any($event.target).value)"
            />
          </label>
          @if (error(); as problem) {
            <p class="field-error text-sm" role="alert">{{ problem | t }}</p>
          }
          <button class="btn-primary h-12 w-full" [disabled]="loading()">
            {{ (loading() ? 'track.checking' : 'track.submit') | t }}
          </button>
        </form>
      </div>
    }
  `,
})
export class TrackPage {
  private readonly orders = inject(OrderService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly i18n = inject(I18nStore);
  private readonly found = viewChild<ElementRef<HTMLElement>>('found');
  private readonly codeField = viewChild<ElementRef<HTMLElement>>('codeField');

  /** Prefilled from ?code= (e.g. SMS links). */
  readonly code = input<string | undefined>();
  protected readonly orderCode = linkedSignal(() => this.code() ?? '');
  protected readonly phone = signal('');
  protected readonly loading = signal(false);
  protected readonly error = signal<Message | null>(null);
  /** The order that was found. It goes away when the page's address no longer names it. */
  protected readonly result = linkedSignal<string | undefined, TrackResult | null>({
    source: this.code,
    computation: (code, before) => {
      const order = before?.value ?? null;
      return order?.code === code ? order : null;
    },
  });
  protected readonly text = TRACK_TEXT;
  protected readonly orderText = ORDER_TEXT;
  protected readonly steps = STEPS;
  protected readonly statusLook = statusLook;

  constructor() {
    inject(Seo).set(messageOf('topbar.track'));
  }

  protected stepIndex(status: string): number {
    return STEPS.indexOf(status as (typeof STEPS)[number]);
  }

  protected back(): void {
    this.result.set(null);
    focusAfterRender(this.codeField, this.injector);
  }

  protected async track(): Promise<void> {
    const code = normalizeCode(this.orderCode()).toUpperCase();
    const phone = normalizePhone(this.phone());
    if (!/^SC\d{6,}$/.test(code) || !phone) {
      this.error.set(messageOf('track.wrong'));
      return;
    }
    this.error.set(null);
    this.loading.set(true);
    try {
      const order = await firstValueFrom(
        this.orders.track(code, phone).pipe(takeUntilDestroyed(this.destroyRef)),
        { defaultValue: null },
      );
      if (!order) return; // the shopper went on to another page
      this.result.set(order);
      // The address names the order now, so "Track order" in the menu and "back" lead to an empty form.
      // Not while another page is loading: that would call the shopper back.
      if (!this.router.currentNavigation()) {
        void this.router.navigate([], { queryParams: { code: order.code } });
      }
      focusAfterRender(this.found, this.injector);
    } catch (err) {
      this.result.set(null);
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
