import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  inject,
  signal,
} from '@angular/core';

import { IconComponent } from '../../shared/icon';
import { ClockParts, formatClock } from './home-helpers';

/** The time at the visitor's place, small and quiet beside a heading. */
@Component({
  selector: 'sc-live-clock',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="flex min-h-5 items-center gap-1.5 text-sm tabular-nums text-muted">
      @if (clock(); as c) {
        <sc-icon name="clock" class="size-4" />{{ c.hm }}{{ c.sec }} {{ c.ampm }}
      }
    </span>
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
