import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from '../../core/admin-auth';
import { SettingsApi } from '../../core/admin.services';
import { actionRunner } from '../../shared/ui';
import { IntegrationsSection } from './integrations.section';
import { StoreSetupSection } from './store-setup.section';

interface SettingDraft {
  key: string;
  text: string;
  is_public: boolean;
  isNew: boolean;
}

export const SETTING_KEY_PATTERN = /^[a-z][a-z0-9_.]{1,63}$/;

/** Parses the editor text as JSON. */
export function parseSettingValue(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

@Component({
  selector: 'sca-settings-page',
  imports: [StoreSetupSection, IntegrationsSection],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex items-center justify-between">
      <div>
        <h1 class="text-xl font-bold">Store settings</h1>
        <p class="text-sm text-muted">
          Values are JSON. Public settings are readable by the storefront — never put secrets here.
        </p>
      </div>
      @if (canWrite()) {
        <button class="btn-outline" (click)="add()">+ Add setting</button>
      }
    </div>
    @if (settings.error()) {
      <div class="card p-6 text-sm text-red-600">
        Could not load settings.
        <button class="underline" (click)="settings.reload()">Retry</button>
      </div>
    }
    @if (settings.hasValue()) {
      <sca-store-setup-section
        [settings]="settings.value()"
        [canWrite]="canWrite()"
        (saved)="settings.reload()"
      />
      <sca-integrations-section
        [settings]="settings.value()"
        [canWrite]="canWrite()"
        (saved)="settings.reload()"
      />
    }
    <h2 class="mb-2 font-bold">All settings (JSON)</h2>
    <div class="space-y-3">
      @for (d of drafts(); track $index; let i = $index) {
        <section class="card space-y-2 p-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            @if (d.isNew) {
              <input
                class="input w-64 font-mono text-sm"
                placeholder="key.name"
                [value]="d.key"
                (input)="patch(i, { key: $any($event.target).value })"
              />
            } @else {
              <h2 class="font-mono text-sm font-bold">{{ d.key }}</h2>
            }
            <label class="flex items-center gap-2 text-sm"
              ><input
                type="checkbox"
                class="accent-brand-500"
                [checked]="d.is_public"
                [disabled]="!canWrite()"
                (change)="patch(i, { is_public: $any($event.target).checked })"
              />
              Public</label
            >
          </div>
          <textarea
            class="input min-h-24 font-mono text-xs"
            [readOnly]="!canWrite()"
            [value]="d.text"
            (input)="patch(i, { text: $any($event.target).value })"
          ></textarea>
          @if (canWrite()) {
            <button class="btn-primary py-1.5" [disabled]="busy()" (click)="save(i)">Save</button>
          }
        </section>
      } @empty {
        @if (settings.isLoading()) {
          <div class="skeleton h-40"></div>
        } @else {
          <p class="text-sm text-muted">No settings yet.</p>
        }
      }
    </div>
  `,
})
export class SettingsPage {
  private readonly api = inject(SettingsApi);
  private readonly auth = inject(AdminAuth);
  private readonly toasts = inject(Toasts);
  private readonly runner = actionRunner();

  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('settings.write'));
  protected readonly settings = rxResource({ stream: () => this.api.list() });
  protected readonly drafts = signal<readonly SettingDraft[]>([]);

  constructor() {
    effect(() => {
      const list = this.settings.value();
      if (list)
        this.drafts.set(
          list.map((s) => ({
            key: s.key,
            text: JSON.stringify(s.value, null, 2),
            is_public: s.is_public,
            isNew: false,
          })),
        );
    });
  }

  protected add(): void {
    this.drafts.update((d) => [{ key: '', text: '""', is_public: false, isNew: true }, ...d]);
  }

  protected patch(index: number, change: Partial<SettingDraft>): void {
    this.drafts.update((list) => list.map((d, i) => (i === index ? { ...d, ...change } : d)));
  }

  protected async save(index: number): Promise<void> {
    const d = this.drafts()[index];
    const key = d.key.trim();
    if (!SETTING_KEY_PATTERN.test(key)) {
      this.toasts.error('Key must be lowercase letters, digits, dots or underscores.');
      return;
    }
    const parsed = parseSettingValue(d.text);
    if (!parsed.ok) {
      this.toasts.error(`"${key}" is not valid JSON.`);
      return;
    }
    const ok = await this.runner.run(
      () => firstValueFrom(this.api.save(key, parsed.value, d.is_public)),
      `Saved ${key}`,
    );
    if (ok) this.patch(index, { key, isNew: false });
  }
}
