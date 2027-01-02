import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { AffiliateInfo } from '../../core/api.types';
import { NumPipe, TakaPipe } from '../../core/format';
import { messageOf } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { AffiliateService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { ErrorStateComponent } from '../../shared/state-views';
import { affiliateShareLink, validateApplication } from './affiliate-rules';
import { AFFILIATE_TEXT } from './affiliate.text';

@Component({
  selector: 'sc-affiliate-page',
  imports: [ErrorStateComponent, NumPipe, TakaPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="page-title">{{ text.title | t }}</h1>
    <p class="mt-1 mb-6 text-muted">
      @if (info()?.status === 'approved' && info()?.commission_percent !== null) {
        {{ text.earnPercent | t: { percent: +info()!.commission_percent! } }}
      } @else {
        {{ text.earn | t }}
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
            <h2 class="card-title">{{ text.about | t }}</h2>
            <label class="block">
              <span class="label">{{ text.address | t }}</span>
              <input
                class="input"
                autocomplete="street-address"
                maxlength="255"
                [value]="address()"
                (input)="address.set($any($event.target).value)"
              />
              @if (submitted() && errors().full_address; as e) {
                <span class="field-error">{{ e | t }}</span>
              }
            </label>
            <label class="block">
              <span class="label">{{ text.channel | t }}</span>
              <textarea
                class="input min-h-28"
                maxlength="1000"
                [placeholder]="text.channelExample | t"
                [value]="channel()"
                (input)="channel.set($any($event.target).value)"
              ></textarea>
              @if (submitted() && errors().channel_description; as e) {
                <span class="field-error">{{ e | t }}</span>
              }
            </label>
            <button class="btn-primary" [disabled]="busy()">
              {{ (busy() ? text.sending : text.apply) | t }}
            </button>
          </form>
        }
        @case ('pending') {
          <p class="rounded-card bg-warning-soft p-5 text-sm text-warning">
            {{ text.pending | t }}
          </p>
        }
        @case ('rejected') {
          <p class="rounded-card bg-gray-100 p-5 text-sm">
            {{ text.rejected | t }}
          </p>
        }
        @case ('approved') {
          @let a = info()!;
          <dl class="grid gap-4 sm:grid-cols-3">
            <div class="card-soft flex flex-col p-5">
              <dt class="text-xs font-bold text-muted">{{ text.commission | t }}</dt>
              <dd class="font-serif text-3xl font-semibold text-brand-500 lining-nums">
                {{ a.stats.commission | taka }}
              </dd>
            </div>
            <div class="card flex flex-col bg-brand-50 p-5">
              <dt class="text-xs font-bold text-muted">{{ text.deliveredOrders | t }}</dt>
              <dd class="font-serif text-3xl font-semibold text-plum lining-nums">
                {{ a.stats.delivered_orders | num }}
              </dd>
            </div>
            <div class="card flex flex-col bg-brand-50 p-5">
              <dt class="text-xs font-bold text-muted">{{ text.sales | t }}</dt>
              <dd class="font-serif text-3xl font-semibold text-plum lining-nums">
                {{ a.stats.delivered_sales | taka }}
              </dd>
            </div>
          </dl>
          <section class="card mt-6 p-5 sm:p-6">
            <h2 class="card-title">{{ text.link | t }}</h2>
            <div class="mt-4 flex flex-col gap-3 sm:flex-row">
              <input
                class="input flex-1 bg-brand-100"
                readonly
                [value]="shareLink()"
                [attr.aria-label]="text.linkLabel | t"
                (focus)="$any($event.target).select()"
              />
              <button type="button" class="btn-primary shrink-0" (click)="copy()">
                {{ 'share.copy' | t }}
              </button>
            </div>
            <p class="mt-3 text-sm text-muted">
              {{ text.code | t }} <b class="tracking-wider text-ink">{{ a.affiliate_code }}</b>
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
  protected readonly text = AFFILIATE_TEXT;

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
    inject(Seo).set(AFFILIATE_TEXT.title);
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
      this.toasts.success(AFFILIATE_TEXT.sent);
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.shareLink());
      this.toasts.success(messageOf('share.copied'));
    } catch {
      this.toasts.error(AFFILIATE_TEXT.copyFailed);
    }
  }
}
