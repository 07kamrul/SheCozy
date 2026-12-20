import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { SettingsApi } from '../../core/admin.services';
import { Setting } from '../../core/admin.types';
import { actionRunner } from '../../shared/ui';
import {
  StoreSetupForm,
  changedStoreSetupSettings,
  rawStoreSetup,
  storeSetupFromSettings,
} from './store-setup.logic';

/** Structured editor for store identity and return/packaging policies. */
@Component({
  selector: 'sca-store-setup-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card mb-6 space-y-5 p-4">
      <div>
        <h2 class="font-bold">Store profile &amp; policies</h2>
        <p class="text-sm text-muted">
          Core business details and return/packaging policies.
        </p>
      </div>

      <fieldset class="space-y-3">
        <legend class="text-sm font-semibold">Store identity</legend>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label class="block">
            <span class="label">Store name (EN)</span>
            <input
              class="input"
              [readOnly]="!canWrite()"
              [value]="form().store.name_en"
              (input)="patchStore('name_en', $any($event.target).value)"
            />
          </label>
          <label class="block">
            <span class="label">Store name (BN)</span>
            <input
              class="input"
              [readOnly]="!canWrite()"
              [value]="form().store.name_bn"
              (input)="patchStore('name_bn', $any($event.target).value)"
            />
          </label>
          <label class="block">
            <span class="label">Hotline phone</span>
            <input
              class="input"
              [readOnly]="!canWrite()"
              [value]="form().store.phone"
              (input)="patchStore('phone', $any($event.target).value)"
            />
          </label>
          <label class="block">
            <span class="label">Support email</span>
            <input
              class="input"
              type="email"
              [readOnly]="!canWrite()"
              [value]="form().store.email"
              (input)="patchStore('email', $any($event.target).value)"
            />
          </label>
          <label class="block sm:col-span-2">
            <span class="label">Store address</span>
            <input
              class="input"
              placeholder="House, Road, Dhaka, Bangladesh"
              [readOnly]="!canWrite()"
              [value]="form().store.address"
              (input)="patchStore('address', $any($event.target).value)"
            />
          </label>
        </div>
      </fieldset>

      <div class="border-t border-line pt-4">
        <fieldset class="space-y-3">
          <legend class="text-sm font-semibold">Return &amp; packaging policy</legend>
          <div class="flex flex-wrap items-center gap-4">
            <label class="block w-36">
              <span class="label">Return window (days)</span>
              <input
                class="input"
                type="number"
                min="0"
                max="30"
                [readOnly]="!canWrite()"
                [value]="form().policies.return_days"
                (input)="patchPolicies('return_days', +$any($event.target).value)"
              />
            </label>
            <label class="mt-4 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                class="accent-brand-500"
                [disabled]="!canWrite()"
                [checked]="form().policies.discreet_packaging"
                (change)="patchPolicies('discreet_packaging', $any($event.target).checked)"
              />
              Discreet packaging
            </label>
            <label class="mt-4 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                class="accent-brand-500"
                [disabled]="!canWrite()"
                [checked]="form().policies.panties_non_returnable"
                (change)="patchPolicies('panties_non_returnable', $any($event.target).checked)"
              />
              Panties non-returnable
            </label>
          </div>
        </fieldset>
      </div>

      <p class="text-xs text-muted">
        Free-delivery thresholds are set per zone under Shipping zones; the COD OTP threshold is
        server configuration.
      </p>

      @if (canWrite()) {
        <button class="btn-primary py-1.5" [disabled]="busy() || !dirty()" (click)="save()">
          {{ busy() ? 'Saving…' : 'Save store settings' }}
        </button>
      }
    </section>
  `,
})
export class StoreSetupSection {
  private readonly api = inject(SettingsApi);
  private readonly runner = actionRunner();

  readonly settings = input.required<readonly Setting[]>();
  readonly canWrite = input(false);
  readonly saved = output<void>();

  protected readonly busy = this.runner.busy;
  private readonly raw = computed(() => rawStoreSetup(this.settings()));
  private readonly original = computed(() => storeSetupFromSettings(this.settings()));
  protected readonly form = linkedSignal<StoreSetupForm>(() => this.original());
  protected readonly dirty = computed(
    () => changedStoreSetupSettings(this.original(), this.form()).length > 0,
  );

  protected patchStore<K extends keyof StoreSetupForm['store']>(
    key: K,
    val: StoreSetupForm['store'][K],
  ): void {
    this.form.update((f) => ({ ...f, store: { ...f.store, [key]: val } }));
  }

  protected patchPolicies<K extends keyof StoreSetupForm['policies']>(
    key: K,
    val: StoreSetupForm['policies'][K],
  ): void {
    this.form.update((f) => ({ ...f, policies: { ...f.policies, [key]: val } }));
  }

  protected async save(): Promise<void> {
    const changes = changedStoreSetupSettings(this.original(), this.form(), this.raw());
    let savedCount = 0;
    const ok = await this.runner.run(async () => {
      for (const c of changes) {
        await firstValueFrom(this.api.save(c.key, c.value, c.isPublic));
        savedCount += 1;
      }
    }, 'Store settings saved');
    // Reload after a partial failure too, so already-saved groups stop showing as dirty.
    if (ok || savedCount > 0) this.saved.emit();
  }
}
