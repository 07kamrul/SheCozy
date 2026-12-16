import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';

import { PaginationComponent } from '@shecozy/shared/pagination';
import { PAGE_SIZE } from '../../core/admin.services';
import { AuditApi } from '../../core/engagement.services';
import { AuditLogEntry } from '../../core/engagement.types';
import {
  AuditFilters,
  DiffRow,
  EMPTY_AUDIT_FILTERS,
  auditDiff,
  toAuditQuery,
  withinDateRange,
} from './audit-log.logic';

type TextFilter = Exclude<keyof AuditFilters, 'date_from' | 'date_to'>;

@Component({
  selector: 'sca-audit-log-page',
  imports: [DatePipe, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-4 text-xl font-bold">Audit log</h1>
    <form
      class="card mb-4 grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6"
      (submit)="$event.preventDefault(); apply()"
    >
      @for (f of textFilters; track f.key) {
        <label class="block">
          <span class="label">{{ f.label }}</span>
          <input
            class="input"
            [placeholder]="f.placeholder"
            [value]="draft()[f.key]"
            (input)="patch(f.key, $any($event.target).value)"
          />
        </label>
      }
      <label class="block">
        <span class="label">From</span>
        <input
          class="input"
          type="date"
          [value]="draft().date_from"
          (input)="patch('date_from', $any($event.target).value)"
        />
      </label>
      <label class="block">
        <span class="label">To</span>
        <input
          class="input"
          type="date"
          [value]="draft().date_to"
          (input)="patch('date_to', $any($event.target).value)"
        />
      </label>
      <div class="flex items-end gap-2 sm:col-span-3 lg:col-span-6">
        <button type="submit" class="btn-primary py-1.5">Apply filters</button>
        <button type="button" class="btn-outline py-1.5" (click)="clear()">Clear</button>
      </div>
    </form>
    <div class="card divide-y divide-line">
      @for (e of entries(); track e.id) {
        <div class="p-3 text-sm">
          <button
            class="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-left"
            [attr.aria-expanded]="openId() === e.id"
            (click)="toggle(e.id)"
          >
            <span class="w-36 text-xs text-muted">{{ e.created_at | date: 'd MMM y, HH:mm' }}</span>
            <span class="font-mono font-semibold">{{ e.action }}</span>
            <span class="text-muted">{{ e.entity_type }}#{{ e.entity_id ?? '—' }}</span>
            <span class="ml-auto text-xs text-muted">
              {{ e.actor_id ? 'Staff #' + e.actor_id : 'System' }}
            </span>
          </button>
          @if (openId() === e.id) {
            @if (e.note) {
              <p class="mt-2 text-xs"><b>Note:</b> {{ e.note }}</p>
            }
            <table class="mt-2 w-full table-fixed text-xs">
              <thead class="text-left text-muted">
                <tr>
                  <th class="w-40 p-1">Field</th>
                  <th class="p-1">Before</th>
                  <th class="p-1">After</th>
                </tr>
              </thead>
              <tbody class="font-mono">
                @for (row of diff(e); track row.key) {
                  <tr [class.bg-amber-50]="row.changed">
                    <td class="p-1 align-top font-sans font-semibold">{{ row.key }}</td>
                    <td class="break-all p-1 align-top" [class.text-red-700]="row.changed">
                      {{ row.before }}
                    </td>
                    <td class="break-all p-1 align-top" [class.text-green-700]="row.changed">
                      {{ row.after }}
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="3" class="p-1 font-sans text-muted">No field snapshot recorded.</td>
                  </tr>
                }
              </tbody>
            </table>
          }
        </div>
      } @empty {
        <p class="p-8 text-center text-sm text-muted">
          {{ logs.isLoading() ? 'Loading…' : 'No audit entries match these filters.' }}
        </p>
      }
    </div>
    @if (logs.error()) {
      <p class="field-error mt-2">
        Could not load the audit log.
        <button class="underline" (click)="logs.reload()">Retry</button>
      </p>
    }
    @if (logs.hasValue()) {
      <sc-pagination
        class="mt-4 block"
        [page]="page()"
        [total]="logs.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }
  `,
})
export class AuditLogPage {
  private readonly api = inject(AuditApi);

  protected readonly pageSize = PAGE_SIZE;
  protected readonly textFilters: readonly { key: TextFilter; label: string; placeholder: string }[] = [
    { key: 'actor_id', label: 'Staff ID', placeholder: 'e.g. 3' },
    { key: 'entity_type', label: 'Entity', placeholder: 'e.g. orders' },
    { key: 'entity_id', label: 'Entity ID', placeholder: 'e.g. SC-1042' },
    { key: 'action', label: 'Action', placeholder: 'e.g. order.status' },
  ];
  protected readonly draft = signal<AuditFilters>(EMPTY_AUDIT_FILTERS);
  protected readonly filters = signal<AuditFilters>(EMPTY_AUDIT_FILTERS);
  protected readonly page = linkedSignal(() => (this.filters(), 1));
  protected readonly openId = signal<number | null>(null);
  protected readonly logs = rxResource({
    params: () => toAuditQuery(this.filters(), this.page()),
    stream: ({ params }) => this.api.list(params),
  });
  /** Date range is also applied here in case the API ignores date_from/date_to. */
  protected readonly entries = computed(() => {
    const { date_from, date_to } = this.filters();
    return (this.logs.value()?.items ?? []).filter((e) =>
      withinDateRange(e.created_at, date_from, date_to),
    );
  });

  protected patch(key: keyof AuditFilters, value: string): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }

  protected apply(): void {
    this.filters.set(this.draft());
  }

  protected clear(): void {
    this.draft.set(EMPTY_AUDIT_FILTERS);
    this.filters.set(EMPTY_AUDIT_FILTERS);
  }

  protected toggle(id: number): void {
    this.openId.update((current) => (current === id ? null : id));
  }

  protected diff(e: AuditLogEntry): DiffRow[] {
    return auditDiff(e.before, e.after);
  }
}
