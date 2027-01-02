import {
  ChangeDetectionStrategy,
  Component,
  Resource,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';

import { Area } from '../core/api.types';
import { I18nStore } from '../core/i18n.store';
import { LocationService } from '../core/services';

type Place = Pick<Area, 'name_en' | 'name_bn'>;

const BANGLA_ORDER = new Intl.Collator('bn');

/** Division → district → area cascade. Emits the chosen area id via two-way `areaId`. */
@Component({
  selector: 'sc-area-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="grid gap-3 sm:grid-cols-3">
      <label class="block">
        <span class="label">{{ i18n.pick('Division *', 'বিভাগ *') }}</span>
        <select class="input" (change)="pickDivision($any($event.target).value)">
          <option value="">{{ i18n.pick('Select division', 'বিভাগ বাছুন') }}</option>
          @for (d of listed(divisions); track d.id) {
            <option [value]="d.id" [selected]="d.id === divisionId()">
              {{ i18n.pick(d.name_en, d.name_bn) }}
            </option>
          }
        </select>
      </label>
      <label class="block">
        <span class="label">{{ i18n.pick('District *', 'জেলা *') }}</span>
        <select
          class="input"
          [disabled]="!divisionId()"
          (change)="pickDistrict($any($event.target).value)"
        >
          <option value="">
            {{
              districts.isLoading()
                ? i18n.pick('Loading…', 'লোড হচ্ছে…')
                : i18n.pick('Select district', 'জেলা বাছুন')
            }}
          </option>
          @for (d of listed(districts); track d.id) {
            <option [value]="d.id" [selected]="d.id === districtId()">
              {{ i18n.pick(d.name_en, d.name_bn) }}
            </option>
          }
        </select>
      </label>
      <label class="block">
        <span class="label">{{ i18n.pick('Area / Thana *', 'এলাকা / থানা *') }}</span>
        <select
          class="input"
          [disabled]="!districtId()"
          (change)="pickArea($any($event.target).value)"
        >
          <option value="">
            {{
              areas.isLoading()
                ? i18n.pick('Loading…', 'লোড হচ্ছে…')
                : i18n.pick('Select area', 'এলাকা বাছুন')
            }}
          </option>
          @for (a of listed(areas); track a.id) {
            <option [value]="a.id" [selected]="a.id === areaId()">
              {{ i18n.pick(a.name_en, a.name_bn) }}
            </option>
          }
        </select>
      </label>
    </div>
    @if (invalid() && !areaId()) {
      <p class="field-error mt-1" role="alert">
        {{
          i18n.pick(
            'Please choose your division, district and area.',
            'বিভাগ, জেলা ও এলাকা বেছে নিন।'
          )
        }}
      </p>
    }
    @if (divisions.error() || districts.error() || areas.error()) {
      <p class="field-error mt-1" role="alert">
        {{
          i18n.pick(
            'Could not load locations. Please check your connection and try again.',
            'এলাকার তালিকা আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।'
          )
        }}
      </p>
      <button
        type="button"
        class="min-h-8 text-sm font-bold text-brand-500 underline underline-offset-4"
        (click)="retry()"
      >
        {{ i18n.pick('Try again', 'আবার চেষ্টা করুন') }}
      </button>
    }
  `,
})
export class AreaPickerComponent {
  private readonly locations = inject(LocationService);
  protected readonly i18n = inject(I18nStore);

  readonly areaId = model<number | null>(null);
  readonly invalid = input(false);
  /** The area the shopper chose, for a page that needs more than its id. */
  readonly picked = output<Area>();

  protected readonly divisionId = signal<number | null>(null);
  protected readonly districtId = linkedSignal<number | null>(() => (this.divisionId(), null));

  protected readonly divisions = rxResource({ stream: () => this.locations.divisions() });
  protected readonly districts = rxResource({
    params: () => this.divisionId(),
    stream: ({ params }) => (params ? this.locations.districts(params) : of([])),
  });
  protected readonly areas = rxResource({
    params: () => this.districtId(),
    stream: ({ params }) => (params ? this.locations.areas(params) : of([])),
  });
  protected pickDivision(raw: string): void {
    this.divisionId.set(toId(raw));
    this.areaId.set(null);
  }

  protected pickDistrict(raw: string): void {
    this.districtId.set(toId(raw));
    this.areaId.set(null);
  }

  protected pickArea(raw: string): void {
    const id = toId(raw);
    this.areaId.set(id);
    const area = loaded(this.areas).find((a) => a.id === id);
    if (area) this.picked.emit(area);
  }

  /** The API sorts the places by their English names. */
  protected listed<T extends Place>(list: Resource<T[] | undefined>): T[] {
    const places = loaded(list);
    return this.i18n.locale() === 'bn' ? [...places].sort(byBanglaName) : places;
  }

  /** Loads only what failed, so the choices made so far stay. */
  protected retry(): void {
    for (const list of [this.divisions, this.districts, this.areas]) {
      if (list.error()) list.reload();
    }
  }
}

/** The choice for a shopper whose own area is not listed. It stays at the end. */
const isOther = ({ name_en }: Place): boolean => name_en === 'Other area';

function byBanglaName(a: Place, b: Place): number {
  return Number(isOther(a)) - Number(isOther(b)) || BANGLA_ORDER.compare(a.name_bn, b.name_bn);
}

/** The places in a list, or none while they are not there: reading a list that failed throws. */
function loaded<T>(list: Resource<T[] | undefined>): T[] {
  return list.hasValue() ? list.value() : [];
}

function toId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}
