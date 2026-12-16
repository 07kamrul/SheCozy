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

import { Toasts } from '@shecozy/core/toasts';
import { SettingsApi } from '../../core/admin.services';
import { Setting } from '../../core/admin.types';
import { actionRunner } from '../../shared/ui';
import {
  FeatureToggles,
  IntegrationsForm,
  changedIntegrationSettings,
  integrationsFromSettings,
  validateIntegrations,
} from './integrations.logic';

type Group = 'app_links' | 'social_links' | 'social_login';
type Scalar = 'whatsapp_number' | 'messenger_page_id' | 'ga4_measurement_id' | 'meta_pixel_id';

interface TextField {
  path: string;
  label: string;
  placeholder: string;
}

const SCALARS: readonly (TextField & { key: Scalar })[] = [
  { key: 'whatsapp_number', path: 'whatsapp_number', label: 'WhatsApp number', placeholder: '+8801711000000' },
  { key: 'messenger_page_id', path: 'messenger_page_id', label: 'Messenger page ID', placeholder: '1234567890' },
  { key: 'ga4_measurement_id', path: 'ga4_measurement_id', label: 'GA4 measurement ID', placeholder: 'G-XXXXXXXXXX' },
  { key: 'meta_pixel_id', path: 'meta_pixel_id', label: 'Meta Pixel ID', placeholder: '1234567890' },
];

const GROUPS: readonly { group: Group; title: string; fields: readonly (TextField & { key: string })[] }[] = [
  {
    group: 'app_links',
    title: 'App store links',
    fields: [
      { key: 'android', path: 'app_links.android', label: 'Google Play', placeholder: 'https://play.google.com/store/apps/details?id=…' },
      { key: 'ios', path: 'app_links.ios', label: 'App Store', placeholder: 'https://apps.apple.com/app/…' },
    ],
  },
  {
    group: 'social_links',
    title: 'Social profiles',
    fields: [
      { key: 'facebook', path: 'social_links.facebook', label: 'Facebook', placeholder: 'https://facebook.com/…' },
      { key: 'instagram', path: 'social_links.instagram', label: 'Instagram', placeholder: 'https://instagram.com/…' },
      { key: 'youtube', path: 'social_links.youtube', label: 'YouTube', placeholder: 'https://youtube.com/@…' },
      { key: 'tiktok', path: 'social_links.tiktok', label: 'TikTok', placeholder: 'https://tiktok.com/@…' },
    ],
  },
  {
    group: 'social_login',
    title: 'Social login (public client IDs only — never secrets)',
    fields: [
      { key: 'google_client_id', path: 'social_login.google_client_id', label: 'Google client ID', placeholder: '….apps.googleusercontent.com' },
      { key: 'facebook_app_id', path: 'social_login.facebook_app_id', label: 'Facebook app ID', placeholder: '1234567890' },
    ],
  },
];

const FEATURES: readonly { key: keyof FeatureToggles; label: string }[] = [
  { key: 'image_search', label: 'Search by photo' },
  { key: 'compare', label: 'Product compare' },
  { key: 'messenger_chat', label: 'Messenger chat bubble' },
];

/** Typed editor for the public storefront integration settings (saved with is_public=true). */
@Component({
  selector: 'sca-integrations-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card mb-6 space-y-4 p-4">
      <div>
        <h2 class="font-bold">Storefront integrations</h2>
        <p class="text-sm text-muted">Public values the storefront and app read. Leave blank to disable.</p>
      </div>
      <div class="grid gap-3 sm:grid-cols-2">
        @for (f of scalars; track f.key) {
          <label class="block">
            <span class="label">{{ f.label }}</span>
            <input
              class="input"
              [placeholder]="f.placeholder"
              [readOnly]="!canWrite()"
              [value]="form()[f.key]"
              (input)="setScalar(f.key, $any($event.target).value)"
            />
            @if (errors()[f.path]) {
              <span class="field-error">{{ errors()[f.path] }}</span>
            }
          </label>
        }
      </div>
      @for (g of groups; track g.group) {
        <fieldset class="space-y-2">
          <legend class="text-sm font-semibold">{{ g.title }}</legend>
          <div class="grid gap-3 sm:grid-cols-2">
            @for (f of g.fields; track f.key) {
              <label class="block">
                <span class="label">{{ f.label }}</span>
                <input
                  class="input"
                  [placeholder]="f.placeholder"
                  [readOnly]="!canWrite()"
                  [value]="groupValue(g.group, f.key)"
                  (input)="setGroup(g.group, f.key, $any($event.target).value)"
                />
                @if (errors()[f.path]) {
                  <span class="field-error">{{ errors()[f.path] }}</span>
                }
              </label>
            }
          </div>
        </fieldset>
      }
      <fieldset>
        <legend class="text-sm font-semibold">Features</legend>
        <div class="flex flex-wrap gap-4">
          @for (t of features; track t.key) {
            <label class="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                class="accent-brand-500"
                [disabled]="!canWrite()"
                [checked]="form().features[t.key]"
                (change)="setFeature(t.key, $any($event.target).checked)"
              />
              {{ t.label }}
            </label>
          }
        </div>
      </fieldset>
      @if (canWrite()) {
        <button class="btn-primary py-1.5" [disabled]="busy() || !dirty()" (click)="save()">
          {{ busy() ? 'Saving…' : 'Save integrations' }}
        </button>
      }
    </section>
  `,
})
export class IntegrationsSection {
  private readonly api = inject(SettingsApi);
  private readonly toasts = inject(Toasts);
  private readonly runner = actionRunner();

  readonly settings = input.required<readonly Setting[]>();
  readonly canWrite = input(false);
  readonly saved = output<void>();

  protected readonly scalars = SCALARS;
  protected readonly groups = GROUPS;
  protected readonly features = FEATURES;
  protected readonly busy = this.runner.busy;
  private readonly original = computed(() => integrationsFromSettings(this.settings()));
  protected readonly form = linkedSignal<IntegrationsForm>(() => this.original());
  protected readonly errors = computed(() => validateIntegrations(this.form()));
  protected readonly dirty = computed(
    () => changedIntegrationSettings(this.original(), this.form()).length > 0,
  );

  protected groupValue(group: Group, key: string): string {
    return (this.form()[group] as unknown as Record<string, string>)[key] ?? '';
  }

  protected setScalar(key: Scalar, value: string): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  protected setGroup(group: Group, key: string, value: string): void {
    this.form.update((f) => ({ ...f, [group]: { ...f[group], [key]: value } }));
  }

  protected setFeature(key: keyof FeatureToggles, on: boolean): void {
    this.form.update((f) => ({ ...f, features: { ...f.features, [key]: on } }));
  }

  protected async save(): Promise<void> {
    if (Object.keys(this.errors()).length) {
      this.toasts.error('Fix the highlighted fields before saving.');
      return;
    }
    const changes = changedIntegrationSettings(this.original(), this.form());
    const ok = await this.runner.run(async () => {
      for (const s of changes) await firstValueFrom(this.api.save(s.key, s.value, true));
    }, 'Integrations saved');
    if (ok) this.saved.emit();
  }
}
