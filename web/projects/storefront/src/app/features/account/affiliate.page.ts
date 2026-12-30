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
    <h1 class="mb-4 text-2xl sm:text-3xl">Affiliate programme</h1>
    @if (affiliate.error()) {
      <sc-error [message]="errorText()" (retry)="affiliate.reload()" />
    } @else if (!info()) {
      <div class="skeleton h-40"></div>
    } @else {
      @switch (info()!.status) {
        @case ('none') {
          <p class="mb-4 text-sm text-muted">Earn a commission on every delivered order placed through your link. Tell us a little about yourself to apply.</p>
          <form class="card max-w-xl space-y-4 p-5" (submit)="$event.preventDefault(); apply()">
            <label class="block">
              <span class="label">Full address</span>
              <input class="input" autocomplete="street-address" maxlength="255" [value]="address()" (input)="address.set($any($event.target).value)" />
              @if (submitted() && errors().full_address; as e) { <span class="field-error">{{ e }}</span> }
            </label>
            <label class="block">
              <span class="label">How will you promote the shop?</span>
              <textarea class="input min-h-28" maxlength="1000" placeholder="e.g. my Facebook page, Instagram, a group of friends…" [value]="channel()" (input)="channel.set($any($event.target).value)"></textarea>
              @if (submitted() && errors().channel_description; as e) { <span class="field-error">{{ e }}</span> }
            </label>
            <button class="btn-primary" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Apply now' }}</button>
          </form>
        }
        @case ('pending') {
          <p class="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">Thanks for applying! We are reviewing your application and will notify you once it is approved.</p>
        }
        @case ('rejected') {
          <p class="rounded-lg bg-gray-100 p-4 text-sm">Your application was not approved this time. Please contact us if you would like to know more.</p>
        }
        @case ('approved') {
          @let a = info()!;
          <div class="card max-w-xl space-y-4 p-5">
            <div>
              <p class="text-sm text-muted">Your affiliate code</p>
              <p class="text-2xl font-bold tracking-wider text-brand-600">{{ a.affiliate_code }}</p>
              @if (a.commission_percent !== null) { <p class="text-sm text-muted">Commission: {{ a.commission_percent }}% of delivered sales</p> }
            </div>
            <div>
              <p class="label">Your shareable link</p>
              <div class="flex gap-2">
                <input class="input" readonly [value]="shareLink()" aria-label="Affiliate link" (focus)="$any($event.target).select()" />
                <button type="button" class="btn-dark shrink-0" (click)="copy()">Copy</button>
              </div>
            </div>
            <dl class="grid grid-cols-3 gap-3 border-t border-line pt-4 text-center text-sm">
              <div class="flex flex-col-reverse justify-end"><dt class="text-muted">Delivered orders</dt><dd class="text-xl font-bold">{{ a.stats.delivered_orders }}</dd></div>
              <div class="flex flex-col-reverse justify-end"><dt class="text-muted">Sales</dt><dd class="text-xl font-bold">{{ a.stats.delivered_sales | taka }}</dd></div>
              <div class="flex flex-col-reverse justify-end"><dt class="text-muted">Commission</dt><dd class="text-xl font-bold text-green-700">{{ a.stats.commission | taka }}</dd></div>
            </dl>
          </div>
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
          this.service.apply({ full_address: this.address().trim(), channel_description: this.channel().trim() }),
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
