import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, afterNextRender, inject, output } from '@angular/core';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

/**
 * Keyboard behaviour of a pop-up: focus moves into it, stays inside while it is open and then goes back to
 * where it was. Escape asks to close it: `<div role="dialog" aria-modal="true" (scDialog)="close()">`.
 */
@Directive({
  selector: '[scDialog]',
  host: {
    tabindex: '-1',
    '[style.outline]': '"none"',
    '(keydown.escape)': 'scDialog.emit()',
    '(keydown.tab)': 'keepInside($event, false)',
    '(keydown.shift.tab)': 'keepInside($event, true)',
  },
})
export class DialogDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly doc = inject(DOCUMENT);
  /** The shopper pressed Escape. */
  readonly scDialog = output<void>();

  constructor() {
    const openedFrom = this.doc.activeElement as HTMLElement | null;
    afterNextRender(() => {
      if (!this.host.contains(this.doc.activeElement)) this.host.focus({ preventScroll: true });
    });
    inject(DestroyRef).onDestroy(() => openedFrom?.focus?.({ preventScroll: true }));
  }

  protected keepInside(event: Event, backwards: boolean): void {
    const items = [...this.host.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (item) => item.tabIndex >= 0,
    );
    if (!items.length) return event.preventDefault();
    const active = this.doc.activeElement;
    const [edge, next] = backwards
      ? [items[0], items[items.length - 1]]
      : [items[items.length - 1], items[0]];
    if (active !== edge && !(backwards && active === this.host)) return;
    event.preventDefault();
    next.focus();
  }
}
