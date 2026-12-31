import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { I18nStore } from '../../core/i18n.store';
import { SettingsStore } from '../../core/settings.store';
import { normalizeWhatsappNumber, whatsappLink } from '../../core/share-links';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';

/** Help with the question that keeps most people from ordering a bra online: which size? */
@Component({
  selector: 'sc-size-help',
  imports: [IconComponent, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'container-sc mt-12 block' },
  template: `
    <section
      class="flex flex-col items-center gap-5 card-soft px-5 py-8 text-center sm:px-8 md:flex-row md:text-left"
    >
      <span
        class="flex size-16 shrink-0 items-center justify-center rounded-full bg-white text-brand-500"
      >
        <sc-icon name="ruler" class="size-7" />
      </span>
      <div class="md:mr-auto">
        <h2 class="text-2xl leading-8">{{ 'sizeHelp.title' | t }}</h2>
        <p class="mt-1.5 max-w-lg text-muted">{{ 'sizeHelp.text' | t }}</p>
      </div>
      <div class="flex flex-wrap justify-center gap-3">
        <a routerLink="/page/size-guide" class="btn-outline">{{ 'footer.sizeGuide' | t }}</a>
        @if (whatsapp(); as href) {
          <a [href]="href" target="_blank" rel="noopener noreferrer" class="btn-whatsapp">
            <sc-icon name="whatsapp" />{{ 'sizeHelp.ask' | t }}
          </a>
        }
      </div>
    </section>
  `,
})
export class SizeHelpComponent {
  private readonly i18n = inject(I18nStore);
  private readonly settings = inject(SettingsStore).settings;
  protected readonly whatsapp = computed(() => {
    const number = this.settings().whatsapp_number;
    if (!normalizeWhatsappNumber(number)) return null;
    return whatsappLink(number, this.i18n.t('sizeHelp.message'));
  });
}
