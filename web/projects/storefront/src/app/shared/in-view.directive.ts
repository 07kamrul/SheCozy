import {
  DestroyRef,
  Directive,
  ElementRef,
  PLATFORM_ID,
  afterNextRender,
  inject,
  output,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/** Emits true/false as the host element enters/leaves the viewport. Browser-only, SSR-safe. */
@Directive({ selector: '[scInView]' })
export class InViewDirective {
  readonly scInView = output<boolean>();

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof IntersectionObserver === 'undefined') return;
      const observer = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (entry) this.scInView.emit(entry.isIntersecting);
      });
      observer.observe(host.nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
