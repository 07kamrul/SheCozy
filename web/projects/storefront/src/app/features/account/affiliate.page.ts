import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { AffiliateInfo } from '../../core/api.types';
import { TakaPipe } from '../../core/format';
import { Seo } from '../../core/seo';
import { AffiliateService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { ErrorStateComponent } from '../../shared/state-views';
import { affiliateShareLink, validateApplication } from './affiliate-rules';

@Component({
  selector: 'sc-affiliate-page',
  imports: [TakaPipe, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="page-title">Affiliate programme</h1>
    <p class="mt-1 mb-6 text-muted">
      @if (info()?.status === 'approved' && info()?.commission_percent !== null) {
        Earn {{ info()?.commission_percent }}% on every delivered order placed through your link.
      } @else {
        Earn a commission on every delivered order placed through your link.
      }
    </p>
    @if (affiliate.error()) {
      <sc-error [message]="errorText()" (retry)="affiliate.reload()" />
    } @else if (!info()) {
      <div class="skeleton h-40"></div>
    } @else {
      @switch (info()!.status) {
        @case ('none') {
          <form
            class="card max-w-2xl space-y-4 p-5 sm:p-6"
            (submit)="$event.preventDefault(); apply()"
          >
            <h2 class="card-title">Tell us a little about yourself</h2>
            <label class="block">
              <span class="label">Full address</span>
              <input
                class="input"
                autocomplete="street-address"
                maxlength="255"
                [value]="address()"
                (input)="address.set($any($event.target).value)"
              />
              @if (submitted() && errors().full_address; as e) {
                <span class="field-error">{{ e }}</span>
              }
            </label>
            <label class="block">
              <span class="label">How will you promote the shop?</span>
              <textarea
                class="input min-h-28"
                maxlength="1000"
                placeholder="e.g. my Facebook page, Instagram, a group of friends…"
                [value]="channel()"
                (input)="channel.set($any($event.target).value)"
              ></textarea>
              @if (submitted() && errors().channel_description; as e) {
                <span class="field-error">{{ e }}</span>
              }
            </label>
            <button class="btn-primary" [disabled]="busy()">
              {{ busy() ? 'Sending…' : 'Apply now' }}
            </button>
          </form>
        }
        @case ('pending') {
          <p class="rounded-card bg-warning-soft p-5 text-sm text-warning">
            Thanks for applying! We are reviewing your application and will notify you once it is
            approved.
          </p>
        }
        @case ('rejected') {
          <p class="rounded-card bg-gray-100 p-5 text-sm">
            Your application was not approved this time. Please contact us if you would like to know
            more.
          </p>
        }
        @case ('approved') {
          @let a = info()!;
          <dl class="grid gap-4 sm:grid-cols-3">
            <div class="card-soft flex flex-col p-5">
              <dt class="text-xs font-bold text-muted">Commission</dt>
              <dd class="font-serif text-3xl font-semibold text-brand-500 lining-nums">
                {{ a.stats.commission | taka }}
              </dd>
            </div>
            <div class="card flex flex-col bg-brand-50 p-5">
              <dt class="text-xs font-bold text-muted">Delivered orders</dt>
              <dd class="font-serif text-3xl font-semibold text-plum lining-nums">
                {{ a.stats.delivered_orders }}
              </dd>
            </div>
            <div class="card flex flex-col bg-brand-50 p-5">
              <dt class="text-xs font-bold text-muted">Sales</dt>
              <dd class="font-serif text-3xl font-semibold text-plum lining-nums">
                {{ a.stats.delivered_sales | taka }}
              </dd>
            </div>
          </dl>
          <section class="card mt-6 p-5 sm:p-6">
            <h2 class="card-title">Your referral link</h2>
            <div class="mt-4 flex flex-col gap-3 sm:flex-row">
              <input
                class="input flex-1 bg-brand-100"
                readonly
                [value]="shareLink()"
                aria-label="Affiliate link"
                (focus)="$any($event.target).select()"
              />
              <button type="button" class="btn-primary shrink-0" (click)="copy()">Copy link</button>
            </div>
            <p class="mt-3 text-sm text-muted">
              Your code: <b class="tracking-wider text-ink">{{ a.affiliate_code }}</b>
            </p>
          </section>
        }
      }
    }
  `,
})
export class AffiliatePage {
  private readonly service = inject(AffiliateService);
  private readonly toasts = inject(Toasts);
  private readonly doc = inject(DOCUMENT);

  protected readonly affiliate = rxResource({ stream: () => this.service.mine() });
  private readonly applied = signal<AffiliateInfo | null>(null);
  protected readonly info = computed<AffiliateInfo | null>(
    () => this.applied() ?? (this.affiliate.hasValue() ? this.affiliate.value() : null),
  );
  protected readonly errorText = computed(() => errorMessage(this.affiliate.error()));

  protected readonly address = signal('');
  protected readonly channel = signal('');
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly errors = computed(() =>
    validateApplication({ full_address: this.address(), channel_description: this.channel() }),
  );
  protected readonly shareLink = computed(() => {
    const code = this.info()?.affiliate_code;
    return code ? affiliateShareLink(this.doc.location.origin, code) : '';
  });

  constructor() {
    inject(Seo).set('Affiliate programme');
  }

  protected async apply(): Promise<void> {
    this.submitted.set(true);
    if (Object.keys(this.errors()).length) return;
    this.busy.set(true);
    try {
      this.applied.set(
        await firstValueFrom(
          this.service.apply({
            full_address: this.address().trim(),
            channel_description: this.channel().trim(),
          }),
        ),
      );
      this.toasts.success('Application sent. We will be in touch soon.');
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.shareLink());
      this.toasts.success('Link copied.');
    } catch {
      this.toasts.error('Could not copy. Select the link and copy it manually.');
    }
  }
}
