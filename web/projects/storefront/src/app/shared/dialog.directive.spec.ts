import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DialogDirective } from './dialog.directive';

@Component({
  imports: [DialogDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button id="opener" (click)="open.set(true)">Open</button>
    @if (open()) {
      <div id="dialog" role="dialog" aria-modal="true" (scDialog)="open.set(false)">
        <button id="first">First</button>
        <button id="middle">Middle</button>
        <a id="last" href="/x">Last</a>
      </div>
    }
  `,
})
class HostComponent {
  readonly open = signal(false);
}

describe('scDialog', () => {
  let fixture: ComponentFixture<HostComponent>;
  const element = (id: string): HTMLElement => document.getElementById(id)!;
  const press = (key: string, shiftKey = false): void => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }),
    );
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    element('opener').focus();
    element('opener').click();
    fixture.detectChanges();
  });
  afterEach(() => fixture.nativeElement.remove());

  it('moves the focus into the pop-up', () => {
    expect(document.activeElement?.getAttribute('role')).toBe('dialog');
  });

  it('keeps Tab inside, in both directions', () => {
    press('Tab', true);
    expect(document.activeElement?.id).toBe('last');
    press('Tab');
    expect(document.activeElement?.id).toBe('first');
    press('Tab', true);
    expect(document.activeElement?.id).toBe('last');
  });

  it('closes on Escape and gives the focus back', () => {
    press('Escape');

    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(document.activeElement?.id).toBe('opener');
  });

  describe('when the focused button is taken away', () => {
    beforeEach(() => {
      element('middle').focus();
      element('middle').remove();
      expect(document.activeElement).toBe(document.body);
    });

    it('still closes on Escape', () => {
      press('Escape');
      expect(document.querySelector('[role=dialog]')).toBeNull();
    });

    it('takes the focus back on Tab', () => {
      press('Tab');
      expect(document.activeElement?.id).toBe('dialog');
    });
  });

  it('goes back to the button that was used when that only lost the focus for a moment', () => {
    element('middle').focus();
    element('middle').blur();
    press('Tab');
    expect(document.activeElement?.id).toBe('middle');
  });

  it('closes when the screen becomes too wide for it, so that the page can scroll again', () => {
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(document.querySelector('[role=dialog]')).not.toBeNull();

    element('dialog').style.display = 'none'; // what lg:hidden does
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });
});
