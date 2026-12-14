import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const MAX_STARS = 5;

@Component({
  selector: 'sc-stars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="inline-flex items-center gap-1 text-xs text-muted" [attr.aria-label]="label()">
      <span class="relative inline-block leading-none tracking-tight" aria-hidden="true">
        <span class="text-gray-300">★★★★★</span>
        <span
          class="absolute inset-0 overflow-hidden whitespace-nowrap text-amber-400"
          [style.width.%]="percent()"
          >★★★★★</span
        >
      </span>
      @if (count() !== null) {
        <span>({{ count() }})</span>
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
  protected readonly label = computed(() => `Rated ${this.rating().toFixed(1)} out of 5`);
}
