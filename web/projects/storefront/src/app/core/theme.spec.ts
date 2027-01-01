/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { DOCUMENT, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { BrandStore, DEFAULT_BRAND, brandFromSettings } from './brand';
import { contrast, contrastProblems, followBrandColors, mix, themeTokens } from './theme';

const WHITE = '#ffffff';
const AA_TEXT = 4.5;
const AA_LARGE = 3;

describe('colour maths', () => {
  it('mixes and compares colours', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#F6D5DC', '#F6D5DC', 0.3)).toBe('#f6d5dc');
    expect(contrast(WHITE, '#000000')).toBeCloseTo(21, 5);
    expect(contrast('#c2556f', WHITE)).toBeCloseTo(4.35, 2);
  });
});

describe('default palette', () => {
  const tokens = themeTokens(DEFAULT_BRAND);
  const color = (name: string): string => tokens[`--color-${name}`];

  it('is the one in styles.css', () => {
    const css = readFileSync(`${process.cwd()}/projects/storefront/src/styles.css`, 'utf8');
    const theme = css.slice(css.indexOf('@theme'), css.indexOf('}'));
    const inCss = Object.fromEntries(
      [...theme.matchAll(/(--color-[\w-]+):\s*(#\w+);/g)].map(([, k, v]) => [k, v]),
    );

    expect(inCss).toEqual(tokens);
  });

  it.each([
    ['ink', ['cream', 'brand-50', 'brand-100', 'gray-100']],
    ['plum', ['cream', 'brand-50', 'brand-100']],
    ['muted', ['cream', 'brand-50', 'brand-100', 'gray-100']],
    ['brand-500', ['cream', 'brand-50']],
    ['brand-600', ['cream', 'brand-50', 'brand-100']],
    ['gray-400', ['cream']],
  ])('%s text is readable on %s', (text, backgrounds) => {
    for (const background of backgrounds) {
      expect(contrast(color(text), color(background)), background).toBeGreaterThanOrEqual(AA_TEXT);
    }
    expect(contrast(color(text), WHITE)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('keeps white text on buttons, rose accents and input borders visible', () => {
    expect(contrast(WHITE, color('brand-500'))).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(color('brand-400'), color('brand-100'))).toBeGreaterThanOrEqual(AA_LARGE);
    expect(contrast(WHITE, color('plum'))).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(color('field'), WHITE)).toBeGreaterThanOrEqual(AA_LARGE);
    expect(contrast(color('field'), color('cream'))).toBeGreaterThanOrEqual(AA_LARGE);
    expect(contrastProblems(DEFAULT_BRAND)).toEqual([]);
  });
});

describe('contrastProblems', () => {
  it('names what becomes hard to read', () => {
    const problems = contrastProblems({
      ...DEFAULT_BRAND,
      color_button: '#f4a6b8',
      color_text: '#c9b8c4',
    });

    expect(problems.join(' ')).toContain('White text on buttons');
    expect(problems.join(' ')).toContain('Text on the page');
  });
});

describe('colours saved in admin', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const css = (): string | null =>
    TestBed.inject(DOCUMENT).head.querySelector('#brand-theme')?.textContent ?? null;
  const start = (): BrandStore => {
    runInInjectionContext(TestBed.inject(EnvironmentInjector), () => followBrandColors());
    return TestBed.inject(BrandStore);
  };

  it('are put on the page and taken off again', () => {
    const store = start();
    TestBed.tick();
    expect(css()).toBeNull();

    store.load({ color_button: '#205060' });
    TestBed.tick();
    expect(css()).toContain('--color-brand-500:#205060');
    expect(css()).toContain('--color-bs-pink:#205060');

    store.load({});
    TestBed.tick();
    expect(css()).toBeNull();
  });

  it('colour the browser bar', () => {
    const store = start();
    store.load({ color_soft: '#d0e8e0' });
    TestBed.tick();

    const bar = TestBed.inject(DOCUMENT).head.querySelector('meta[name="theme-color"]');
    expect(bar?.getAttribute('content')).toBe('#d0e8e0');
  });

  it.each(['red', '#fff', '#12345g', '#9d2f5c;}body{display:none', 5, null])(
    'ignore %s',
    (color_button) => {
      expect(brandFromSettings({ color_button }).color_button).toBe(DEFAULT_BRAND.color_button);
    },
  );

  it('are stored in lower case so equal colours stay equal', () => {
    expect(brandFromSettings({ color_button: '#6F2437' })).toEqual(DEFAULT_BRAND);
  });
});
