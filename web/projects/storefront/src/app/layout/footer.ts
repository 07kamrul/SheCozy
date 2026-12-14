import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../core/api';
import { ContentService } from '../core/services';
import { Toasts } from '../core/toasts';
import { HOTLINE } from './header';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'sc-footer',
  imports: [RouterLink],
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
          <p class="mb-3 text-2xl font-bold text-white">
            She<span class="text-brand-400">Cozy</span>
          </p>
          <p class="mb-3 leading-relaxed">
            Comfortable, quality lingerie and nightwear for every woman in Bangladesh — delivered
            discreetly to your door.
          </p>
          <p>
            ☎ <a [href]="'tel:' + hotline" class="hover:text-white">{{ hotline }}</a>
          </p>
        </div>
        <div>
          <h3 class="mb-3 font-semibold uppercase text-white">Help</h3>
          <ul class="space-y-2">
            <li><a routerLink="/track-order" class="hover:text-white">Track your order</a></li>
            <li><a routerLink="/faq" class="hover:text-white">FAQ</a></li>
            <li><a routerLink="/page/size-guide" class="hover:text-white">Size guide</a></li>
            <li>
              <a routerLink="/page/return-policy" class="hover:text-white"
                >Return &amp; exchange policy</a
              >
            </li>
          </ul>
        </div>
        <div>
          <h3 class="mb-3 font-semibold uppercase text-white">Company</h3>
          <ul class="space-y-2">
            <li><a routerLink="/page/about-us" class="hover:text-white">About us</a></li>
            <li><a routerLink="/blog" class="hover:text-white">Blog</a></li>
            <li>
              <a routerLink="/page/privacy-policy" class="hover:text-white">Privacy policy</a>
            </li>
            <li><a routerLink="/page/terms" class="hover:text-white">Terms &amp; conditions</a></li>
          </ul>
        </div>
        <div>
          <h3 class="mb-3 font-semibold uppercase text-white">Get offers first</h3>
          <form class="flex" (submit)="subscribe($event, email.value); email.value = ''">
            <input
              #email
              type="email"
              required
              placeholder="Your email"
              aria-label="Email address"
              class="min-w-0 flex-1 rounded-l-md border-0 bg-white/10 px-3 py-2 text-white placeholder:text-gray-400 focus:ring-2 focus:ring-brand-400 focus:outline-none"
            />
            <button
              class="rounded-r-md bg-brand-500 px-4 font-semibold text-white hover:bg-brand-600"
              [disabled]="sending()"
            >
              Join
            </button>
          </form>
          <p class="mt-4 text-xs text-gray-400">We accept: Cash on delivery · bKash · Cards</p>
        </div>
      </div>
      <div class="border-t border-white/10 py-4 text-center text-xs text-gray-400">
        © {{ year }} SheCozy. All rights reserved.
      </div>
    </footer>
  `,
})
export class FooterComponent {
  private readonly content = inject(ContentService);
  private readonly toasts = inject(Toasts);
  protected readonly hotline = HOTLINE;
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
