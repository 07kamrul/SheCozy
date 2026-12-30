import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  model,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';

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
          @for (d of divisions.value() ?? []; track d.id) {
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
          @for (d of districts.value() ?? []; track d.id) {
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
          @for (a of areas.value() ?? []; track a.id) {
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
    }
  `,
})
export class AreaPickerComponent {
  private readonly locations = inject(LocationService);

  readonly areaId = model<number | null>(null);
  readonly invalid = input(false);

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
    this.areaId.set(toId(raw));
  }
}

function toId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}
