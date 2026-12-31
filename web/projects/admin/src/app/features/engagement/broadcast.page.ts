import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { NotificationsAdminApi } from '../../core/engagement.services';
import { IconComponent } from '../../shared/icon';
import { actionRunner } from '../../shared/ui';
import {
  AUDIENCES,
  BODY_MAX,
  BroadcastAudience,
  BroadcastChannel,
  BroadcastForm,
  CHANNELS,
  EMPTY_BROADCAST,
  TITLE_MAX,
  parseUserIds,
  toBroadcastPayload,
  toggleChannel,
  validateBroadcast,
} from './broadcast.logic';

@Component({
  selector: 'sca-broadcast-page',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5">
      <h1 class="text-2xl font-bold tracking-tight text-ink">Send notification</h1>
      <p class="mt-0.5 text-sm text-muted">
        Broadcast a discreet in-app message and/or push notification to a customer segment.
      </p>
    </div>

    @if (sentTo() !== null) {
      <div
        class="card mb-5 flex items-center justify-between gap-3 border-success/30 bg-success-soft/60 px-5 py-3.5 text-sm text-[#166534]"
        role="status"
      >
        <div class="flex items-center gap-2">
          <sca-icon name="check" [size]="17" />
          <span>
            Sent to <b>{{ sentTo() }}</b> recipient{{ sentTo() === 1 ? '' : 's' }}.
          </span>
        </div>
        <button type="button" class="btn-outline py-1 text-xs" (click)="reset()">
          Compose another
        </button>
      </div>
    }

    <div class="grid gap-5 lg:grid-cols-[1fr_24rem]">
      <form class="card space-y-4 p-5" (submit)="$event.preventDefault(); review()">
        <label class="block">
          <span class="label">Title ({{ form().title.length }}/{{ titleMax }})</span>
          <input
            class="input"
            [attr.maxlength]="titleMax"
            placeholder="e.g. New comfort arrivals are here"
            [value]="form().title"
            (input)="set('title', $any($event.target).value)"
          />
          @if (errors().title) {
            <span class="field-error">{{ errors().title }}</span>
          }
        </label>

        <label class="block">
          <span class="label">Message ({{ form().body.length }}/{{ bodyMax }})</span>
          <textarea
            class="input min-h-28"
            [attr.maxlength]="bodyMax"
            placeholder="Keep messages helpful and discreet…"
            [value]="form().body"
            (input)="set('body', $any($event.target).value)"
          ></textarea>
          @if (errors().body) {
            <span class="field-error">{{ errors().body }}</span>
          }
        </label>

        <label class="block">
          <span class="label">Link (optional)</span>
          <input
            class="input"
            placeholder="/collections/eid-sale or https://…"
            [value]="form().link_url"
            (input)="set('link_url', $any($event.target).value)"
          />
          @if (errors().link_url) {
            <span class="field-error">{{ errors().link_url }}</span>
          }
        </label>

        <fieldset class="space-y-2">
          <legend class="label">Audience</legend>
          <div class="space-y-1.5">
            @for (a of audiences; track a.value) {
              <label class="flex cursor-pointer items-center gap-2 text-sm text-ink">
                <input
                  type="radio"
                  name="audience"
                  class="accent-brand-500"
                  [checked]="form().audience === a.value"
                  (change)="setAudience(a.value)"
                />
                <span>{{ a.label }}</span>
              </label>
            }
          </div>
        </fieldset>

        @if (form().audience === 'user_ids') {
          <label class="block">
            <span class="label">User IDs ({{ userIdCount() }})</span>
            <textarea
              class="input min-h-20 font-mono text-xs"
              placeholder="12, 34, 56 — commas, spaces or new lines"
              [value]="form().user_ids_text"
              (input)="set('user_ids_text', $any($event.target).value)"
            ></textarea>
            @if (errors().user_ids_text) {
              <span class="field-error">{{ errors().user_ids_text }}</span>
            }
          </label>
        }

        <fieldset class="space-y-2">
          <legend class="label">Channels</legend>
          <div class="flex flex-wrap gap-4">
            @for (c of channels; track c.value) {
              <label class="inline-flex cursor-pointer items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  class="h-4 w-4 rounded border-line accent-brand-500"
                  [checked]="form().channels.includes(c.value)"
                  (change)="setChannel(c.value, $any($event.target).checked)"
                />
                <span>{{ c.label }}</span>
              </label>
            }
          </div>
          @if (errors().channels) {
            <span class="field-error">{{ errors().channels }}</span>
          }
        </fieldset>

        @if (confirming()) {
          <div
            class="rounded-xl border border-amber-300 bg-warning-soft/75 p-4 text-sm text-[#92400e]"
            role="alertdialog"
          >
            <p class="mb-3">
              Send <b>“{{ form().title.trim() }}”</b> to <b>{{ audienceLabel() }}</b> via
              {{ channelLabel() }}? This cannot be undone.
            </p>
            <div class="flex gap-2">
              <button type="button" class="btn-primary py-1.5 text-xs" [disabled]="busy()" (click)="send()">
                {{ busy() ? 'Sending…' : 'Yes, send now' }}
              </button>
              <button type="button" class="btn-outline py-1.5 text-xs" (click)="confirming.set(false)">
                Cancel
              </button>
            </div>
          </div>
        } @else {
          <div class="pt-1">
            <button type="submit" class="btn-primary">Review &amp; send</button>
          </div>
        }
      </form>

      <aside class="space-y-2.5 lg:sticky lg:top-20 lg:h-fit">
        <p class="label">Live notification preview</p>
        <div class="card flex gap-3.5 p-4 shadow-sm">
          <div
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-500 text-white"
          >
            <sca-icon name="notifications" [size]="18" />
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-2">
              <p class="truncate text-sm font-bold text-ink">
                {{ form().title || 'Notification title' }}
              </p>
              <span class="text-[11px] text-muted">now</span>
            </div>
            <p class="mt-0.5 line-clamp-3 text-xs leading-relaxed text-muted sm:text-sm">
              {{ form().body || 'Your message appears here.' }}
            </p>
            @if (form().link_url.trim()) {
              <p class="mt-1.5 truncate font-mono text-xs text-brand-500">
                {{ form().link_url.trim() }}
              </p>
            }
          </div>
        </div>
      </aside>
    </div>
  `,
})
export class BroadcastPage {
  private readonly api = inject(NotificationsAdminApi);
  private readonly runner = actionRunner();

  protected readonly audiences = AUDIENCES;
  protected readonly channels = CHANNELS;
  protected readonly titleMax = TITLE_MAX;
  protected readonly bodyMax = BODY_MAX;
  protected readonly busy = this.runner.busy;
  protected readonly form = signal<BroadcastForm>(EMPTY_BROADCAST);
  protected readonly errors = signal<ReturnType<typeof validateBroadcast>>({});
  protected readonly confirming = signal(false);
  protected readonly sentTo = signal<number | null>(null);
  protected readonly userIdCount = computed(() => parseUserIds(this.form().user_ids_text).ids.length);
  protected readonly audienceLabel = computed(() => {
    const f = this.form();
    if (f.audience === 'user_ids') return `${this.userIdCount()} selected user(s)`;
    return AUDIENCES.find((a) => a.value === f.audience)?.label.toLowerCase() ?? f.audience;
  });
  protected readonly channelLabel = computed(() =>
    CHANNELS.filter((c) => this.form().channels.includes(c.value))
      .map((c) => c.label.toLowerCase())
      .join(' and '),
  );

  protected set<K extends keyof BroadcastForm>(key: K, value: BroadcastForm[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
    this.confirming.set(false);
  }

  protected setAudience(audience: BroadcastAudience): void {
    this.set('audience', audience);
  }

  protected setChannel(channel: BroadcastChannel, on: boolean): void {
    this.set('channels', toggleChannel(this.form().channels, channel, on));
  }

  protected review(): void {
    const errors = validateBroadcast(this.form());
    this.errors.set(errors);
    this.confirming.set(Object.keys(errors).length === 0);
  }

  protected async send(): Promise<void> {
    const payload = toBroadcastPayload(this.form());
    let recipients = 0;
    const ok = await this.runner.run(async () => {
      recipients = (await firstValueFrom(this.api.broadcast(payload))).recipients;
    }, 'Notification sent');
    this.confirming.set(false);
    if (ok) this.sentTo.set(recipients);
  }

  protected reset(): void {
    this.form.set(EMPTY_BROADCAST);
    this.errors.set({});
    this.sentTo.set(null);
  }
}
