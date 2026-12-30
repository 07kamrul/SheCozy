import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TabListDirective } from './tab-list.directive';

@Component({
  imports: [TabListDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="tablist" scTabList>
      @for (name of names; track name) {
        <button
          role="tab"
          [tabIndex]="open() === name ? 0 : -1"
          [attr.aria-selected]="open() === name"
          (click)="open.set(name)"
        >
          {{ name }}
        </button>
      }
    </div>
  `,
})
class HostComponent {
  readonly names = ['one', 'two', 'three'];
  readonly open = signal('one');
}

describe('TabListDirective', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector('button')!.focus();
  });
  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  function press(key: string): string | undefined {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(event);
    fixture.detectChanges();
    expect(document.activeElement?.textContent?.trim()).toBe(fixture.componentInstance.open());
    return fixture.componentInstance.open();
  }

  it('opens the next and the previous tab with the arrow keys, round and round', () => {
    expect(press('ArrowRight')).toBe('two');
    expect(press('ArrowLeft')).toBe('one');
    expect(press('ArrowLeft')).toBe('three');
    expect(press('ArrowRight')).toBe('one');
  });

  it('jumps to the ends with Home and End', () => {
    expect(press('End')).toBe('three');
    expect(press('Home')).toBe('one');
  });

  it('leaves other keys alone', () => {
    expect(press('a')).toBe('one');
  });
});
