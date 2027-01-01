import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';

import { ClockParts, formatClock } from './home-helpers';

/** LED-style digital clock beside Top Categories matching #brashop-led-clock on brashopbd.com. */
@Component({
  selector: 'sc-live-clock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (clock(); as c) {
      <div
        class="inline-flex items-center gap-1 font-mono tabular-nums select-none"
        aria-label="Current local time"
      >
        <span class="text-[22px] font-bold leading-none tracking-tight text-bs-pink">{{
          c.hm
        }}</span>
        <span class="flex flex-col leading-none">
          <span class="text-[9px] font-bold text-[#231f20]">{{ c.ampm }}</span>
          <span class="text-[11px] font-bold text-bs-pink">{{ c.sec }}</span>
        </span>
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
