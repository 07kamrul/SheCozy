import { Directive, ElementRef, inject } from '@angular/core';

/**
 * Arrow keys, Home and End move between the tabs: `<div role="tablist" scTabList>`. Only the open tab should
 * be in the tab order: `[tabIndex]="isOpen ? 0 : -1"`.
 */
@Directive({ selector: '[scTabList]', host: { '(keydown)': 'move($event)' } })
export class TabListDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected move(event: KeyboardEvent): void {
    const tabs = [...this.host.querySelectorAll<HTMLElement>('[role=tab]')];
    const at = tabs.indexOf(event.target as HTMLElement);
    const goals: Record<string, number> = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      Home: 0,
      End: tabs.length - 1,
    };
    const goal = goals[event.key];
    if (at < 0 || goal === undefined) return;
    event.preventDefault();
    const tab = tabs[(goal + tabs.length) % tabs.length];
    tab.click();
    tab.focus();
  }
}
