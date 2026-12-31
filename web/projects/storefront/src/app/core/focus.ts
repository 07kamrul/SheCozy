import { DestroyRef, ElementRef, Injector, afterNextRender } from '@angular/core';

/**
 * Moves the keyboard focus to something that the next drawing of the page brings, such as a form that opens.
 * Otherwise the focus is lost together with the button or form that disappeared.
 * Does nothing once the page is gone, e.g. when an answer arrives after the shopper went on.
 */
export function focusAfterRender(
  target: () => ElementRef<HTMLElement> | undefined,
  injector: Injector,
  options?: FocusOptions,
): void {
  if (injector.get(DestroyRef).destroyed) return;
  afterNextRender(() => target()?.nativeElement.focus(options), { injector });
}
