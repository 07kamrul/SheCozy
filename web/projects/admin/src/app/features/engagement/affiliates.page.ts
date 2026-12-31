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
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-ink">Affiliate applications</h1>
        <p class="mt-0.5 text-sm text-muted">
          Review creator applications and manage affiliate commission rates.
        </p>
      </div>
      <div class="inline-flex rounded-full border border-line bg-white p-1 shadow-xs" role="group">
        @for (t of tabs; track t) {
          <button
            type="button"
            class="rounded-full px-3.5 py-1 text-xs font-semibold capitalize transition"
            [class]="tab() === t ? 'bg-sidebar text-white' : 'text-muted hover:text-ink'"
            [attr.aria-pressed]="tab() === t"
            (click)="tab.set(t)"
          >
            {{ t || 'All' }}
          </button>
        }
      </div>
    </div>

    <div class="space-y-3.5">
      @for (a of applications.value()?.items ?? []; track a.id) {
        <article class="card p-5">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p class="font-bold text-ink">
                <a [routerLink]="['/customers', a.user_id]" class="hover:text-brand-500 hover:underline">
                  {{ a.full_name ?? 'Customer #' + a.user_id }}
                </a>
              </p>
              <p class="mt-0.5 text-xs text-muted">
                Applied {{ a.created_at | date: 'd MMM y' }} · Commission
                <b class="text-ink">{{ a.commission_percent }}%</b>
                @if (a.affiliate_code) {
                  · Code
                  <span class="rounded bg-surface-low px-1.5 py-0.5 font-mono text-ink">
                    {{ a.affiliate_code }}
                  </span>
                }
              </p>
            </div>
            <sca-status [value]="a.status" />
          </div>

          <button
            type="button"
            class="mt-2.5 text-xs font-bold text-brand-500 hover:underline"
            (click)="toggle(a.id)"
          >
            {{ openId() === a.id ? 'Hide details' : 'View details' }}
          </button>

          @if (openId() === a.id) {
            <dl class="mt-3 grid gap-2.5 rounded-xl bg-surface-low/60 p-4 text-sm sm:grid-cols-[11rem_1fr]">
              <dt class="text-xs font-semibold uppercase tracking-wide text-muted">Address</dt>
              <dd class="whitespace-pre-line text-ink">{{ a.full_address }}</dd>
              <dt class="text-xs font-semibold uppercase tracking-wide text-muted">
                Channels / audience
              </dt>
              <dd class="whitespace-pre-line text-ink">{{ a.channel_description }}</dd>
            </dl>
            @if (canWrite() && a.status !== 'approved') {
              <div class="mt-4 flex flex-wrap items-end gap-2.5 text-sm">
                <label class="block">
                  <span class="label">Commission % (blank = {{ a.commission_percent }})</span>
                  <input
                    class="input w-44"
                    inputmode="decimal"
                    placeholder="e.g. 8"
                    [value]="commission()"
                    (input)="commission.set($any($event.target).value)"
                  />
                </label>
                <button type="button" class="btn-primary py-2" [disabled]="busy()" (click)="approve(a)">
                  Approve
                </button>
                @if (a.status !== 'rejected') {
                  <button
                    type="button"
                    class="btn-outline border-error/40 py-2 text-error hover:bg-error-soft/50"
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
        <div class="card py-12 text-center text-sm text-muted">
          {{ applications.isLoading() ? 'Loading…' : 'No applications here.' }}
        </div>
      }
    </div>

    @if (applications.error()) {
      <p class="field-error mt-3">
        Could not load applications.
        <button type="button" class="underline" (click)="applications.reload()">Retry</button>
      </p>
    }
    @if (applications.hasValue()) {
      <sc-pagination
        class="mt-5 block"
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
