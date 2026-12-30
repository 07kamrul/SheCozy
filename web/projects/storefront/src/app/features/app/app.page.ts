import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { PwaInstallStore } from '../../core/pwa-install.store';
import { Seo } from '../../core/seo';
import { SettingsStore } from '../../core/settings.store';

@Component({
  selector: 'sc-app-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc max-w-2xl py-10 text-center">
      <img src="/brand/icon-192.png" alt="" width="96" height="96" class="mx-auto rounded-2xl shadow" />
      <h1 class="mt-4 text-2xl font-bold">Get the {{ brand().name_en }} app</h1>
      <p class="mt-2 text-muted">Faster shopping, order updates and exclusive offers from your phone.</p>
      <div class="mt-6 flex flex-wrap justify-center gap-3">
        @if (apps().android) {
          <a [href]="apps().android" target="_blank" rel="noopener noreferrer" class="btn-dark px-6 py-3">Get it on Google Play</a>
        }
        @if (apps().ios) {
          <a [href]="apps().ios" target="_blank" rel="noopener noreferrer" class="btn-dark px-6 py-3">Download on the App Store</a>
        }
        @if (pwa.canInstall()) {
          <button type="button" class="btn-primary px-6 py-3" (click)="pwa.install()">Install on this device</button>
        }
      </div>
      @if (!apps().android && !apps().ios && !pwa.canInstall()) {
        <p class="mt-6 rounded-lg bg-brand-50 p-4 text-sm">
          You can add {{ brand().name_en }} to your home screen from your browser menu (Share → Add to Home Screen on iPhone,
          ⋮ → Install app on Android and desktop Chrome).
        </p>
      }
    </div>
  `,
})
export class AppPage {
  protected readonly pwa = inject(PwaInstallStore);
  private readonly store = inject(SettingsStore);
  protected readonly brand = this.store.brand;
  protected readonly apps = computed(() => this.store.settings().app_links);

  constructor() {
    inject(Seo).set('Get the app', 'Install the {store} app on Android, iPhone or your desktop.');
  }
}
