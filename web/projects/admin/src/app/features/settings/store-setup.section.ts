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

import { Brand, DEFAULT_BRAND, withStoreName } from '@shecozy/core/brand';
import { SettingsApi } from '../../core/admin.services';
import { Setting } from '../../core/admin.types';
import { ImageInputComponent } from '../../shared/image-input';
import { actionRunner } from '../../shared/ui';
import {
  StoreSetupForm,
  changedStoreSetupSettings,
  rawStoreSetup,
  storeSetupFromSettings,
  validateStore,
} from './store-setup.logic';

interface TextField {
  key: keyof Brand;
  label: string;
  type?: 'tel' | 'email';
  placeholder?: string;
}

const GROUPS: readonly { title: string; fields: readonly TextField[] }[] = [
  {
    title: 'Name',
    fields: [
      { key: 'name_en', label: 'Store name (EN)' },
      { key: 'name_bn', label: 'Store name (BN)' },
      { key: 'tagline_en', label: 'Tagline (EN)' },
      { key: 'tagline_bn', label: 'Tagline (BN)' },
    ],
  },
  {
    title: 'Contacts customers see (hidden while blank)',
    fields: [
      { key: 'phone', label: 'Hotline phone', type: 'tel', placeholder: '+8801711000000' },
      { key: 'email', label: 'Support email', type: 'email', placeholder: 'care@your-shop.com' },
      { key: 'address', label: 'Store address', placeholder: 'House, Road, Dhaka, Bangladesh' },
    ],
  },
  {
    title: 'Google and link previews',
    fields: [
      { key: 'seo_title', label: 'Home page title (about 60 characters)' },
      { key: 'seo_description', label: 'Description (about 150 characters)' },
    ],
  },
];

const IMAGES: readonly { key: 'logo_url' | 'favicon_url' | 'share_image_url'; label: string; hint: string }[] = [
  { key: 'logo_url', label: 'Logo', hint: 'Wide PNG with a transparent background, at least 80 px high.' },
  { key: 'favicon_url', label: 'Browser tab icon', hint: 'Square PNG, at least 96 × 96 px.' },
  { key: 'share_image_url', label: 'Link preview image', hint: '1200 × 630 px, shown when someone shares your site.' },
];

/** Structured editor for the shop's identity and its return/packaging policies. */
@Component({
  selector: 'sca-store-setup-section',
  imports: [ImageInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card mb-6 space-y-5 p-4">
      <div>
        <h2 class="font-bold">Store profile &amp; policies</h2>
        <p class="text-sm text-muted">
          The name, contacts, logo and search texts used across the website, text messages and packing slips.
          Leave a field blank to use the grey default.
        </p>
      </div>

      @for (group of groups; track group.title) {
        <fieldset class="space-y-3">
          <legend class="text-sm font-semibold">{{ group.title }}</legend>
          <div class="grid gap-3 sm:grid-cols-2">
            @for (f of group.fields; track f.key) {
              <label class="block">
                <span class="label">{{ f.label }}</span>
                <input
                  class="input"
                  [type]="f.type ?? 'text'"
                  [placeholder]="f.placeholder ?? defaults[f.key]"
                  [readOnly]="!canWrite()"
                  [value]="form().store[f.key]"
                  [attr.aria-invalid]="!!errors()[f.key]"
                  (input)="patchStore(f.key, $any($event.target).value)"
                />
                @if (errors()[f.key]; as error) {
                  <span class="field-error">{{ error }}</span>
                }
              </label>
            }
          </div>
        </fieldset>
      }
      <fieldset class="space-y-3">
        <legend class="text-sm font-semibold">Logo and images</legend>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          @for (f of images; track f.key) {
            <sca-image-input
              folder="brand"
              [label]="f.label"
              [hint]="f.hint"
              [readOnly]="!canWrite()"
              [value]="form().store[f.key]"
              (valueChange)="patchStore(f.key, $event)"
            />
          }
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
        <button class="btn-primary py-1.5" [disabled]="busy() || !dirty() || hasErrors()" (click)="save()">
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
  protected readonly groups = GROUPS;
  protected readonly images = IMAGES;
  protected readonly errors = computed(() => validateStore(this.form().store));
  protected readonly hasErrors = computed(() => Object.keys(this.errors()).length > 0);
  /** What the website shows for a blank field. */
  protected readonly defaults: Brand = {
    ...DEFAULT_BRAND,
    seo_title: withStoreName(DEFAULT_BRAND.seo_title, DEFAULT_BRAND.name_en),
    seo_description: withStoreName(DEFAULT_BRAND.seo_description, DEFAULT_BRAND.name_en),
  };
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
