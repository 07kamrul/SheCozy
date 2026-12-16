import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { Toasts } from '@shecozy/core/toasts';
import { PaginationComponent } from '@shecozy/shared/pagination';
import { AdminAuth } from '../../core/admin-auth';
import { PAGE_SIZE } from '../../core/admin.services';
import { AffiliatesApi } from '../../core/engagement.services';
import { AffiliateApplication } from '../../core/engagement.types';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';
import { COMMISSION_MAX, parseCommission } from './engagement.logic';

@Component({
  selector: 'sca-affiliates-page',
  imports: [RouterLink, DatePipe, PaginationComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-xl font-bold">Affiliate applications</h1>
      <div class="flex gap-1">
        @for (t of tabs; track t) {
          <button
            class="rounded-full px-3 py-1 text-sm capitalize"
            [class]="tab() === t ? 'bg-ink text-white' : 'bg-white border border-line'"
            (click)="tab.set(t)"
          >
            {{ t || 'All' }}
          </button>
        }
      </div>
    </div>
    <div class="space-y-3">
      @for (a of applications.value()?.items ?? []; track a.id) {
        <article class="card p-4">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p class="font-semibold">
                <a [routerLink]="['/customers', a.user_id]" class="hover:underline">{{
                  a.full_name ?? 'Customer #' + a.user_id
                }}</a>
              </p>
              <p class="text-xs text-muted">
                Applied {{ a.created_at | date: 'd MMM y' }} · Commission {{ a.commission_percent }}%
                @if (a.affiliate_code) {
                  · Code <span class="font-mono">{{ a.affiliate_code }}</span>
                }
              </p>
            </div>
            <sca-status [value]="a.status" />
          </div>
          <button class="mt-2 text-sm text-brand-600 hover:underline" (click)="toggle(a.id)">
            {{ openId() === a.id ? 'Hide details' : 'View details' }}
          </button>
          @if (openId() === a.id) {
            <dl class="mt-2 grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
              <dt class="text-muted">Address</dt>
              <dd class="whitespace-pre-line">{{ a.full_address }}</dd>
              <dt class="text-muted">Channels / audience</dt>
              <dd class="whitespace-pre-line">{{ a.channel_description }}</dd>
            </dl>
            @if (canWrite() && a.status !== 'approved') {
              <div class="mt-3 flex flex-wrap items-end gap-2 text-sm">
                <label class="block">
                  <span class="label">Commission % (blank = {{ a.commission_percent }})</span>
                  <input
                    class="input w-40"
                    inputmode="decimal"
                    placeholder="e.g. 8"
                    [value]="commission()"
                    (input)="commission.set($any($event.target).value)"
                  />
                </label>
                <button class="btn-primary py-1.5" [disabled]="busy()" (click)="approve(a)">
                  Approve
                </button>
                @if (a.status !== 'rejected') {
                  <button
                    class="btn-outline py-1.5 text-red-600"
                    [disabled]="busy()"
                    (click)="reject(a)"
                  >
                    Reject
                  </button>
                }
              </div>
            }
          }
        </article>
      } @empty {
        <p class="card p-8 text-center text-sm text-muted">
          {{ applications.isLoading() ? 'Loading…' : 'No applications here.' }}
        </p>
      }
    </div>
    @if (applications.error()) {
      <p class="field-error mt-2">
        Could not load applications.
        <button class="underline" (click)="applications.reload()">Retry</button>
      </p>
    }
    @if (applications.hasValue()) {
      <sc-pagination
        class="mt-4 block"
        [page]="page()"
        [total]="applications.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }
  `,
})
export class AffiliatesPage {
  private readonly api = inject(AffiliatesApi);
  private readonly auth = inject(AdminAuth);
  private readonly toasts = inject(Toasts);
  private readonly runner = actionRunner();

  protected readonly tabs = ['pending', 'approved', 'rejected', ''];
  protected readonly pageSize = PAGE_SIZE;
  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('marketing.write'));
  protected readonly tab = signal('pending');
  protected readonly page = linkedSignal(() => (this.tab(), 1));
  protected readonly openId = signal<number | null>(null);
  protected readonly commission = signal('');
  protected readonly applications = rxResource({
    params: () => ({ status: this.tab() || null, page: this.page() }),
    stream: ({ params }) => this.api.list(params),
  });

  protected toggle(id: number): void {
    this.commission.set('');
    this.openId.update((current) => (current === id ? null : id));
  }

  protected async approve(a: AffiliateApplication): Promise<void> {
    const parsed = parseCommission(this.commission());
    if (!parsed.ok) {
      this.toasts.error(`Commission must be a number between 0 and ${COMMISSION_MAX}.`);
      return;
    }
    const ok = await this.runner.run(
      () => firstValueFrom(this.api.approve(a.id, parsed.value)),
      'Affiliate approved',
    );
    if (ok) this.done();
  }

  protected async reject(a: AffiliateApplication): Promise<void> {
    if (!confirm(`Reject the application from ${a.full_name ?? 'this customer'}?`)) return;
    const ok = await this.runner.run(
      () => firstValueFrom(this.api.reject(a.id)),
      'Application rejected',
    );
    if (ok) this.done();
  }

  private done(): void {
    this.openId.set(null);
    this.applications.reload();
  }
}
