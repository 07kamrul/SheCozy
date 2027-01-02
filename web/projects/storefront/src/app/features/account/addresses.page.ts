import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { Address } from '../../core/api.types';
import { focusAfterRender } from '../../core/focus';
import { NamedPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { Seo } from '../../core/seo';
import { AccountService, AddressInput } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { ADDRESS_KINDS } from '../../shared/address-kinds';
import { AreaPickerComponent } from '../../shared/area-picker';
import { ErrorStateComponent } from '../../shared/state-views';
import { localPhone, normalizePhone, validateCheckout } from '../checkout/checkout.logic';
import { ADDRESSES_TEXT } from './addresses.text';

const LABELS = Object.keys(ADDRESS_KINDS);

@Component({
  selector: 'sc-addresses-page',
  imports: [AreaPickerComponent, ErrorStateComponent, NamedPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 class="page-title">{{ text.title | t }}</h1>
      @if (!adding()) {
        <button #addButton class="btn-primary" (click)="openForm()">{{ text.add | t }}</button>
      }
    </div>

    @if (adding()) {
      <form
        class="card mb-6 max-w-3xl space-y-4 p-5 sm:p-6"
        novalidate
        (submit)="$event.preventDefault(); save()"
      >
        <h2 #formHeading class="text-2xl outline-none" tabindex="-1">
          {{ (editing() ? text.editTitle : text.addTitle) | t }}
        </h2>
        <div class="flex gap-2" role="group" [attr.aria-label]="text.kind | t">
          @for (l of labels; track l) {
            <button
              type="button"
              class="chip"
              [class]="label() === l ? 'border-brand-500 bg-brand-100' : ''"
              [attr.aria-pressed]="label() === l"
              (click)="label.set(l)"
            >
              {{ l | named: kinds }}
            </button>
          }
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block"
            ><span class="label">{{ text.name | t }}</span>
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
            ><span class="label">{{ text.phone | t }}</span>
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
        @if (editing() && !isChangingArea()) {
          <p class="text-sm">
            {{ text.areaStays | t }}
            <button
              type="button"
              class="min-h-8 font-bold text-brand-500 underline underline-offset-4"
              (click)="changeArea()"
            >
              {{ text.changeArea | t }}
            </button>
          </p>
        } @else {
          <sc-area-picker [(areaId)]="areaId" [invalid]="attempted()" />
        }
        <label class="block"
          ><span class="label">{{ text.address | t }}</span>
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
          ><span class="label">{{ text.landmark | t }}</span>
          <input
            class="input"
            maxlength="120"
            [value]="landmark()"
            (input)="landmark.set($any($event.target).value)"
        /></label>
        <label class="flex items-center gap-2 text-sm"
          ><input
            type="checkbox"
            class="size-4 accent-brand-500"
            [checked]="isDefault()"
            (change)="isDefault.set($any($event.target).checked)"
          />
          {{ text.makeDefault | t }}</label
        >
        <div class="flex gap-2">
          <button class="btn-primary" [disabled]="busy()">{{ text.save | t }}</button>
          <button type="button" class="btn-quiet" [disabled]="busy()" (click)="reset()">
            {{ text.cancel | t }}
          </button>
        </div>
      </form>
    }

    @if (addresses.error()) {
      <sc-error [message]="text.failed" (retry)="addresses.reload()" />
    } @else if (addresses.hasValue()) {
      @if (addresses.value().length === 0 && !adding()) {
        <p class="text-sm text-muted">{{ text.none | t }}</p>
      }
      <ul class="grid gap-4 md:grid-cols-2">
        @for (a of addresses.value(); track a.id) {
          <li
            class="flex flex-col rounded-card border p-5 text-sm"
            [class]="
              a.is_default ? 'border-brand-500 bg-brand-100 ring-1 ring-brand-500' : 'border-line'
            "
          >
            <p>
              <span
                class="badge"
                [class]="a.is_default ? 'bg-brand-200 text-brand-700' : 'bg-brand-100 text-plum'"
                >{{ a.is_default ? (text.default | t) + ' · ' : ''
                }}{{ a.label | named: kinds }}</span
              >
            </p>
            <p class="mt-2 text-base font-bold">{{ a.recipient_name }}</p>
            <p class="mt-1 text-muted">
              {{ a.address_line
              }}{{ a.landmark ? ', ' + (text.near | t: { place: a.landmark }) : '' }}
            </p>
            <p class="text-muted">{{ text.phoneOf | t: { phone: a.phone } }}</p>
            <div class="mt-auto flex flex-wrap items-center gap-2 pt-4">
              @if (!a.is_default) {
                <button
                  type="button"
                  class="btn-outline px-4 text-xs"
                  [disabled]="busy()"
                  (click)="makeDefault(a)"
                >
                  {{ text.setDefault | t }}
                </button>
              }
              <button
                type="button"
                class="btn-quiet px-4 text-xs"
                [disabled]="busy()"
                (click)="edit(a)"
              >
                {{ text.edit | t }}
              </button>
              <button
                type="button"
                class="btn px-4 text-xs text-error hover:bg-error-soft"
                [disabled]="busy()"
                (click)="remove(a.id)"
              >
                {{ text.remove | t }}
              </button>
            </div>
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
  private readonly i18n = inject(I18nStore);
  private readonly view = inject(DOCUMENT).defaultView;
  private readonly injector = inject(Injector);
  private readonly addButton = viewChild<ElementRef<HTMLElement>>('addButton');
  private readonly formHeading = viewChild<ElementRef<HTMLElement>>('formHeading');
  private readonly areaPicker = viewChild<AreaPickerComponent, ElementRef<HTMLElement>>(
    AreaPickerComponent,
    { read: ElementRef },
  );
  protected readonly text = ADDRESSES_TEXT;
  protected readonly kinds = ADDRESS_KINDS;
  protected readonly labels = LABELS;
  protected readonly addresses = rxResource({ stream: () => this.account.addresses() });

  protected readonly adding = signal(false);
  /** The saved address in the form, or null for a new one. */
  protected readonly editing = signal<Address | null>(null);
  protected readonly isChangingArea = signal(false);
  protected readonly attempted = signal(false);
  protected readonly busy = signal(false);
  protected readonly label = signal(LABELS[0]);
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly areaId = signal<number | null>(null);
  protected readonly line = signal('');
  protected readonly landmark = signal('');
  protected readonly isDefault = signal(false);

  protected readonly errors = computed(() =>
    validateCheckout(
      {
        name: this.name(),
        phone: this.phone(),
        email: '',
        areaId: this.areaId(),
        addressLine: this.line(),
      },
      (en, bn) => this.i18n.pick(en, bn),
    ),
  );

  constructor() {
    inject(Seo).set(ADDRESSES_TEXT.pageTitle);
  }

  protected openForm(): void {
    this.adding.set(true);
    focusAfterRender(this.formHeading, this.injector, { preventScroll: true });
  }

  protected reset(): void {
    this.adding.set(false);
    this.editing.set(null);
    this.isChangingArea.set(false);
    this.label.set(LABELS[0]);
    this.attempted.set(false);
    this.name.set('');
    this.phone.set('');
    this.areaId.set(null);
    this.line.set('');
    this.landmark.set('');
    this.isDefault.set(false);
    focusAfterRender(this.addButton, this.injector);
  }

  protected changeArea(): void {
    this.isChangingArea.set(true);
    this.areaId.set(null);
    focusAfterRender(() => this.firstAreaChoice(), this.injector);
  }

  private firstAreaChoice(): ElementRef<HTMLElement> | undefined {
    const choice = this.areaPicker()?.nativeElement.querySelector('select');
    return choice ? new ElementRef<HTMLElement>(choice) : undefined;
  }

  protected async save(): Promise<void> {
    this.attempted.set(true);
    if (Object.keys(this.errors()).length) return;
    await this.run(async () => {
      const input: AddressInput = {
        label: this.label(),
        recipient_name: this.name().trim(),
        phone: normalizePhone(this.phone())!,
        area_id: this.areaId()!,
        address_line: this.line().trim(),
        landmark: this.landmark().trim() || null,
        is_default: this.isDefault(),
      };
      const saved = this.editing();
      await firstValueFrom(
        saved ? this.account.updateAddress(saved.id, input) : this.account.addAddress(input),
      );
      this.toasts.success(ADDRESSES_TEXT.saved);
      this.reset();
      this.addresses.reload();
    });
  }

  protected edit(address: Address): void {
    this.editing.set(address);
    this.isChangingArea.set(false);
    this.openForm();
    this.attempted.set(false);
    this.label.set(address.label);
    this.name.set(address.recipient_name);
    this.phone.set(localPhone(address.phone));
    this.areaId.set(address.area_id);
    this.line.set(address.address_line);
    this.landmark.set(address.landmark ?? '');
    this.isDefault.set(address.is_default);
    this.view?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected async makeDefault({ id, ...address }: Address): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.account.updateAddress(id, { ...address, is_default: true }));
      if (this.editing()?.id === id) this.reset();
      else this.isDefault.set(false); // or saving the open form would take it back
      this.addresses.reload();
    });
  }

  protected async remove(id: number): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.account.deleteAddress(id));
      if (this.editing()?.id === id) this.reset();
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
