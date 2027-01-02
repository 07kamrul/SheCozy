import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CategoryNode } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { buildTopCategoryTiles, formatClock } from './home-helpers';
import { LiveClockComponent } from './live-clock';

const node = (id: number, slug: string, children: CategoryNode[] = []): CategoryNode => ({
  id,
  parent_id: null,
  slug,
  name_en: slug,
  name_bn: null,
  description: null,
  image_url: null,
  icon_url: null,
  is_featured: true,
  seo_title: null,
  seo_description: null,
  children,
});

describe('formatClock', () => {
  it('formats 12-hour clock with zero-padded hours, minutes, seconds and AM/PM', () => {
    expect(formatClock(new Date(2026, 0, 1, 0, 5, 9))).toEqual({
      hm: '12:05',
      ampm: 'AM',
      sec: ':09',
    });
    expect(formatClock(new Date(2026, 0, 1, 21, 35, 15))).toEqual({
      hm: '09:35',
      ampm: 'PM',
      sec: ':15',
    });
  });

  it('names the part of the day in Bangla, where English writes AM or PM', () => {
    expect(formatClock(new Date(2026, 0, 1, 21, 35, 15), 'bn')).toEqual({
      hm: '০৯:৩৫',
      ampm: 'রাত',
      sec: ':১৫',
    });
  });
});

describe('LiveClockComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(2026, 0, 1, 9, 5, 9));
  });
  afterEach(() => vi.useRealTimers());

  it('shows the time of the shopper in their language', async () => {
    const fixture = TestBed.createComponent(LiveClockComponent);
    const text = (): string =>
      (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, '');
    await fixture.whenStable();
    expect(text()).toBe('09:05:09AM');

    TestBed.inject(I18nStore).set('bn');
    vi.advanceTimersByTime(1000);
    await fixture.whenStable();

    expect(text()).toBe('০৯:০৫:১০সকাল');
  });
});

describe('buildTopCategoryTiles', () => {
  it('flattens bra subtypes into top tiles and keeps Bra Panty Set as its own tile up to 18 items', () => {
    const roots = [
      node(1, 'all-type-bra', [node(11, 'padded-bra'), node(12, 'push-up-bra')]),
      node(2, 'bra-panty-set'),
      node(3, 'panty', [node(31, 'cotton-panty')]),
    ];
    expect(buildTopCategoryTiles(roots).map((c) => c.slug)).toEqual([
      'padded-bra',
      'push-up-bra',
      'bra-panty-set',
      'panty',
    ]);
  });
});
