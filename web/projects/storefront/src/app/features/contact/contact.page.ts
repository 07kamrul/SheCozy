import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { telLink } from '../../core/brand';
import { I18nStore, messageOf } from '../../core/i18n.store';
import { MessageKey } from '../../core/i18n/en';
import { Seo } from '../../core/seo';
import { ContentService } from '../../core/services';
import { SettingsStore } from '../../core/settings.store';
import { normalizeWhatsappNumber, whatsappLink } from '../../core/share-links';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { IconComponent, IconName } from '../../shared/icon';
import { ContactForm, toContactInput, validateContact } from './contact-rules';

/** A saved contact, as a link. */
interface ContactWay {
  icon: IconName;
  label: MessageKey;
  text: string;
  href: string;
  isWebsite?: boolean;
}

const EMPTY: ContactForm = { name: '', phone: '', email: '', message: '' };

@Component({
  selector: 'sc-contact-page',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="container-sc grid max-w-6xl items-start gap-8 py-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:py-8"
    >
      <div>
        <h1 class="page-title">{{ 'contact.title' | t }}</h1>
        <p class="mt-2 text-muted">{{ 'contact.about' | t }}</p>
        @if (ways().length || address()) {
          <aside class="card-soft mt-5 p-5 sm:p-6">
            <h2 class="card-title">{{ 'contact.direct' | t }}</h2>
            <ul class="mt-3 space-y-1">
              @for (way of ways(); track way.href) {
                <li>
                  <a
                    [href]="way.href"
                    [attr.target]="way.isWebsite ? '_blank' : null"
                    [attr.rel]="way.isWebsite ? 'noopener noreferrer' : null"
                    class="group flex min-h-11 items-center gap-3 py-1.5"
                  >
                    <span [class]="iconCircle"><sc-icon [name]="way.icon" class="size-5" /></span>
                    <span class="min-w-0">
                      <span class="block text-[13px] text-muted">{{ way.label | t }}</span>
                      <span
                        class="block text-[15px] font-bold wrap-anywhere group-hover:text-brand-600"
                        >{{ way.text }}</span
                      >
                    </span>
                  </a>
                </li>
              }
              @if (address(); as place) {
                <li class="flex min-h-11 items-center gap-3 py-1.5">
                  <span [class]="iconCircle"><sc-icon name="map-pin" class="size-5" /></span>
                  <span class="min-w-0">
                    <span class="block text-[13px] text-muted">{{ 'contact.address' | t }}</span>
                    <span class="block text-[15px] font-bold">{{ place }}</span>
                  </span>
                </li>
              }
            </ul>
          </aside>
        }
      </div>
      <section class="card p-5 sm:p-8">
        @if (sent()) {
          <p class="rounded-lg bg-success-soft p-5 text-[15px] text-success" role="status">
            {{ 'contact.sent' | t }}
          </p>
        } @else {
          <form
            class="grid gap-4 sm:grid-cols-2"
            novalidate
            (submit)="$event.preventDefault(); send()"
          >
            @for (f of fields; track f.key) {
              <label class="block" [class.sm:col-span-2]="f.key === 'message' || f.key === 'email'">
                <span class="label">{{ f.label | t }}</span>
                @let problem = submitted() ? errors()[f.key] : undefined;
                @if (f.key === 'message') {
                  <textarea
                    class="input min-h-36"
                    maxlength="2000"
                    [attr.aria-invalid]="problem ? true : null"
                    [value]="form()[f.key]"
                    (input)="set(f.key, $any($event.target).value)"
                  ></textarea>
                } @else {
                  <input
                    class="input"
                    [type]="f.type"
                    [attr.autocomplete]="f.autocomplete"
                    [attr.aria-invalid]="problem ? true : null"
                    [value]="form()[f.key]"
                    (input)="set(f.key, $any($event.target).value)"
                  />
                }
                @if (problem) {
                  <span class="field-error">{{ problem }}</span>
                }
              </label>
            }
            <button
              class="btn-primary w-full px-8 sm:w-auto sm:justify-self-start"
              [disabled]="busy()"
            >
              {{ (busy() ? 'contact.sending' : 'contact.send') | t }}
            </button>
          </form>
        }
      </section>
    </div>
  `,
})
export class ContactPage {
  private readonly content = inject(ContentService);
  private readonly toasts = inject(Toasts);
  private readonly store = inject(SettingsStore);
  private readonly settings = this.store.settings;
  private readonly brand = this.store.brand;

  private readonly i18n = inject(I18nStore);

  protected readonly iconCircle =
    'flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-brand-500';
  protected readonly fields = [
    { key: 'name', label: 'contact.name', type: 'text', autocomplete: 'name' },
    { key: 'phone', label: 'contact.phone', type: 'tel', autocomplete: 'tel' },
    { key: 'email', label: 'contact.emailOptional', type: 'email', autocomplete: 'email' },
    { key: 'message', label: 'contact.message', type: 'text', autocomplete: 'off' },
  ] as const;

  protected readonly form = signal<ContactForm>(EMPTY);
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly errors = computed(() =>
    validateContact(this.form(), (key) => this.i18n.t(key)),
  );

  private readonly email = computed(
    () => this.brand().email || this.rawText('support_email', 'contact_email'),
  );
  protected readonly ways = computed<ContactWay[]>(() => {
    const phone = this.brand().phone;
    const whatsapp = this.settings().whatsapp_number;
    const email = this.email();
    return [
      ...(phone
        ? [{ icon: 'phone', label: 'contact.call', text: phone, href: telLink(phone) } as const]
        : []),
      ...(normalizeWhatsappNumber(whatsapp)
        ? [
            {
              icon: 'whatsapp',
              label: 'contact.whatsapp',
              text: whatsapp,
              href: whatsappLink(whatsapp),
              isWebsite: true,
            } as const,
          ]
        : []),
      ...(email
        ? [{ icon: 'mail', label: 'contact.email', text: email, href: `mailto:${email}` } as const]
        : []),
    ];
  });
  protected readonly address = computed(() => {
    const { address, address_bn } = this.brand();
    return this.i18n.pick(address || this.rawText('address', 'store_address'), address_bn);
  });

  constructor() {
    inject(Seo).set(messageOf('contact.title'), {
      en: 'Questions about an order, sizing or delivery? Message the {store} team.',
      bn: 'অর্ডার, সাইজ বা ডেলিভারি নিয়ে প্রশ্ন আছে? {store} টিমকে মেসেজ দিন।',
    });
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
