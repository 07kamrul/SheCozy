import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from '../../core/admin-auth';
import { SettingsApi } from '../../core/admin.services';
import { Setting } from '../../core/admin.types';
import { IconComponent } from '../../shared/icon';
import { actionRunner } from '../../shared/ui';
import { IntegrationsSection } from './integrations.section';
import { StoreSetupSection } from './store-setup.section';
import { SettingDraft, draftsAfterReload, parseSettingValue } from './unsaved-edits';

const SETTING_KEY_PATTERN = /^[a-z][a-z0-9_.]{1,63}$/;

@Component({
  selector: 'sca-settings-page',
  imports: [StoreSetupSection, IntegrationsSection, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-ink">Store settings</h1>
        <p class="mt-0.5 text-sm text-muted">
          Manage storefront profile, brand theme, return policies, and tracking integrations.
        </p>
      </div>
      @if (canWrite()) {
        <button type="button" class="btn-primary py-2 text-xs sm:text-sm" (click)="add()">
          <sca-icon name="plus" [size]="15" />
          <span>Add setting</span>
        </button>
      }
    </div>

    @if (settings.error()) {
      <div class="card mb-5 flex items-center justify-between border-error/30 bg-error-soft/40 p-5 text-sm text-[#93000a]">
        <span>Could not load settings.</span>
        <button type="button" class="btn-outline py-1 text-xs" (click)="settings.reload()">
          Retry
        </button>
      </div>
    }

    @if (known(); as list) {
      <sca-store-setup-section
        [settings]="list"
        [canWrite]="canWrite()"
        (saved)="settings.reload()"
      />
      <sca-integrations-section
        [settings]="list"
        [canWrite]="canWrite()"
        (saved)="settings.reload()"
      />
    }

    <details class="card overflow-hidden" [open]="rawOpen()">
      <summary
        class="flex cursor-pointer items-center justify-between px-5 py-4 text-sm font-bold text-ink transition hover:bg-surface-low/60"
        (click)="$event.preventDefault(); rawOpen.set(!rawOpen())"
      >
        <span>All settings (JSON)</span>
        <span class="text-xs font-semibold text-brand-500">
          {{ rawOpen() ? 'Hide raw config' : 'Inspect raw config' }}
        </span>
      </summary>

      <div class="space-y-3.5 border-t border-line/60 bg-surface-low/30 p-5">
        <p class="text-xs text-muted">
          Public settings are readable by the storefront — never store private API keys or secrets here.
        </p>
        @for (d of drafts(); track $index; let i = $index) {
          <section class="card space-y-2.5 p-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              @if (d.isNew) {
                <input
                  class="input w-64 font-mono text-sm"
                  placeholder="key.name"
                  [value]="d.key"
                  (input)="patch(i, { key: $any($event.target).value })"
                />
              } @else {
                <h3 class="font-mono text-sm font-bold text-ink">{{ d.key }}</h3>
              }
              <label class="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  class="h-4 w-4 rounded border-line accent-brand-500"
                  [checked]="d.is_public"
                  [disabled]="!canWrite()"
                  (change)="patch(i, { is_public: $any($event.target).checked })"
                />
                <span>Public</span>
              </label>
            </div>
            <textarea
              class="input min-h-24 font-mono text-xs"
              [readOnly]="!canWrite()"
              [value]="d.text"
              (input)="patch(i, { text: $any($event.target).value })"
            ></textarea>
            @if (canWrite()) {
              <button type="button" class="btn-primary py-1.5 text-xs" [disabled]="busy()" (click)="save(i)">
                Save
              </button>
            }
          </section>
        } @empty {
          @if (settings.isLoading()) {
            <div class="skeleton h-32 rounded-card"></div>
          } @else {
            <p class="text-sm text-muted">No settings yet.</p>
          }
        }
      </div>
    </details>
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
  /** The settings as last read. When reading them again fails, these and all unsaved edits stay. */
  protected readonly known = linkedSignal<
    readonly Setting[] | undefined,
    readonly Setting[] | undefined
  >({
    source: () => (this.settings.hasValue() ? this.settings.value() : undefined),
    computation: (list, previous) => list ?? previous?.value,
  });
  protected readonly drafts = linkedSignal<readonly Setting[], readonly SettingDraft[]>({
    source: () => this.known() ?? [],
    computation: (now, previous) =>
      draftsAfterReload(now, previous?.source ?? [], previous?.value ?? []),
  });
  protected readonly rawOpen = signal(false);

  protected add(): void {
    this.rawOpen.set(true);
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
    if (!ok) return;
    this.patch(index, { key });
    this.settings.reload(); // the cards above edit the same settings
  }
}
