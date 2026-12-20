import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  inject,
  signal,
} from '@angular/core';

import { ClockParts, formatClock } from './home-helpers';

/** Live digital clock shown opposite "Top Categories" on the homepage (reference parity). */
@Component({
  selector: 'sc-live-clock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (clock(); as c) {
      <div
        class="inline-flex items-baseline gap-1 font-mono font-bold tabular-nums text-brand-500"
        aria-label="Current local time"
      >
        <span class="text-xl tracking-wider sm:text-2xl">{{ c.hm }}</span>
        <span class="flex flex-col text-[10px] leading-tight">
          <span class="text-ink">{{ c.ampm }}</span>
          <span>{{ c.sec }}</span>
        </span>
      </div>
    }
  `,
})
export class LiveClockComponent {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly clock = signal<ClockParts | null>(null);

  constructor() {
    if (!this.isBrowser) return;
    this.clock.set(formatClock(new Date()));
    const id = setInterval(() => this.clock.set(formatClock(new Date())), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }
}
