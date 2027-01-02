import { ChangeDetectionStrategy, Component, DOCUMENT, inject } from '@angular/core';

import { TPipe } from '../core/t.pipe';

/** First stop of the keyboard: jumps past the header to the page's own content. */
@Component({
  selector: 'sc-skip-link',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a
      href="#main"
      class="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[70] focus:rounded-full focus:bg-white focus:px-4 focus:py-2"
      (click)="skip($event)"
      >{{ 'common.skip' | t }}</a
    >
  `,
})
export class SkipLinkComponent {
  private readonly document = inject(DOCUMENT);

  /** With <base href="/">, following href="#main" would load the home page. */
  protected skip(event: Event): void {
    event.preventDefault();
    const main = this.document.getElementById('main');
    main?.focus({ preventScroll: true });
    main?.scrollIntoView?.();
  }
}
