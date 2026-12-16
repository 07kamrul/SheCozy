import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { SearchIndexApi } from '../../core/engagement.services';
import { actionRunner } from '../../shared/ui';

@Component({
  selector: 'sca-search-index-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-4 text-xl font-bold">Search index</h1>
    <section class="card max-w-xl space-y-3 p-4">
      <h2 class="font-bold">Image search index</h2>
      <p class="text-sm text-muted">
        Re-computes the image embeddings used by “search by photo”. Run it after bulk image
        imports or if image search results look stale. Work is queued in the background and can
        take a few minutes.
      </p>
      <button class="btn-primary" [disabled]="busy()" (click)="rebuild()">
        {{ busy() ? 'Queuing…' : 'Rebuild image search index' }}
      </button>
      @if (queued() !== null) {
        <p class="rounded bg-green-50 p-2 text-sm text-green-800" role="status">
          Queued {{ queued() }} product{{ queued() === 1 ? '' : 's' }} for re-indexing at
          {{ queuedAt() }}.
        </p>
      }
    </section>
  `,
})
export class SearchIndexPage {
  private readonly api = inject(SearchIndexApi);
  private readonly runner = actionRunner();

  protected readonly busy = this.runner.busy;
  protected readonly queued = signal<number | null>(null);
  protected readonly queuedAt = signal('');

  protected async rebuild(): Promise<void> {
    if (!confirm('Rebuild the image search index for all products?')) return;
    await this.runner.run(async () => {
      const result = await firstValueFrom(this.api.reindex());
      this.queued.set(result.queued);
      this.queuedAt.set(new Date().toLocaleTimeString());
    }, 'Re-index queued');
  }
}
