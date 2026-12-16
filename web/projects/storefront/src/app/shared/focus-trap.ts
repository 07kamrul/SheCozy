import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Index to focus after Tab / Shift+Tab inside a trap of `count` items; -1 when there is nothing to focus. */
export function nextFocusIndex(count: number, current: number, backwards: boolean): number {
  if (count <= 0) return -1;
  if (current < 0) return backwards ? count - 1 : 0;
  return (current + (backwards ? count - 1 : 1)) % count;
}

/**
 * Modal focus management: moves focus into the host on creation, keeps Tab / Shift+Tab inside it,
 * and returns focus to the previously focused element when the host is destroyed.
 */
@Directive({
  selector: '[scFocusTrap]',
  host: { tabindex: '-1', '(keydown.tab)': 'onTab($event)', '(keydown.shift.tab)': 'onTab($event)' },
})
export class FocusTrapDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly doc = inject(DOCUMENT);
  private readonly opener = this.doc.activeElement as HTMLElement | null;

  constructor() {
    afterNextRender(() => (this.items()[0] ?? this.host).focus());
    inject(DestroyRef).onDestroy(() => this.opener?.isConnected && this.opener.focus());
  }

  protected onTab(event: Event): void {
    const e = event as KeyboardEvent;
    const items = this.items();
    const current = items.indexOf(this.doc.activeElement as HTMLElement);
    const next = nextFocusIndex(items.length, current, e.shiftKey);
    e.preventDefault();
    if (next >= 0) items[next].focus();
    else this.host.focus();
  }

  private items(): HTMLElement[] {
    return Array.from(this.host.querySelectorAll<HTMLElement>(FOCUSABLE));
  }
}
