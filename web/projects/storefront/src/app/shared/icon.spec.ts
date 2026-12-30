import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { IconComponent, IconName, isIconName } from './icon';
import { BRAND_ICONS, LINE_ICONS } from './icon-paths';

const render = (name: IconName, filled = false): HTMLElement => {
  const fixture = TestBed.createComponent(IconComponent);
  fixture.componentRef.setInput('name', name);
  fixture.componentRef.setInput('filled', filled);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
};

describe('sc-icon', () => {
  it('draws a line icon in the text colour and hides it from screen readers', () => {
    const icon = render('heart');

    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.querySelector('svg')?.getAttribute('fill')).toBe('none');
    expect(icon.querySelector('svg')?.getAttribute('stroke')).toBe('currentColor');
    expect(icon.querySelector('path')?.getAttribute('d')).toBe(LINE_ICONS.heart);
  });

  it('fills a line icon on request', () => {
    expect(render('heart', true).querySelector('svg')?.getAttribute('fill')).toBe('currentColor');
  });

  it('draws the marks of other companies as solid shapes', () => {
    const svg = render('whatsapp').querySelector('svg');

    expect(svg?.getAttribute('fill')).toBe('currentColor');
    expect(svg?.getAttribute('stroke')).toBe('none');
    expect(svg?.querySelector('path')?.getAttribute('d')).toBe(BRAND_ICONS.whatsapp);
  });

  it('recognises only names it can draw', () => {
    expect(['heart', 'whatsapp', 'share-2'].every(isIconName)).toBe(true);
    expect(['', 'nope', 'toString', '__proto__', null, 5].some(isIconName)).toBe(false);
  });
});
