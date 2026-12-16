import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { NotificationsAdminApi } from '../../core/engagement.services';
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
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-1 text-xl font-bold">Send notification</h1>
    <p class="mb-4 text-sm text-muted">
      Broadcast an in-app message and/or push notification to a customer segment.
    </p>
    @if (sentTo() !== null) {
      <div class="card mb-4 border-green-200 bg-green-50 p-4 text-sm text-green-800" role="status">
        Sent to <b>{{ sentTo() }}</b> recipient{{ sentTo() === 1 ? '' : 's' }}.
        <button class="ml-2 underline" (click)="reset()">Compose another</button>
      </div>
    }
    <div class="grid gap-4 lg:grid-cols-[1fr_22rem]">
      <form class="card space-y-4 p-4" (submit)="$event.preventDefault(); review()">
        <label class="block">
          <span class="label">Title ({{ form().title.length }}/{{ titleMax }})</span>
          <input
            class="input"
            [attr.maxlength]="titleMax"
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
            class="input min-h-24"
            [attr.maxlength]="bodyMax"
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
        <fieldset>
          <legend class="label">Audience</legend>
          @for (a of audiences; track a.value) {
            <label class="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="audience"
                class="accent-brand-500"
                [checked]="form().audience === a.value"
                (change)="setAudience(a.value)"
              />
              {{ a.label }}
            </label>
          }
        </fieldset>
        @if (form().audience === 'user_ids') {
          <label class="block">
            <span class="label">User IDs ({{ userIdCount() }})</span>
            <textarea
              class="input min-h-20 font-mono text-sm"
              placeholder="12, 34, 56 — commas, spaces or new lines"
              [value]="form().user_ids_text"
              (input)="set('user_ids_text', $any($event.target).value)"
            ></textarea>
            @if (errors().user_ids_text) {
              <span class="field-error">{{ errors().user_ids_text }}</span>
            }
          </label>
        }
        <fieldset>
          <legend class="label">Channels</legend>
          @for (c of channels; track c.value) {
            <label class="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                class="accent-brand-500"
                [checked]="form().channels.includes(c.value)"
                (change)="setChannel(c.value, $any($event.target).checked)"
              />
              {{ c.label }}
            </label>
          }
          @if (errors().channels) {
            <span class="field-error">{{ errors().channels }}</span>
          }
        </fieldset>
        @if (confirming()) {
          <div class="rounded border border-amber-300 bg-amber-50 p-3 text-sm" role="alertdialog">
            <p class="mb-2">
              Send <b>“{{ form().title.trim() }}”</b> to <b>{{ audienceLabel() }}</b> via
              {{ channelLabel() }}? This cannot be undone.
            </p>
            <div class="flex gap-2">
              <button type="button" class="btn-primary py-1" [disabled]="busy()" (click)="send()">
                {{ busy() ? 'Sending…' : 'Yes, send now' }}
              </button>
              <button type="button" class="btn-outline py-1" (click)="confirming.set(false)">
                Cancel
              </button>
            </div>
          </div>
        } @else {
          <button type="submit" class="btn-primary">Review &amp; send</button>
        }
      </form>
      <aside>
        <p class="label">Preview</p>
        <div class="card flex gap-3 p-3 shadow-sm">
          <div class="h-10 w-10 shrink-0 rounded-lg bg-brand-500"></div>
          <div class="min-w-0">
            <p class="truncate text-sm font-semibold">{{ form().title || 'Notification title' }}</p>
            <p class="line-clamp-3 text-sm text-muted">
              {{ form().body || 'Your message appears here.' }}
            </p>
            @if (form().link_url.trim()) {
              <p class="mt-1 truncate text-xs text-brand-600">{{ form().link_url.trim() }}</p>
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
