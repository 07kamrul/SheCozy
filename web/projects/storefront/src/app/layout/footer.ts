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
  { path: '/seller-policy', en: 'Seller Policy', bn: 'সেলার পলিসি' },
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

/** Light cool-gray 4-column footer + 3-column bottom bar matching brashopbd.com. */
@Component({
  selector: 'sc-footer',
  imports: [IconComponent, NewsletterFormComponent, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mt-10 bg-bs-footer pb-8 pt-9 text-[13px] text-[#111111]">
      <div class="container-sc grid gap-8 md:grid-cols-2 lg:grid-cols-[1.5fr_1.4fr_1fr_0.9fr]">
        <!-- Col 1: About Us + App Badges -->
        <div>
          <h2 class="mb-4 border-b border-[#9ca3af] pb-2 font-sans text-[13px] font-semibold uppercase tracking-wide text-[#111111]">
            {{ 'footer.aboutUs' | t }}
          </h2>
          <p class="mb-2 text-lg font-bold text-bs-pink">{{ i18n.storeName() }}</p>
          <p class="leading-relaxed text-[#444444]">{{ 'footer.about' | t }}</p>
          <div class="mt-4 flex flex-wrap gap-2">
            @if (apps().android; as href) {
              <a
                [href]="href"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex h-10 items-center gap-2 rounded-[6px] bg-[#111111] px-3.5 text-xs font-semibold text-white transition hover:bg-bs-pink"
              >
                <sc-icon name="phone" class="size-4" />
                <span>Google Play</span>
              </a>
            } @else {
              <a
                routerLink="/app"
                class="inline-flex h-10 items-center gap-2 rounded-[6px] bg-[#111111] px-3.5 text-xs font-semibold text-white transition hover:bg-bs-pink"
              >
                <sc-icon name="phone" class="size-4" />
                <span>Google Play</span>
              </a>
            }
            @if (apps().ios; as href) {
              <a
                [href]="href"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex h-10 items-center gap-2 rounded-[6px] bg-[#111111] px-3.5 text-xs font-semibold text-white transition hover:bg-bs-pink"
              >
                <sc-icon name="phone" class="size-4" />
                <span>App Store</span>
              </a>
            } @else {
              <a
                routerLink="/ios-app"
                class="inline-flex h-10 items-center gap-2 rounded-[6px] bg-[#111111] px-3.5 text-xs font-semibold text-white transition hover:bg-bs-pink"
              >
                <sc-icon name="phone" class="size-4" />
                <span>App Store</span>
              </a>
            }
          </div>
        </div>

        <!-- Col 2: Contact Us + Newsletter -->
        <div>
          <h2 class="mb-4 border-b border-[#9ca3af] pb-2 font-sans text-[13px] font-semibold uppercase tracking-wide text-[#111111]">
            {{ 'footer.contact' | t }}
          </h2>
          <ul class="space-y-2 text-[#444444]">
            @if (brand().address; as address) {
              <li>
                <span class="block text-[11px] font-semibold text-[#666666]">{{
                  i18n.locale() === 'bn' ? 'সম্পূর্ণ ঠিকানা:' : 'Address:'
                }}</span>
                <span>{{ address }}</span>
              </li>
            }
            @if (brand().phone; as phone) {
              <li>
                <span class="block text-[11px] font-semibold text-[#666666]">{{
                  i18n.locale() === 'bn' ? 'ফোন:' : 'Phone:'
                }}</span>
                <a [href]="telLink(phone)" class="font-semibold text-[#111111] hover:text-bs-pink">{{
                  phone
                }}</a>
              </li>
            }
            @if (brand().email; as email) {
              <li>
                <span class="block text-[11px] font-semibold text-[#666666]">{{
                  i18n.locale() === 'bn' ? 'ইমেইল:' : 'Email:'
                }}</span>
                <a [href]="'mailto:' + email" class="font-semibold text-[#111111] hover:text-bs-pink">{{
                  email
                }}</a>
              </li>
            }
          </ul>
          <div class="mt-4">
            <sc-newsletter-form [dark]="false" class="block" />
          </div>
        </div>

        <!-- Col 3: Useful Links -->
        <nav aria-label="Useful Links">
          <h2 class="mb-4 border-b border-[#9ca3af] pb-2 font-sans text-[13px] font-semibold uppercase tracking-wide text-[#111111]">
            {{ i18n.locale() === 'bn' ? 'প্রয়োজনীয় লিংক' : 'Useful Links' }}
          </h2>
          <ul class="space-y-1.5">
            @for (link of usefulLinks; track link.path) {
              <li>
                <a
                  [routerLink]="link.path"
                  class="text-[#444444] transition hover:text-bs-pink hover:underline"
                  >{{ link.label ? (link.label | t) : i18n.pick(link.en ?? '', link.bn) }}</a
                >
              </li>
            }
          </ul>
        </nav>

        <!-- Col 4: Account -->
        <nav aria-label="Account">
          <h2 class="mb-4 border-b border-[#9ca3af] pb-2 font-sans text-[13px] font-semibold uppercase tracking-wide text-[#111111]">
            {{ 'header.account' | t }}
          </h2>
          <ul class="space-y-1.5">
            @for (link of accountLinks; track link.path) {
              <li>
                <a
                  [routerLink]="link.path"
                  class="text-[#444444] transition hover:text-bs-pink hover:underline"
                  >{{ link.label ? (link.label | t) : i18n.pick(link.en ?? '', link.bn) }}</a
                >
              </li>
            }
          </ul>
        </nav>
      </div>
    </section>

    <!-- Bottom Copyright Bar -->
    <footer class="bg-bs-footer-bottom pb-20 pt-3 text-xs text-[#111111] lg:pb-3">
      <div class="container-sc grid items-center gap-4 lg:grid-cols-3">
        <p class="text-center lg:text-left">
          © {{ year }} {{ i18n.storeName() }}. {{ 'footer.rights' | t }}
        </p>

        @if (socials().length) {
          <ul class="flex items-center justify-center gap-2" [attr.aria-label]="'footer.follow' | t">
            @for (social of socials(); track social.name) {
              <li>
                <a
                  [href]="social.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  [attr.aria-label]="social.name"
                  class="flex size-9 items-center justify-center rounded-full bg-[#231f20] text-white transition hover:bg-bs-pink"
                >
                  <sc-icon [name]="social.icon" class="size-4" />
                </a>
              </li>
            }
          </ul>
        } @else {
          <div></div>
        }

        <ul class="flex flex-wrap items-center justify-center gap-1.5 lg:justify-end">
          @for (method of payments(); track method.value) {
            <li
              class="rounded-[4px] border border-[#d1d5db] bg-white px-2.5 py-1 text-[11px] font-bold text-[#222222]"
            >
              {{ method.label | t }}
            </li>
          }
          <li
            class="rounded-[4px] border border-[#d1d5db] bg-white px-2.5 py-1 text-[11px] font-bold text-[#222222]"
          >
            Nagad
          </li>
          <li
            class="rounded-[4px] border border-[#d1d5db] bg-white px-2.5 py-1 text-[11px] font-bold text-[#222222]"
          >
            Rocket
          </li>
        </ul>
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
