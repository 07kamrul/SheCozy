import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { NumPipe } from '../core/format';
import { TPipe } from '../core/t.pipe';

const MAX_STARS = 5;

@Component({
  selector: 'sc-stars',
  imports: [NumPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `
    @let many = count();
    <span class="inline-flex items-center gap-1 text-xs text-muted">
      <span class="sr-only">{{ 'card.rated' | t: { rating: rating().toFixed(1) | num } }}</span>
      <span class="relative inline-block text-sm leading-none tracking-tight" aria-hidden="true">
        <span class="text-gray-300">★★★★★</span>
        <span
          class="absolute inset-0 overflow-hidden whitespace-nowrap text-brand-400"
          [style.width.%]="percent()"
          >★★★★★</span
        >
      </span>
      @if (many !== null) {
        <span>({{ many | num }})</span>
      }
    </span>
  `,
})
export class StarsComponent {
  readonly rating = input(0);
  readonly count = input<number | null>(null);
  protected readonly percent = computed(
    () => Math.max(0, Math.min(MAX_STARS, this.rating())) * (100 / MAX_STARS),
  );
}
