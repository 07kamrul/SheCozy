import { ElementRef, Injector, afterNextRender } from '@angular/core';

/**
 * Moves the keyboard focus to something that the next drawing of the page brings, such as a form that opens.
 * Otherwise the focus is lost together with the button or form that disappeared.
 */
export function focusAfterRender(
  target: () => ElementRef<HTMLElement> | undefined,
  injector: Injector,
  options?: FocusOptions,
): void {
  afterNextRender(() => target()?.nativeElement.focus(options), { injector });
}
