import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  Brand,
  BrandColors,
  DEFAULT_BRAND,
  brandFromSettings,
  withStoreName,
} from '@shecozy/core/brand';
import { contrastProblems, themeTokens } from '@shecozy/core/theme';
import { SettingsApi } from '../../core/admin.services';
import { Setting } from '../../core/admin.types';
import { ColorInputComponent } from '../../shared/color-input';
import { ImageInputComponent } from '../../shared/image-input';
import { actionRunner } from '../../shared/ui';
import {
  StoreSetupForm,
  changedStoreSetupSettings,
  rawStoreSetup,
  storeSetupFromSettings,
  validateStore,
} from './store-setup.logic';
import { withEdits } from './unsaved-edits';

interface TextField {
  key: keyof Brand;
  label: string;
  type?: 'tel' | 'email';
  placeholder?: string;
}

const GROUPS: readonly { title: string; fields: readonly TextField[] }[] = [
  {
    title: 'Identity',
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
      {
        key: 'address',
        label: 'Store address (EN)',
        placeholder: 'House, Road, Dhaka, Bangladesh',
      },
      { key: 'address_bn', label: 'Store address (BN)', placeholder: 'বাসা, রোড, ঢাকা, বাংলাদেশ' },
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

const IMAGES: readonly {
  key: 'logo_url' | 'favicon_url' | 'share_image_url';
  label: string;
  hint: string;
}[] = [
  {
    key: 'logo_url',
    label: 'Logo',
    hint: 'Wide PNG with a transparent background, at least 80 px high.',
  },
  { key: 'favicon_url', label: 'Browser tab icon', hint: 'Square PNG, at least 96 × 96 px.' },
  {
    key: 'share_image_url',
    label: 'Link preview image',
    hint: '1200 × 630 px, shown when someone shares your site.',
  },
];

const COLORS: readonly { key: keyof BrandColors; label: string; hint: string }[] = [
  { key: 'color_page', label: 'Page background', hint: 'Very light' },
  { key: 'color_soft', label: 'Soft panels and strips', hint: 'Light, dark text goes on it' },
  { key: 'color_accent', label: 'Icons and accents', hint: 'Medium' },
  { key: 'color_button', label: 'Buttons and links', hint: 'Dark enough for white text' },
  { key: 'color_text', label: 'Text', hint: 'Very dark' },
  { key: 'color_dark', label: 'Headings and footer', hint: 'Dark enough for white text' },
];

/** Structured editor for the shop's identity and its return/packaging policies. */
@Component({
  selector: 'sca-store-setup-section',
  imports: [ColorInputComponent, ImageInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card mb-5 space-y-6 p-6">
      <div class="border-b border-line/60 pb-4">
        <h2 class="text-base font-bold text-ink">Store profile &amp; policies</h2>
        <p class="mt-0.5 text-sm text-muted">
          Bilingual identity, contact details, logo, website colours, and checkout/return rules.
          Leave any field blank to use the default.
        </p>
      </div>

      @for (group of groups; track group.title) {
        <fieldset class="space-y-3">
          <legend class="text-xs font-bold uppercase tracking-wider text-muted">
            {{ group.title }}
          </legend>
          <div class="grid gap-4 sm:grid-cols-2">
            @for (f of group.fields; track f.key) {
              <label class="block">
                <span class="label">{{ f.label }}</span>
                <input
                  class="input"
                  [type]="f.type ?? 'text'"
                  [placeholder]="f.placeholder ?? defaults()[f.key]"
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

      <fieldset class="space-y-3 border-t border-line/60 pt-5">
        <legend class="text-xs font-bold uppercase tracking-wider text-muted">
          Logo and images
        </legend>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          @for (f of images; track f.key) {
            <sca-image-input
              folder="brand"
              [label]="f.label"
              [hint]="f.hint"
              [readOnly]="!canWrite()"
              [value]="form().store[f.key]"
              (valueChange)="patchStore(f.key, $event)"
              (uploadingChange)="countUpload($event)"
            />
          }
        </div>
      </fieldset>

      <fieldset class="space-y-3 border-t border-line/60 pt-5">
        <legend class="text-xs font-bold uppercase tracking-wider text-muted">
          Website theme colours
        </legend>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          @for (f of colors; track f.key) {
            <sca-color-input
              [label]="f.label"
              [hint]="f.hint"
              [fallback]="defaults()[f.key]"
              [error]="errors()[f.key]"
              [readOnly]="!canWrite()"
              [value]="form().store[f.key]"
              (valueChange)="patchStore(f.key, $event)"
            />
          }
          <div
            class="overflow-hidden rounded-xl border border-line text-sm shadow-xs"
            role="img"
            aria-label="Preview of the colours"
            [style.background]="preview()['--color-cream']"
            [style.color]="preview()['--color-ink']"
          >
            <div
              class="flex items-center justify-between px-3.5 py-2 text-xs font-bold text-white"
              [style.background]="preview()['--color-plum']"
            >
              <span>{{ form().store.name_en || defaults().name_en }}</span>
              <span class="opacity-80">New Arrivals</span>
            </div>
            <div class="space-y-2 p-3.5">
              <p class="rounded-lg px-2.5 py-1.5 text-xs" [style.background]="preview()['--color-brand-100']">
                Soft panel with a
                <span class="font-semibold underline" [style.color]="preview()['--color-brand-600']">
                  link
                </span>
              </p>
              <span
                class="inline-block rounded-lg px-3 py-1 text-xs font-bold text-white"
                [style.background]="preview()['--color-brand-500']"
              >
                Shop now
              </span>
            </div>
          </div>
        </div>
        @if (colorProblems().length) {
          <div
            class="rounded-xl border border-amber-300 bg-warning-soft/75 p-3.5 text-sm text-[#92400e]"
            role="status"
          >
            <p class="font-bold">Hard to read for some customers:</p>
            <ul class="mt-1 ml-5 list-disc text-xs sm:text-sm">
              @for (problem of colorProblems(); track problem) {
                <li>{{ problem }}</li>
              }
            </ul>
          </div>
        }
      </fieldset>

      <div class="border-t border-line/60 pt-5">
        <fieldset class="space-y-3">
          <legend class="text-xs font-bold uppercase tracking-wider text-muted">
            Return &amp; packaging policy
          </legend>
          <div class="flex flex-wrap items-center gap-5">
            <label class="block w-40">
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
            <label class="mt-4 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-ink">
              <input
                type="checkbox"
                class="h-4 w-4 rounded border-line accent-brand-500"
                [disabled]="!canWrite()"
                [checked]="form().policies.discreet_packaging"
                (change)="patchPolicies('discreet_packaging', $any($event.target).checked)"
              />
              <span>Discreet packaging</span>
            </label>
            <label class="mt-4 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-ink">
              <input
                type="checkbox"
                class="h-4 w-4 rounded border-line accent-brand-500"
                [disabled]="!canWrite()"
                [checked]="form().policies.panties_non_returnable"
                (change)="patchPolicies('panties_non_returnable', $any($event.target).checked)"
              />
              <span>Panties non-returnable</span>
            </label>
          </div>
        </fieldset>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-line/60 pt-4">
        <p class="text-xs text-muted">
          Free-delivery thresholds are set per zone under Shipping zones; the COD OTP threshold is
          server configuration.
        </p>
        @if (canWrite()) {
          <button
            type="button"
            class="btn-primary py-2"
            [disabled]="busy() || uploads() > 0 || !dirty() || hasErrors()"
            (click)="save()"
          >
            {{ busy() ? 'Saving…' : 'Save store settings' }}
          </button>
        }
      </div>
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
  protected readonly form = linkedSignal<StoreSetupForm, StoreSetupForm>({
    source: this.original,
    computation: (now, previous) =>
      previous ? withEdits(now, previous.source, previous.value) : now,
  });
  protected readonly groups = GROUPS;
  protected readonly images = IMAGES;
  protected readonly colors = COLORS;
  protected readonly errors = computed(() => validateStore(this.form().store));
  protected readonly hasErrors = computed(() => Object.keys(this.errors()).length > 0);
  /** The colours as the website would use them: blank or mistyped ones fall back to the default. */
  private readonly brand = computed(() => brandFromSettings(this.form().store));
  protected readonly preview = computed(() => themeTokens(this.brand()));
  protected readonly colorProblems = computed(() => contrastProblems(this.brand()));
  /** What the website shows for a blank field. */
  protected readonly defaults = computed<Brand>(() => ({
    ...DEFAULT_BRAND,
    seo_title: withStoreName(DEFAULT_BRAND.seo_title, this.brand().name_en),
    seo_description: withStoreName(DEFAULT_BRAND.seo_description, this.brand().name_en),
  }));
  /** Images on their way. Saving waits for them, or they would be left out. */
  protected readonly uploads = signal(0);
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

  protected countUpload(isUploading: boolean): void {
    this.uploads.update((count) => count + (isUploading ? 1 : -1));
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
