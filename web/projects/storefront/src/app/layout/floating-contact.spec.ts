import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PageContext } from '../core/page-context';
import { SettingsStore } from '../core/settings.store';
import { FloatingContactComponent } from './floating-contact';

describe('FloatingContactComponent', () => {
  function create(whatsapp_number: string): ComponentFixture<FloatingContactComponent> {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SettingsStore,
          useValue: { settings: signal({ whatsapp_number, features: {} }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(FloatingContactComponent);
    fixture.detectChanges();
    return fixture;
  }
  const link = (fixture: ComponentFixture<FloatingContactComponent>): HTMLAnchorElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector('a[href*="wa.me"]');

  it('opens a chat with the shop', () => {
    expect(link(create('01712345678'))?.href).toContain('wa.me/8801712345678');
  });

  it('is not there while the shop has no number', () => {
    expect(link(create(''))).toBeNull();
  });

  it('makes room on small screens while the product page has its own order button', () => {
    const fixture = create('01712345678');
    const page = TestBed.inject(PageContext);
    expect(link(fixture)?.className).not.toContain('max-lg:hidden');
    page.hasOrderButton.set(true);
    fixture.detectChanges();
    expect(link(fixture)?.className).toContain('max-lg:hidden');
  });

  it('moves up while the bar with the buy buttons shows', () => {
    const fixture = create('01712345678');
    const box = link(fixture)!.parentElement!;
    expect(box.className).toContain('bottom-20');
    TestBed.inject(PageContext).stickyBarVisible.set(true);
    fixture.detectChanges();
    expect(box.className).toContain('bottom-36');
  });
});
