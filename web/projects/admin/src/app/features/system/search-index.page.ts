import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { SearchIndexApi } from '../../core/engagement.services';
import { IconComponent } from '../../shared/icon';
import { actionRunner } from '../../shared/ui';

@Component({
  selector: 'sca-search-index-page',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5">
      <h1 class="text-2xl font-bold tracking-tight text-ink">Search index</h1>
      <p class="mt-0.5 text-sm text-muted">
        Maintain visual-search embeddings used by storefront “search by photo”.
      </p>
    </div>

    <section class="card max-w-xl space-y-4 p-6">
      <div class="flex items-start gap-3.5">
        <span
          class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-100/80 text-brand-500"
        >
          <sca-icon name="search-index" [size]="20" />
        </span>
        <div>
          <h2 class="text-base font-bold text-ink">Image search index</h2>
          <p class="mt-1 text-sm leading-relaxed text-muted">
            Re-computes image embeddings used by “search by photo”. Run this after bulk catalog
            imports or when visual search results appear stale. Indexing runs asynchronously in the
            background.
          </p>
        </div>
      </div>

      <div>
        <button type="button" class="btn-primary" [disabled]="busy()" (click)="rebuild()">
          {{ busy() ? 'Queuing…' : 'Rebuild image search index' }}
        </button>
      </div>

      @if (queued() !== null) {
        <div
          class="flex items-center gap-2 rounded-xl border border-success/30 bg-success-soft/60 px-4 py-3 text-sm text-[#166534]"
          role="status"
        >
          <sca-icon name="check" [size]="16" />
          <span>
            Queued <b>{{ queued() }}</b> product{{ queued() === 1 ? '' : 's' }} for re-indexing at
            {{ queuedAt() }}.
          </span>
        </div>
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
