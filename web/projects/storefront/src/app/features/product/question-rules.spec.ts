import { describe, expect, it } from 'vitest';

import { validateQuestion } from './question-rules';

describe('validateQuestion', () => {
  it('accepts a signed-in question without a name', () => {
    expect(validateQuestion({ question: 'Is this padded?', name: '' }, false)).toBeNull();
  });

  it('rejects questions shorter than five characters', () => {
    expect(validateQuestion({ question: ' Hi ', name: '' }, false)).toEqual({
      en: 'Please write at least 5 characters.',
      bn: 'অন্তত ৫টি অক্ষর লিখুন।',
    });
  });

  it('rejects questions longer than 1000 characters', () => {
    expect(validateQuestion({ question: 'a'.repeat(1001), name: '' }, false)?.en).toBe(
      'Please keep your question under 1000 characters.',
    );
  });

  it('requires a name from guests', () => {
    expect(validateQuestion({ question: 'Is this padded?', name: ' A ' }, true)?.en).toBe(
      'Please enter your name (at least 2 characters).',
    );
  });

  it('accepts a guest question with a name', () => {
    expect(validateQuestion({ question: 'Is this padded?', name: 'Rina' }, true)).toBeNull();
  });
});
