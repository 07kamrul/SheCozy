import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { Seo } from '../../core/seo';
import { AccountService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { AreaPickerComponent } from '../../shared/area-picker';
import { ErrorStateComponent } from '../../shared/state-views';
import { normalizePhone, validateCheckout } from '../checkout/checkout.logic';

const LABELS = ['Home', 'Office', 'Other'] as const;

@Component({
  selector: 'sc-addresses-page',
  imports: [AreaPickerComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex items-center justify-between">
      <h1 class="text-2xl sm:text-3xl">Saved addresses</h1>
      @if (!adding()) {
        <button class="btn-primary" (click)="adding.set(true)">+ Add address</button>
      }
    </div>

    @if (adding()) {
      <form class="card mb-5 space-y-3 p-5" novalidate (submit)="$event.preventDefault(); save()">
        <div class="flex gap-2">
          @for (l of labels; track l) {
            <button
              type="button"
              class="rounded-full border px-3 py-1 text-sm"
              [class]="label() === l ? 'border-brand-500 bg-brand-50' : 'border-line'"
              (click)="label.set(l)"
            >
              {{ l }}
            </button>
          }
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="block"
            ><span class="label">Recipient name *</span>
            <input
              class="input"
              maxlength="80"
              [value]="name()"
              (input)="name.set($any($event.target).value)"
            />
            @if (attempted() && errors().name) {
              <span class="field-error">{{ errors().name }}</span>
            }
          </label>
          <label class="block"
            ><span class="label">Mobile *</span>
            <input
              class="input"
              type="tel"
              placeholder="01XXXXXXXXX"
              [value]="phone()"
              (input)="phone.set($any($event.target).value)"
            />
            @if (attempted() && errors().phone) {
              <span class="field-error">{{ errors().phone }}</span>
            }
          </label>
        </div>
        <sc-area-picker [(areaId)]="areaId" [invalid]="attempted()" />
        <label class="block"
          ><span class="label">Full address *</span>
          <textarea
            class="input"
            maxlength="255"
            [value]="line()"
            (input)="line.set($any($event.target).value)"
          ></textarea>
          @if (attempted() && errors().addressLine) {
            <span class="field-error">{{ errors().addressLine }}</span>
          }
        </label>
        <label class="block"
          ><span class="label">Landmark</span>
          <input
            class="input"
            maxlength="120"
            [value]="landmark()"
            (input)="landmark.set($any($event.target).value)"
        /></label>
        <label class="flex items-center gap-2 text-sm"
          ><input
            type="checkbox"
            class="accent-brand-500"
            [checked]="isDefault()"
            (change)="isDefault.set($any($event.target).checked)"
          />
          Make this my default address</label
        >
        <div class="flex gap-2">
          <button class="btn-primary" [disabled]="busy()">Save address</button>
          <button type="button" class="btn-outline" (click)="reset()">Cancel</button>
        </div>
      </form>
    }

    @if (addresses.error()) {
      <sc-error message="Could not load your addresses." (retry)="addresses.reload()" />
    } @else if (addresses.hasValue()) {
      @if (addresses.value().length === 0 && !adding()) {
        <p class="text-sm text-muted">No saved addresses yet. Add one for faster checkout.</p>
      }
      <ul class="grid gap-3 sm:grid-cols-2">
        @for (a of addresses.value(); track a.id) {
          <li class="card p-4 text-sm">
            <p class="font-bold">
              {{ a.label }}
              @if (a.is_default) {
                <span class="ml-1 rounded bg-brand-50 px-1.5 text-xs text-brand-600">Default</span>
              }
            </p>
            <p class="mt-1">{{ a.recipient_name }} · {{ a.phone }}</p>
            <p class="text-muted">
              {{ a.address_line }}
              @if (a.landmark) {
                , near {{ a.landmark }}
              }
            </p>
            <button
              class="mt-2 text-xs font-semibold text-red-700"
              [disabled]="busy()"
              (click)="remove(a.id)"
            >
              Delete
            </button>
          </li>
        }
      </ul>
    } @else {
      <div class="skeleton h-32"></div>
    }
  `,
})
export class AddressesPage {
  private readonly account = inject(AccountService);
  private readonly toasts = inject(Toasts);
  protected readonly labels = LABELS;
  protected readonly addresses = rxResource({ stream: () => this.account.addresses() });

  protected readonly adding = signal(false);
  protected readonly attempted = signal(false);
  protected readonly busy = signal(false);
  protected readonly label = signal<string>('Home');
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly areaId = signal<number | null>(null);
  protected readonly line = signal('');
  protected readonly landmark = signal('');
  protected readonly isDefault = signal(false);

  protected readonly errors = computed(() =>
    validateCheckout({
      name: this.name(),
      phone: this.phone(),
      email: '',
      areaId: this.areaId(),
      addressLine: this.line(),
    }),
  );

  constructor() {
    inject(Seo).set('My addresses');
  }

  protected reset(): void {
    this.adding.set(false);
    this.attempted.set(false);
    this.name.set('');
    this.phone.set('');
    this.areaId.set(null);
    this.line.set('');
    this.landmark.set('');
    this.isDefault.set(false);
  }

  protected async save(): Promise<void> {
    this.attempted.set(true);
    if (Object.keys(this.errors()).length) return;
    await this.run(async () => {
      await firstValueFrom(
        this.account.addAddress({
          label: this.label(),
          recipient_name: this.name().trim(),
          phone: normalizePhone(this.phone())!,
          area_id: this.areaId()!,
          address_line: this.line().trim(),
          landmark: this.landmark().trim() || null,
          is_default: this.isDefault(),
        }),
      );
      this.toasts.success('Address saved');
      this.reset();
      this.addresses.reload();
    });
  }

  protected async remove(id: number): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.account.deleteAddress(id));
      this.addresses.reload();
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
