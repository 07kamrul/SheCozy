import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../core/api';
import { telLink } from '../core/brand';
import { I18nStore } from '../core/i18n.store';
import { ContentService } from '../core/services';
import { SettingsStore } from '../core/settings.store';
import { TPipe } from '../core/t.pipe';
import { socialLinkList } from './social-links';
import { Toasts } from '../core/toasts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'sc-footer',
  imports: [RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="border-t border-line bg-brand-50">
      <div class="container-sc grid grid-cols-2 gap-4 py-6 text-center text-sm sm:grid-cols-4">
        <div>
          <div class="text-2xl" aria-hidden="true">🚚</div>
          <b class="block">Fast delivery</b
          ><span class="text-muted">Dhaka 1–2 days, outside 2–4</span>
        </div>
        <div>
          <div class="text-2xl" aria-hidden="true">💵</div>
          <b class="block">Cash on delivery</b><span class="text-muted">Pay when you receive</span>
        </div>
        <div>
          <div class="text-2xl" aria-hidden="true">📦</div>
          <b class="block">Discreet packaging</b
          ><span class="text-muted">Plain box, no product names</span>
        </div>
        <div>
          <div class="text-2xl" aria-hidden="true">✅</div>
          <b class="block">Quality checked</b
          ><span class="text-muted">Easy exchange for defects</span>
        </div>
      </div>
    </section>
    <footer class="bg-ink text-sm text-gray-300">
      <div class="container-sc grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p class="mb-3 text-2xl font-bold text-white">{{ i18n.storeName() }}</p>
          <p class="mb-3 leading-relaxed">{{ 'footer.about' | t }}</p>
          @if (brand().phone; as phone) {
            <p>☎ <a [href]="telLink(phone)" class="hover:text-white">{{ phone }}</a></p>
          }
          @if (brand().email; as email) {
            <p>✉ <a [href]="'mailto:' + email" class="hover:text-white">{{ email }}</a></p>
          }
          @if (socials().length) {
            <ul class="mt-3 flex gap-2" [attr.aria-label]="'footer.follow' | t">
              @for (s of socials(); track s.name) {
                <li>
                  <a [href]="s.url" target="_blank" rel="noopener noreferrer" [attr.aria-label]="s.name"
                     class="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xs font-bold hover:bg-brand-500 hover:text-white">{{ s.glyph }}</a>
                </li>
              }
            </ul>
          }
        </div>
        <div>
          <h3 class="mb-3 font-semibold uppercase text-white">{{ 'footer.help' | t }}</h3>
          <ul class="space-y-2">
            <li><a routerLink="/track-order" class="hover:text-white">{{ 'footer.track' | t }}</a></li>
            <li><a routerLink="/faq" class="hover:text-white">{{ 'footer.faq' | t }}</a></li>
            <li><a routerLink="/page/size-guide" class="hover:text-white">{{ 'footer.sizeGuide' | t }}</a></li>
            <li>
              <a routerLink="/page/return-policy" class="hover:text-white"
                >{{ 'footer.returns' | t }}</a
              >
            </li>
            <li><a routerLink="/contact" class="hover:text-white">{{ 'footer.contact' | t }}</a></li>
          </ul>
        </div>
        <div>
          <h3 class="mb-3 font-semibold uppercase text-white">{{ 'footer.company' | t }}</h3>
          <ul class="space-y-2">
            <li><a routerLink="/page/about-us" class="hover:text-white">{{ 'footer.aboutUs' | t }}</a></li>
            <li><a routerLink="/blog" class="hover:text-white">{{ 'footer.blog' | t }}</a></li>
            <li>
              <a routerLink="/page/privacy-policy" class="hover:text-white">{{ 'footer.privacy' | t }}</a>
            </li>
            <li><a routerLink="/page/terms" class="hover:text-white">{{ 'footer.terms' | t }}</a></li>
            <li><a routerLink="/account/affiliate" class="hover:text-white">{{ 'footer.affiliate' | t }}</a></li>
            <li><a routerLink="/app" class="hover:text-white">{{ 'footer.getApp' | t }}</a></li>
          </ul>
        </div>
        <div>
          <h3 class="mb-3 font-semibold uppercase text-white">{{ 'footer.offers' | t }}</h3>
          <form class="flex" (submit)="subscribe($event, email.value); email.value = ''">
            <input
              #email
              type="email"
              required
              [placeholder]="'footer.emailPlaceholder' | t"
              aria-label="Email address"
              class="min-w-0 flex-1 rounded-l-md border-0 bg-white/10 px-3 py-2 text-white placeholder:text-gray-400 focus:ring-2 focus:ring-brand-400 focus:outline-none"
            />
            <button
              class="rounded-r-md bg-brand-500 px-4 font-semibold text-white hover:bg-brand-600"
              [disabled]="sending()"
            >
              {{ 'footer.join' | t }}
            </button>
          </form>
          @if (apps().android || apps().ios) {
            <div class="mt-4 flex flex-wrap gap-2 text-xs">
              @if (apps().android) {
                <a [href]="apps().android" target="_blank" rel="noopener noreferrer" class="rounded border border-white/30 px-3 py-1.5 hover:bg-white/10">Google Play</a>
              }
              @if (apps().ios) {
                <a [href]="apps().ios" target="_blank" rel="noopener noreferrer" class="rounded border border-white/30 px-3 py-1.5 hover:bg-white/10">App Store</a>
              }
            </div>
          }
          <div class="mt-4">
            <p class="mb-2 text-xs text-gray-400">{{ 'footer.accept' | t }}</p>
            <div class="flex flex-wrap gap-1.5 text-[11px] font-semibold">
              <span class="rounded bg-white/10 px-2 py-1 text-white">Cash on Delivery</span>
              <span class="rounded bg-[#e2136e]/90 px-2 py-1 text-white">bKash</span>
              <span class="rounded bg-[#8c3494]/90 px-2 py-1 text-white">Rocket</span>
              <span class="rounded bg-[#f6921e]/90 px-2 py-1 text-white">Nagad</span>
              <span class="rounded bg-white/10 px-2 py-1 text-white">Cards</span>
            </div>
          </div>
        </div>
      </div>
      <div class="border-t border-white/10 py-4 text-center text-xs text-gray-400">
        © {{ year }} {{ i18n.storeName() }}. {{ 'footer.rights' | t }}
      </div>
    </footer>
  `,
})
export class FooterComponent {
  private readonly content = inject(ContentService);
  private readonly toasts = inject(Toasts);
  private readonly store = inject(SettingsStore);
  protected readonly i18n = inject(I18nStore);
  protected readonly brand = this.store.brand;
  protected readonly telLink = telLink;
  protected readonly socials = computed(() => socialLinkList(this.store.settings().social_links));
  protected readonly apps = computed(() => this.store.settings().app_links);
  protected readonly year = new Date().getFullYear();
  protected readonly sending = signal(false);

  protected async subscribe(event: Event, email: string): Promise<void> {
    event.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      this.toasts.error('Please enter a valid email address.');
      return;
    }
    this.sending.set(true);
    try {
      await firstValueFrom(this.content.subscribe(email.trim()));
      this.toasts.success('Thanks! You will hear about offers first.');
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.sending.set(false);
    }
  }
}
