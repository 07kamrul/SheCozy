import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';

import { I18nStore } from '../../core/i18n.store';
import { formatClock } from './home-helpers';

/** Understated editorial live time pill beside Curated Categories. */
@Component({
  selector: 'sc-live-clock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (clock(); as c) {
      <div
        class="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-brand-50 px-3.5 py-1 font-mono tabular-nums select-none"
        role="group"
        [attr.aria-label]="i18n.pick('Current local time', 'এখনকার সময়')"
      >
        <span class="order-first size-1.5 rounded-full bg-brand-500" aria-hidden="true"></span>
        <span class="text-sm font-semibold leading-none tracking-tight text-plum">{{ c.hm }}</span>
        <span class="text-[11px] font-semibold text-brand-500">{{ c.sec }}</span>
        <!-- Bangla names the part of the day before the time. -->
        <span
          class="text-[10px] font-bold uppercase tracking-wider text-muted"
          [class.order-first]="i18n.locale() === 'bn'"
          >{{ c.ampm }}</span
        >
      </div>
    }
  `,
})
export class LiveClockComponent {
  protected readonly i18n = inject(I18nStore);
  private readonly now = signal<Date | null>(null);
  protected readonly clock = computed(() => {
    const now = this.now();
    return now && formatClock(now, this.i18n.locale());
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.now.set(new Date());
      const id = setInterval(() => this.now.set(new Date()), 1000);
      destroyRef.onDestroy(() => clearInterval(id));
    });
  }
}
