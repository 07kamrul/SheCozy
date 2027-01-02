import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { BUILT_IN_HERO } from '../../core/brand';
import { I18nStore, messageOf } from '../../core/i18n.store';
import { PwaInstallStore } from '../../core/pwa-install.store';
import { Seo } from '../../core/seo';
import { SettingsStore } from '../../core/settings.store';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { APP_TEXT } from './app.text';

@Component({
  selector: 'sc-app-page',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex min-h-[80vh] items-center bg-linear-to-br from-brand-100 via-white to-brand-100 px-4 py-10 sm:py-16"
    >
      <section
        class="mx-auto grid max-w-5xl items-center gap-8 rounded-xl border border-line bg-white p-5 shadow-md sm:p-8 md:grid-cols-2"
      >
        <div>
          <p class="badge bg-brand-100 text-brand-500">{{ storeName() }}</p>
          <h1 class="mt-4 text-4xl lg:text-5xl">{{ text.title | t }}</h1>
          <p class="mt-4 text-muted">{{ text.about | t }}</p>
          <div class="mt-6 flex flex-wrap gap-3">
            @if (apps().android) {
              <a [href]="apps().android" target="_blank" rel="noopener noreferrer" class="btn-dark"
                ><sc-icon name="download" class="size-4" />Google Play</a
              >
            }
            @if (apps().ios) {
              <a [href]="apps().ios" target="_blank" rel="noopener noreferrer" class="btn-primary"
                ><sc-icon name="download" class="size-4" />App Store</a
              >
            }
            @if (pwa.canInstall()) {
              <button type="button" class="btn-outline" (click)="pwa.install()">
                {{ text.install | t }}
              </button>
            }
          </div>
          @if (!apps().android && !apps().ios && !pwa.canInstall()) {
            <p class="mt-6 rounded-md bg-brand-100 p-4 text-sm">{{ text.how | t }}</p>
          }
        </div>
        <img
          [src]="hero"
          alt=""
          class="aspect-4/3 w-full rounded-card border border-line object-cover"
        />
      </section>
    </div>
  `,
})
export class AppPage {
  private readonly settings = inject(SettingsStore).settings;
  protected readonly pwa = inject(PwaInstallStore);
  protected readonly storeName = inject(I18nStore).storeName;
  protected readonly text = APP_TEXT;
  protected readonly hero = BUILT_IN_HERO;
  protected readonly apps = computed(() => this.settings().app_links);

  constructor() {
    inject(Seo).set(messageOf('footer.getApp'), APP_TEXT.description);
  }
}
