import { ChangeDetectionStrategy, Component, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';

import { PaginationComponent } from '@shecozy/shared/pagination';
import { PAGE_SIZE } from '../../core/admin.services';
import { NewsletterApi } from '../../core/engagement.services';
import { saveBlob } from '../../shared/download';
import { IconComponent } from '../../shared/icon';
import { actionRunner } from '../../shared/ui';

const SEARCH_DEBOUNCE_MS = 300;

@Component({
  selector: 'sca-newsletter-page',
  imports: [DatePipe, PaginationComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2.5">
        <h1 class="text-2xl font-bold tracking-tight text-ink">Newsletter subscribers</h1>
        @if (subscribers.hasValue()) {
          <span class="badge bg-surface-container text-muted tabular-nums">
            {{ subscribers.value().meta.total }} subscribers
          </span>
        }
      </div>
      <div class="flex flex-wrap items-center gap-2.5">
        <input
          class="input w-full sm:w-64"
          type="search"
          placeholder="Search email…"
          aria-label="Search email"
          [value]="query()"
          (input)="onSearch($any($event.target).value)"
        />
        <button
          type="button"
          class="btn-outline py-2 text-xs text-ink sm:text-sm"
          [disabled]="busy()"
          (click)="exportCsv()"
        >
          <sca-icon name="download" [size]="15" />
          <span>{{ busy() ? 'Exporting…' : 'Export CSV' }}</span>
        </button>
      </div>
    </div>

    <div class="card overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full">
          <thead>
            <tr>
              <th class="th-sc">Email</th>
              <th class="th-sc">Subscribed</th>
            </tr>
          </thead>
          <tbody>
            @if (subscribers.isLoading() && !subscribers.hasValue()) {
              @for (i of [1, 2, 3, 4]; track i) {
                <tr>
                  <td class="td-sc" colspan="2"><div class="skeleton h-6"></div></td>
                </tr>
              }
            }
            @for (s of subscribers.value()?.items ?? []; track s.id) {
              <tr class="transition hover:bg-surface-low/65">
                <td class="td-sc font-medium text-ink">{{ s.email }}</td>
                <td class="td-sc text-muted">{{ s.created_at | date: 'd MMM y' }}</td>
              </tr>
            } @empty {
              @if (!subscribers.isLoading()) {
                <tr>
                  <td colspan="2" class="td-sc py-12 text-center text-muted">
                    No subscribers found.
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    </div>

    @if (subscribers.error()) {
      <p class="field-error mt-3">
        Could not load subscribers.
        <button type="button" class="underline" (click)="subscribers.reload()">Retry</button>
      </p>
    }
    @if (subscribers.hasValue()) {
      <sc-pagination
        class="mt-5 block"
        [page]="page()"
        [total]="subscribers.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }
  `,
})
export class NewsletterPage {
  private readonly api = inject(NewsletterApi);
  private readonly runner = actionRunner();
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly pageSize = PAGE_SIZE;
  protected readonly busy = this.runner.busy;
  protected readonly query = signal('');
  private readonly search = signal('');
  protected readonly page = linkedSignal(() => (this.search(), 1));
  protected readonly subscribers = rxResource({
    params: () => ({ q: this.search() || null, page: this.page() }),
    stream: ({ params }) => this.api.list(params),
  });

  protected onSearch(value: string): void {
    this.query.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.search.set(value.trim()), SEARCH_DEBOUNCE_MS);
  }

  protected async exportCsv(): Promise<void> {
    await this.runner.run(async () => {
      const file = await firstValueFrom(this.api.exportCsv());
      saveBlob(file.blob, file.filename);
    }, 'Export downloaded');
  }
}
