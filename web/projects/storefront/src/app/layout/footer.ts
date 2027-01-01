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
import { socialLinkList } from './social-links';

interface FooterLink {
  path: string;
  label?: MessageKey;
  en?: string;
  bn?: string;
}

const USEFUL_LINKS: readonly FooterLink[] = [
  { path: '/terms-conditions', label: 'footer.terms' },
  { path: '/privacy-policy', label: 'footer.privacy' },
  { path: '/return-policy', label: 'footer.returns' },
  { path: '/support-policy', en: 'Support Policy', bn: 'সাপোর্ট পলিসি' },
  { path: '/faq', label: 'footer.faq' },
  { path: '/blog', label: 'footer.blog' },
];

const ACCOUNT_LINKS: readonly FooterLink[] = [
  { path: '/users/login', label: 'header.signIn' },
  { path: '/wishlists', label: 'header.wishlist' },
  { path: '/track-your-order', label: 'footer.track' },
  { path: '/purchase_history', en: 'Order History', bn: 'অর্ডার হিস্টোরি' },
];

/** Editorial Velvet Plum boutique footer with discreet-delivery promise bar & champagne accents. */
@Component({
  selector: 'sc-footer',
  imports: [IconComponent, NewsletterFormComponent, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Boutique Promise Strip -->
    <section
      class="mt-14 border-y border-line/60 bg-brand-100/65 py-6"
      [attr.aria-label]="i18n.locale() === 'bn' ? 'আমাদের প্রতিশ্রুতি' : 'Our Promise'"
    >
      <div class="container-sc grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
        <div class="flex items-center gap-3">
          <span
            class="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-brand-500 shadow-sm"
          >
            <sc-icon name="package" class="size-5" />
          </span>
          <div>
            <p class="text-xs font-bold text-plum">
              {{ i18n.locale() === 'bn' ? 'গোপনীয় প্যাকেজিং' : 'Plain-Box Privacy' }}
            </p>
            <p class="text-[11px] text-muted">
              {{ i18n.locale() === 'bn' ? 'কোনো পণ্যের বিবরণ নেই' : 'Zero outer markings' }}
            </p>
          </div>
        </div>
        <div class="flex items-center gap-3">
          <span
            class="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-brand-500 shadow-sm"
          >
            <sc-icon name="truck" class="size-5" />
          </span>
          <div>
            <p class="text-xs font-bold text-plum">
              {{ i18n.locale() === 'bn' ? 'সারাদেশে COD' : 'Nationwide COD' }}
            </p>
            <p class="text-[11px] text-muted">
              {{ i18n.locale() === 'bn' ? 'হাতে পেয়ে পেমেন্ট করুন' : 'Pay safely at doorstep' }}
            </p>
          </div>
        </div>
        <div class="flex items-center gap-3">
          <span
            class="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-brand-500 shadow-sm"
          >
            <sc-icon name="ruler" class="size-5" />
          </span>
          <div>
            <p class="text-xs font-bold text-plum">
              {{ i18n.locale() === 'bn' ? 'সঠিক সাইজ গাইড' : 'Tailored Fit Guide' }}
            </p>
            <p class="text-[11px] text-muted">
              {{ i18n.locale() === 'bn' ? 'আরামদায়ক ফ্যাব্রিক ও ফিটিং' : 'Curated daily comfort' }}
            </p>
          </div>
        </div>
        <div class="flex items-center gap-3">
          <span
            class="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-brand-500 shadow-sm"
          >
            <sc-icon name="badge-check" class="size-5" />
          </span>
          <div>
            <p class="text-xs font-bold text-plum">
              {{ i18n.locale() === 'bn' ? 'নিরাপদ শপিং' : 'Trusted Quality' }}
            </p>
            <p class="text-[11px] text-muted">
              {{ i18n.locale() === 'bn' ? 'গোপনীয়তা ও মানের নিশ্চয়তা' : 'Verified soft fabrics' }}
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- Main Velvet Plum Footer -->
    <section class="bg-plum pb-10 pt-12 text-[13.5px] text-brand-50/85">
      <div class="container-sc grid gap-10 md:grid-cols-2 lg:grid-cols-[1.55fr_1.45fr_1fr_0.9fr]">
        <!-- Col 1: Brand Manifesto + App Badges -->
        <div>
          <p class="font-serif text-2xl font-semibold tracking-tight text-white">
            {{ i18n.storeName() }}
          </p>
          <p class="mt-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-champagne">
            {{ i18n.pick(brand().tagline_en, brand().tagline_bn) }}
          </p>
          <p class="mt-4 max-w-sm leading-relaxed text-brand-100/75">{{ 'footer.about' | t }}</p>
          <div class="mt-5 flex flex-wrap gap-2.5">
            @if (apps().android; as href) {
              <a
                [href]="href"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex h-10 items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 text-xs font-semibold text-white transition hover:border-champagne/60 hover:bg-brand-500"
              >
                <sc-icon name="phone" class="size-4 text-champagne" />
                <span>Google Play</span>
              </a>
            } @else {
              <a
                routerLink="/app"
                class="inline-flex h-10 items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 text-xs font-semibold text-white transition hover:border-champagne/60 hover:bg-brand-500"
              >
                <sc-icon name="phone" class="size-4 text-champagne" />
                <span>Google Play</span>
              </a>
            }
            @if (apps().ios; as href) {
              <a
                [href]="href"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex h-10 items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 text-xs font-semibold text-white transition hover:border-champagne/60 hover:bg-brand-500"
              >
                <sc-icon name="phone" class="size-4 text-champagne" />
                <span>App Store</span>
              </a>
            } @else {
              <a
                routerLink="/ios-app"
                class="inline-flex h-10 items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 text-xs font-semibold text-white transition hover:border-champagne/60 hover:bg-brand-500"
              >
                <sc-icon name="phone" class="size-4 text-champagne" />
                <span>App Store</span>
              </a>
            }
          </div>
        </div>

        <!-- Col 2: Contact Us + VIP Newsletter -->
        <div>
          <h2
            class="mb-4 border-b border-white/12 pb-2.5 font-sans text-[11px] font-bold uppercase tracking-[0.16em] text-champagne"
          >
            {{ 'footer.contact' | t }}
          </h2>
          <ul class="space-y-2.5 text-brand-100/80">
            @if (brand().address; as address) {
              <li>
                <span class="block text-[11px] font-medium text-brand-200/70">{{
                  i18n.locale() === 'bn' ? 'সম্পূর্ণ ঠিকানা' : 'Address'
                }}</span>
                <span class="text-white/95">{{ address }}</span>
              </li>
            }
            @if (brand().phone; as phone) {
              <li>
                <span class="block text-[11px] font-medium text-brand-200/70">{{
                  i18n.locale() === 'bn' ? 'ফোন' : 'Phone'
                }}</span>
                <a [href]="telLink(phone)" class="font-semibold text-white hover:text-champagne">{{
                  phone
                }}</a>
              </li>
            }
            @if (brand().email; as email) {
              <li>
                <span class="block text-[11px] font-medium text-brand-200/70">{{
                  i18n.locale() === 'bn' ? 'ইমেইল' : 'Email'
                }}</span>
                <a
                  [href]="'mailto:' + email"
                  class="font-semibold text-white hover:text-champagne"
                  >{{ email }}</a
                >
              </li>
            }
          </ul>
          <div class="mt-5 rounded-2xl border border-white/10 bg-white/5 p-3.5">
            <sc-newsletter-form [dark]="true" class="block" />
          </div>
        </div>

        <!-- Col 3: Useful Links -->
        <nav aria-label="Useful Links">
          <h2
            class="mb-4 border-b border-white/12 pb-2.5 font-sans text-[11px] font-bold uppercase tracking-[0.16em] text-champagne"
          >
            {{ i18n.locale() === 'bn' ? 'প্রয়োজনীয় লিংক' : 'Customer Care' }}
          </h2>
          <ul class="space-y-2">
            @for (link of usefulLinks; track link.path) {
              <li>
                <a
                  [routerLink]="link.path"
                  class="text-brand-100/80 transition hover:text-white hover:underline underline-offset-4"
                  >{{ link.label ? (link.label | t) : i18n.pick(link.en ?? '', link.bn) }}</a
                >
              </li>
            }
          </ul>
        </nav>

        <!-- Col 4: Account -->
        <nav aria-label="Account">
          <h2
            class="mb-4 border-b border-white/12 pb-2.5 font-sans text-[11px] font-bold uppercase tracking-[0.16em] text-champagne"
          >
            {{ 'header.account' | t }}
          </h2>
          <ul class="space-y-2">
            @for (link of accountLinks; track link.path) {
              <li>
                <a
                  [routerLink]="link.path"
                  class="text-brand-100/80 transition hover:text-white hover:underline underline-offset-4"
                  >{{ link.label ? (link.label | t) : i18n.pick(link.en ?? '', link.bn) }}</a
                >
              </li>
            }
          </ul>
        </nav>
      </div>
    </section>

    <!-- Bottom Copyright Bar -->
    <footer class="bg-plum text-xs text-brand-100/75">
      <div class="border-t border-white/10 bg-black/20 pb-20 pt-4 lg:pb-4">
        <div class="container-sc grid items-center gap-4 lg:grid-cols-3">
          <p class="text-center lg:text-left">
            © {{ year }} {{ i18n.storeName() }}. {{ 'footer.rights' | t }}
          </p>

          @if (socials().length) {
            <ul class="flex items-center justify-center gap-2.5" [attr.aria-label]="'footer.follow' | t">
              @for (social of socials(); track social.name) {
                <li>
                  <a
                    [href]="social.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    [attr.aria-label]="social.name"
                    class="flex size-9 items-center justify-center rounded-full border border-white/15 bg-white/8 text-white transition hover:border-champagne hover:bg-brand-500"
                  >
                    <sc-icon [name]="social.icon" class="size-4" />
                  </a>
                </li>
              }
            </ul>
          } @else {
            <div></div>
          }

          <ul class="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
            @for (method of payments(); track method.value) {
              <li
                class="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold text-white/90"
              >
                {{ method.label | t }}
              </li>
            }
          </ul>
        </div>
      </div>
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
  protected readonly usefulLinks = USEFUL_LINKS;
  protected readonly accountLinks = ACCOUNT_LINKS;
  protected readonly payments = computed(() =>
    PAYMENT_METHODS.filter(({ value }) => this.paymentMethods.available().includes(value)),
  );
}
