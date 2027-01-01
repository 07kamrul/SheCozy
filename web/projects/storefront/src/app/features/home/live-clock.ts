import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';

import { ClockParts, formatClock } from './home-helpers';

/** Understated editorial live time pill beside Curated Categories. */
@Component({
  selector: 'sc-live-clock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (clock(); as c) {
      <div
        class="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-brand-50 px-3.5 py-1 font-mono tabular-nums select-none"
        aria-label="Current local time"
      >
        <span class="size-1.5 rounded-full bg-brand-500" aria-hidden="true"></span>
        <span class="text-sm font-semibold leading-none tracking-tight text-plum">{{ c.hm }}</span>
        <span class="text-[11px] font-semibold text-brand-500">:{{ c.sec }}</span>
        <span class="text-[10px] font-bold uppercase tracking-wider text-muted">{{ c.ampm }}</span>
      </div>
    }
  `,
})
export class LiveClockComponent {
  protected readonly clock = signal<ClockParts | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.clock.set(formatClock(new Date()));
      const id = setInterval(() => this.clock.set(formatClock(new Date())), 1000);
      destroyRef.onDestroy(() => clearInterval(id));
    });
  }
}
