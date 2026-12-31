import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { telLink } from '../core/brand';
import { I18nStore } from '../core/i18n.store';
import { MessageKey } from '../core/i18n/en';
import { PAYMENT_METHODS, PaymentMethodStore } from '../core/payment-methods';
import { SettingsStore } from '../core/settings.store';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from '../shared/icon';
import { NewsletterFormComponent } from './newsletter-form';
import { PromisesComponent } from './promises';
import { socialLinkList } from './social-links';

interface FooterLink {
  path: string;
  label: MessageKey;
}

const COLUMNS: readonly { title: MessageKey; links: readonly FooterLink[] }[] = [
  {
    title: 'footer.help',
    links: [
      { path: '/track-order', label: 'footer.track' },
      { path: '/faq', label: 'footer.faq' },
      { path: '/page/size-guide', label: 'footer.sizeGuide' },
      { path: '/page/return-policy', label: 'footer.returns' },
      { path: '/contact', label: 'footer.contact' },
    ],
  },
  {
    title: 'footer.company',
    links: [
      { path: '/page/about-us', label: 'footer.aboutUs' },
      { path: '/blog', label: 'footer.blog' },
      { path: '/page/privacy-policy', label: 'footer.privacy' },
      { path: '/page/terms', label: 'footer.terms' },
      { path: '/account/affiliate', label: 'footer.affiliate' },
      { path: '/app', label: 'footer.getApp' },
    ],
  },
];

/** What every order comes with, then contacts, links, newsletter and ways to pay on plum. */
@Component({
  selector: 'sc-footer',
  imports: [IconComponent, NewsletterFormComponent, PromisesComponent, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="mt-16 border-y border-line bg-brand-100"
      [attr.aria-label]="'promise.label' | t"
    >
      <sc-promises class="container-sc block py-8" />
    </section>

    <footer class="bg-plum text-sm text-brand-50 [&_:focus-visible]:outline-brand-100">
      <div
        class="container-sc grid grid-cols-2 gap-x-6 gap-y-10 py-12 lg:grid-cols-[1.4fr_1fr_1fr_1.4fr] lg:gap-10"
      >
        <div class="col-span-2 space-y-4 lg:col-span-1">
          <p class="font-serif text-2xl font-semibold text-white">{{ i18n.storeName() }}</p>
          <p class="max-w-sm leading-relaxed">{{ 'footer.about' | t }}</p>
          <ul class="space-y-1">
            @if (brand().phone; as phone) {
              <li>
                <a [href]="telLink(phone)" [class]="contact"
                  ><sc-icon name="phone" class="size-4" />{{ phone }}</a
                >
              </li>
            }
            @if (brand().email; as email) {
              <li>
                <a [href]="'mailto:' + email" [class]="contact"
                  ><sc-icon name="mail" class="size-4" />{{ email }}</a
                >
              </li>
            }
            @if (brand().address; as address) {
              <li class="flex items-start gap-2 py-1.5">
                <sc-icon name="map-pin" class="mt-0.5 size-4" />{{ address }}
              </li>
            }
          </ul>
          @if (socials().length) {
            <ul class="flex gap-2" [attr.aria-label]="'footer.follow' | t">
              @for (social of socials(); track social.name) {
                <li>
                  <a
                    [href]="social.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    [attr.aria-label]="social.name"
                    class="flex size-11 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-brand-100 hover:text-ink"
                  >
                    <sc-icon [name]="social.icon" />
                  </a>
                </li>
              }
            </ul>
          }
        </div>

        @for (column of columns; track column.title) {
          <nav [attr.aria-label]="column.title | t">
            <h2 class="mb-2 font-sans text-base font-bold text-white">{{ column.title | t }}</h2>
            <ul>
              @for (link of column.links; track link.path) {
                <li>
                  <a
                    [routerLink]="link.path"
                    class="inline-flex min-h-10 items-center underline-offset-4 hover:text-white hover:underline"
                    >{{ link.label | t }}</a
                  >
                </li>
              }
            </ul>
          </nav>
        }

        <div class="col-span-2 space-y-4 lg:col-span-1">
          <div>
            <h2 class="mb-1 font-sans text-base font-bold text-white">{{ 'footer.offers' | t }}</h2>
            <p>{{ 'footer.offersText' | t }}</p>
          </div>
          <sc-newsletter-form [dark]="true" class="block" />
          @if (apps().android || apps().ios) {
            <div class="flex flex-wrap gap-2 text-xs font-semibold">
              @if (apps().android; as href) {
                <a [href]="href" target="_blank" rel="noopener noreferrer" [class]="app"
                  >Google Play</a
                >
              }
              @if (apps().ios; as href) {
                <a [href]="href" target="_blank" rel="noopener noreferrer" [class]="app"
                  >App Store</a
                >
              }
            </div>
          }
          <div class="pt-3">
            <p class="mb-2">{{ 'footer.accept' | t }}</p>
            <ul class="flex flex-wrap gap-2 text-xs font-bold text-white">
              @for (method of payments(); track method.value) {
                <li class="rounded-full border border-white/30 px-3 py-1.5">
                  {{ method.label | t }}
                </li>
              }
            </ul>
          </div>
        </div>
      </div>
      <p class="container-sc border-t border-white/15 py-5 pb-24 text-xs lg:pb-5">
        © {{ year }} {{ i18n.storeName() }}. {{ 'footer.rights' | t }}
      </p>
    </footer>
  `,
})
export class FooterComponent {
  private readonly store = inject(SettingsStore);
  private readonly paymentMethods = inject(PaymentMethodStore);
  protected readonly i18n = inject(I18nStore);
  protected readonly brand = this.store.brand;
  protected readonly socials = computed(() => socialLinkList(this.store.settings().social_links));
  protected readonly apps = computed(() => this.store.settings().app_links);
  protected readonly year = new Date().getFullYear();
  protected readonly telLink = telLink;
  protected readonly columns = COLUMNS;
  protected readonly payments = computed(() =>
    PAYMENT_METHODS.filter(({ value }) => this.paymentMethods.available().includes(value)),
  );
  protected readonly contact =
    'inline-flex items-center gap-2 py-1.5 hover:text-white hover:underline';
  protected readonly app =
    'inline-flex min-h-11 items-center rounded-full border border-white/40 px-4 hover:bg-white/10';
}
