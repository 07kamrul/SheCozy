import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { telLink } from '../../core/brand';
import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
import { SettingsStore } from '../../core/settings.store';
import { Toasts } from '../../core/toasts';
import { ContactForm, toContactInput, validateContact } from './contact-rules';

const EMPTY: ContactForm = { name: '', phone: '', email: '', message: '' };

@Component({
  selector: 'sc-contact-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-sc grid max-w-4xl gap-8 py-8 md:grid-cols-[1fr_18rem]">
      <section>
        <h1 class="section-title">Contact us</h1>
        @if (sent()) {
          <p class="rounded-lg bg-green-50 p-4 text-sm text-green-800" role="status">Thanks! We received your message and will get back to you as soon as we can.</p>
        } @else {
          <form class="space-y-4" novalidate (submit)="$event.preventDefault(); send()">
            @for (f of fields; track f.key) {
              <label class="block">
                <span class="label">{{ f.label }}</span>
                @if (f.key === 'message') {
                  <textarea class="input min-h-32" maxlength="2000" [value]="form()[f.key]" (input)="set(f.key, $any($event.target).value)"></textarea>
                } @else {
                  <input class="input" [type]="f.type" [attr.autocomplete]="f.autocomplete" [value]="form()[f.key]" (input)="set(f.key, $any($event.target).value)" />
                }
                @if (submitted() && errors()[f.key]; as e) { <span class="field-error">{{ e }}</span> }
              </label>
            }
            <button class="btn-primary px-6 py-3" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Send message' }}</button>
          </form>
        }
      </section>
      <aside class="space-y-3 rounded-lg bg-brand-50 p-5 text-sm">
        <h2 class="font-bold">Reach us directly</h2>
        @if (phone(); as phone) {
          <p>☎ <a [href]="telLink(phone)" class="font-semibold hover:text-brand-600">{{ phone }}</a></p>
        }
        @if (whatsappHref(); as wa) {
          <p>💬 <a [href]="wa" target="_blank" rel="noopener noreferrer" class="font-semibold hover:text-brand-600">WhatsApp</a></p>
        }
        @if (email()) {
          <p>✉ <a [href]="'mailto:' + email()" class="font-semibold hover:text-brand-600">{{ email() }}</a></p>
        }
        @if (address()) { <p>📍 {{ address() }}</p> }
      </aside>
    </div>
  `,
})
export class ContactPage {
  private readonly content = inject(ContentService);
  private readonly toasts = inject(Toasts);
  private readonly store = inject(SettingsStore);
  private readonly settings = this.store.settings;
  private readonly brand = this.store.brand;

  protected readonly telLink = telLink;
  protected readonly phone = computed(() => this.brand().phone);
  protected readonly fields = [
    { key: 'name', label: 'Your name', type: 'text', autocomplete: 'name' },
    { key: 'phone', label: 'Mobile number', type: 'tel', autocomplete: 'tel' },
    { key: 'email', label: 'Email (optional)', type: 'email', autocomplete: 'email' },
    { key: 'message', label: 'Message', type: 'text', autocomplete: 'off' },
  ] as const;

  protected readonly form = signal<ContactForm>(EMPTY);
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly errors = computed(() => validateContact(this.form()));

  protected readonly whatsappHref = computed(() => {
    const digits = this.settings().whatsapp_number.replace(/\D/g, '');
    return digits ? `https://wa.me/${digits}` : null;
  });
  protected readonly email = computed(() => this.brand().email || this.rawText('support_email', 'contact_email'));
  protected readonly address = computed(() => this.brand().address || this.rawText('address', 'store_address'));

  constructor() {
    inject(Seo).set('Contact us', 'Questions about an order, sizing or delivery? Message the {store} team.');
  }

  protected set(key: keyof ContactForm, value: string): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  protected async send(): Promise<void> {
    this.submitted.set(true);
    if (Object.keys(this.errors()).length) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.content.contact(toContactInput(this.form())));
      this.sent.set(true);
      this.form.set(EMPTY);
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  private rawText(...keys: string[]): string {
    const raw = this.settings().raw;
    for (const key of keys) {
      const value = raw[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return '';
  }
}
