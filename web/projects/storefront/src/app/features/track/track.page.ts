import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { TrackResult } from '../../core/api.types';
import { OrderStatusPipe, TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { OrderService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { OrderDetailsComponent } from '../../shared/order-details';
import { PageHeadComponent } from '../../shared/page-head';
import { normalizePhone } from '../checkout/checkout.logic';

const STEPS = ['pending', 'confirmed', 'processing', 'shipped', 'delivered'] as const;

@Component({
  selector: 'sc-track-page',
  imports: [DatePipe, OrderDetailsComponent, OrderStatusPipe, PageHeadComponent, TakaPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sc-page-head narrow [title]="'track.title' | t" [text]="'track.about' | t" />
    <div class="container-sc max-w-3xl pt-9 sm:pt-14">
      <form
        class="card grid gap-3 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        (submit)="$event.preventDefault(); track()"
      >
        <label class="block">
          <span class="label">{{ 'track.code' | t }}</span>
          <input
            class="input uppercase"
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
            placeholder="01XXXXXXXXX"
            [value]="phone()"
            (input)="phone.set($any($event.target).value)"
          />
        </label>
        <button class="btn-primary" [disabled]="loading()">
          {{ (loading() ? 'track.checking' : 'track.submit') | t }}
        </button>
      </form>
      @if (error()) {
        <p class="field-error mt-3" role="alert">{{ error() }}</p>
      }

      @if (result(); as r) {
        <section class="card mt-6 p-5" aria-live="polite">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="text-xl">Order {{ r.code }}</h2>
            <p class="text-sm text-muted">
              Placed {{ r.created_at | date: 'd MMM y' }} · {{ r.grand_total | taka }}
            </p>
          </div>
          <p class="mt-1 text-sm">
            Current status: <b class="text-brand-600">{{ r.status | orderStatus }}</b> · Delivering
            to {{ r.address_hint }}
          </p>

          @if (stepIndex(r.status) >= 0) {
            <ol class="mt-5 grid grid-cols-5 gap-1 text-center text-[11px] sm:text-xs">
              @for (s of steps; track s; let i = $index) {
                <li [attr.aria-current]="i === stepIndex(r.status) ? 'step' : null">
                  <div
                    class="mb-1 h-2 rounded-full"
                    [class]="i <= stepIndex(r.status) ? 'bg-brand-500' : 'bg-gray-200'"
                  ></div>
                  <span [class.font-bold]="i === stepIndex(r.status)">{{ s | orderStatus }}</span>
                </li>
              }
            </ol>
          }
          <div class="mt-5">
            <sc-order-details [items]="r.items" [history]="r.history" [shipments]="r.shipments" />
          </div>
        </section>
      }
    </div>
  `,
})
export class TrackPage {
  private readonly orders = inject(OrderService);
  private readonly i18n = inject(I18nStore);

  /** Prefilled from ?code= (e.g. SMS links). */
  readonly code = input<string | undefined>();
  protected readonly orderCode = linkedSignal(() => this.code() ?? '');
  protected readonly phone = signal('');
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<TrackResult | null>(null);
  protected readonly steps = STEPS;

  constructor() {
    inject(Seo).set('Track order');
  }

  protected stepIndex(status: string): number {
    return STEPS.indexOf(status as (typeof STEPS)[number]);
  }

  protected async track(): Promise<void> {
    const code = this.orderCode().trim().toUpperCase();
    const phone = normalizePhone(this.phone());
    if (!/^SC\d{6,}$/.test(code) || !phone) {
      this.error.set(this.i18n.t('track.wrong'));
      return;
    }
    this.error.set(null);
    this.loading.set(true);
    try {
      this.result.set(await firstValueFrom(this.orders.track(code, phone)));
    } catch (err) {
      this.result.set(null);
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
