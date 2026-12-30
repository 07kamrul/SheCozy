import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { SettingsStore } from '../../core/settings.store';
import { normalizeWhatsappNumber, whatsappLink } from '../../core/share-links';
import { TPipe } from '../../core/t.pipe';
import { NewsletterFormComponent } from '../../layout/newsletter-form';
import { IconComponent } from '../../shared/icon';

/** Shown on the home page while the shop has nothing on sale, e.g. before the first own products are ready. */
@Component({
  selector: 'sc-coming-soon',
  imports: [IconComponent, NewsletterFormComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'container-sc mt-14 block sm:mt-20' },
  template: `
    <section class="rounded-2xl border border-line bg-white px-5 py-10 text-center sm:py-14">
      <sc-icon name="sparkles" class="size-9 text-brand-400" />
      <h2 class="mt-3 text-[26px] leading-tight sm:text-4xl">{{ 'coming.title' | t }}</h2>
      <p class="mx-auto mt-3 max-w-lg text-muted">{{ 'coming.text' | t }}</p>
      <sc-newsletter-form class="mx-auto mt-6 block max-w-md" />
      @if (whatsapp(); as href) {
        <a [href]="href" target="_blank" rel="noopener" class="btn-whatsapp mt-4">
          <sc-icon name="whatsapp" />{{ 'contact.whatsapp' | t }}
        </a>
      }
    </section>
  `,
})
export class ComingSoonComponent {
  private readonly settings = inject(SettingsStore).settings;
  protected readonly whatsapp = computed(() => {
    const number = this.settings().whatsapp_number;
    return normalizeWhatsappNumber(number) ? whatsappLink(number) : null;
  });
}
