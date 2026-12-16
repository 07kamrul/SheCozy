import { ChangeDetectionStrategy, Component, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';

import { PaginationComponent } from '@shecozy/shared/pagination';
import { PAGE_SIZE } from '../../core/admin.services';
import { NewsletterApi } from '../../core/engagement.services';
import { saveBlob } from '../../shared/download';
import { actionRunner } from '../../shared/ui';

const SEARCH_DEBOUNCE_MS = 300;

@Component({
  selector: 'sca-newsletter-page',
  imports: [DatePipe, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-xl font-bold">Newsletter subscribers</h1>
        @if (subscribers.hasValue()) {
          <p class="text-sm text-muted">{{ subscribers.value().meta.total }} subscribers</p>
        }
      </div>
      <div class="flex flex-wrap gap-2">
        <input
          class="input w-64"
          type="search"
          placeholder="Search email…"
          aria-label="Search email"
          [value]="query()"
          (input)="onSearch($any($event.target).value)"
        />
        <button class="btn-outline" [disabled]="busy()" (click)="exportCsv()">
          {{ busy() ? 'Exporting…' : 'Export CSV' }}
        </button>
      </div>
    </div>
    <div class="card overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="text-left text-xs uppercase text-muted">
          <tr>
            <th class="p-3">Email</th>
            <th class="p-3">Subscribed</th>
          </tr>
        </thead>
        <tbody>
          @for (s of subscribers.value()?.items ?? []; track s.id) {
            <tr class="border-t border-line">
              <td class="p-3">{{ s.email }}</td>
              <td class="p-3 text-muted">{{ s.created_at | date: 'd MMM y' }}</td>
            </tr>
          } @empty {
            <tr>
              <td colspan="2" class="p-8 text-center text-muted">
                {{ subscribers.isLoading() ? 'Loading…' : 'No subscribers found.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (subscribers.error()) {
      <p class="field-error mt-2">
        Could not load subscribers.
        <button class="underline" (click)="subscribers.reload()">Retry</button>
      </p>
    }
    @if (subscribers.hasValue()) {
      <sc-pagination
        class="mt-4 block"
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
