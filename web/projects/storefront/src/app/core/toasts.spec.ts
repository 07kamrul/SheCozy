import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nStore } from './i18n.store';
import { Toasts } from './toasts';

const COPIED = { en: 'Link copied.', bn: 'লিংক কপি হয়েছে।' };

describe('Toasts', () => {
  let toasts: Toasts;
  const texts = (): string[] => toasts.items().map(({ text }) => text);

  beforeEach(() => {
    vi.useFakeTimers();
    toasts = TestBed.inject(Toasts);
  });

  afterEach(() => vi.useRealTimers());

  it('say a text in the language of the shopper', () => {
    toasts.success(COPIED);
    TestBed.inject(I18nStore).set('bn');
    toasts.success(COPIED);
    toasts.info('SC100123');

    expect(texts()).toEqual([COPIED.en, COPIED.bn, 'SC100123']);
  });

  it('show three at most, each until it is dismissed or a few seconds old', () => {
    ['a', 'b', 'c', 'd'].forEach((text) => toasts.error(text));
    expect(texts()).toEqual(['b', 'c', 'd']);

    toasts.dismiss(toasts.items()[1].id);
    expect(texts()).toEqual(['b', 'd']);

    vi.advanceTimersByTime(3500);
    expect(texts()).toEqual([]);
  });
});
