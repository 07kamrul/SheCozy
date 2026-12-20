import { describe, expect, it } from 'vitest';

import {
  filenameFromDisposition,
  parseCommission,
  questionQuery,
  visibleQuestions,
} from './engagement.logic';

describe('questionQuery', () => {
  it('maps the hidden tab to the rejected status and passes unanswered filter when enabled', () => {
    expect(questionQuery('hidden', 3)).toEqual({ status: 'rejected', page: 3 });
    expect(questionQuery('pending', 1)).toEqual({ status: 'pending', page: 1 });
    expect(questionQuery('all', 1)).toEqual({ status: null, page: 1 });
    expect(questionQuery('pending', 2, true)).toEqual({
      status: 'pending',
      page: 2,
      unanswered: true,
    });
  });
});

describe('visibleQuestions', () => {
  const items = [
    { id: 1, answer: null },
    { id: 2, answer: 'Yes' },
    { id: 3, answer: '  ' },
  ];

  it('returns everything unless unanswered-only is on', () => {
    expect(visibleQuestions(items, false)).toHaveLength(3);
    expect(visibleQuestions(items, true).map((q) => q.id)).toEqual([1, 3]);
  });
});

describe('parseCommission', () => {
  it('treats blank as "keep default"', () => {
    expect(parseCommission('  ')).toEqual({ ok: true, value: null });
  });

  it('accepts 0–50 with up to two decimals', () => {
    expect(parseCommission('7.5')).toEqual({ ok: true, value: 7.5 });
    expect(parseCommission('50')).toEqual({ ok: true, value: 50 });
  });

  it('rejects out-of-range or malformed values', () => {
    expect(parseCommission('51').ok).toBe(false);
    expect(parseCommission('-1').ok).toBe(false);
    expect(parseCommission('abc').ok).toBe(false);
    expect(parseCommission('1.234').ok).toBe(false);
  });
});

describe('filenameFromDisposition', () => {
  it('reads quoted and bare filenames', () => {
    expect(filenameFromDisposition('attachment; filename="subs.csv"', 'x.csv')).toBe('subs.csv');
    expect(filenameFromDisposition('attachment; filename=subs.csv', 'x.csv')).toBe('subs.csv');
  });

  it('falls back when header is missing', () => {
    expect(filenameFromDisposition(null, 'x.csv')).toBe('x.csv');
    expect(filenameFromDisposition('inline', 'x.csv')).toBe('x.csv');
  });
});
