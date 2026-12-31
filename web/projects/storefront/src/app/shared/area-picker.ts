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
import { LocationService } from '../core/services';

/** Division → district → area cascade. Emits the chosen area id via two-way `areaId`. */
@Component({
  selector: 'sc-area-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="grid gap-3 sm:grid-cols-3">
      <label class="block">
        <span class="label">Division *</span>
        <select class="input" (change)="pickDivision($any($event.target).value)">
          <option value="">Select division</option>
          @for (d of loaded(divisions); track d.id) {
            <option [value]="d.id" [selected]="d.id === divisionId()">{{ d.name_en }}</option>
          }
        </select>
      </label>
      <label class="block">
        <span class="label">District *</span>
        <select
          class="input"
          [disabled]="!divisionId()"
          (change)="pickDistrict($any($event.target).value)"
        >
          <option value="">{{ districts.isLoading() ? 'Loading…' : 'Select district' }}</option>
          @for (d of loaded(districts); track d.id) {
            <option [value]="d.id" [selected]="d.id === districtId()">{{ d.name_en }}</option>
          }
        </select>
      </label>
      <label class="block">
        <span class="label">Area / Thana *</span>
        <select
          class="input"
          [disabled]="!districtId()"
          (change)="pickArea($any($event.target).value)"
        >
          <option value="">{{ areas.isLoading() ? 'Loading…' : 'Select area' }}</option>
          @for (a of loaded(areas); track a.id) {
            <option [value]="a.id" [selected]="a.id === areaId()">{{ a.name_en }}</option>
          }
        </select>
      </label>
    </div>
    @if (invalid() && !areaId()) {
      <p class="field-error mt-1" role="alert">Please choose your division, district and area.</p>
    }
    @if (divisions.error() || districts.error() || areas.error()) {
      <p class="field-error mt-1" role="alert">
        Could not load locations. Please check your connection and try again.
      </p>
      <button
        type="button"
        class="min-h-8 text-sm font-bold text-brand-500 underline underline-offset-4"
        (click)="retry()"
      >
        Try again
      </button>
    }
  `,
})
export class AreaPickerComponent {
  private readonly locations = inject(LocationService);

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
  protected readonly loaded = loaded;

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

  /** Loads only what failed, so the choices made so far stay. */
  protected retry(): void {
    for (const list of [this.divisions, this.districts, this.areas]) {
      if (list.error()) list.reload();
    }
  }
}

/** The places in a list, or none while they are not there: reading a list that failed throws. */
function loaded<T>(list: Resource<T[] | undefined>): T[] {
  return list.hasValue() ? list.value() : [];
}

function toId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}
