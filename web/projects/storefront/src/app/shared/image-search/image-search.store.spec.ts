import { describe, expect, it } from 'vitest';

import { ApiFailure } from '../../core/api';
import { imageSearchError } from './image-search.store';

describe('imageSearchError', () => {
  it.each([
    [429, /wait a minute/],
    [415, /not supported/],
    [413, /too large/],
    [0, /Network error/],
    [500, /unavailable/],
  ])('maps status %i to a friendly message', (status, pattern) => {
    const { en, bn } = imageSearchError(new ApiFailure('X', 'raw backend text', status));
    expect(en).toMatch(pattern);
    expect(bn.replace(/JPEG|PNG|WebP/g, '')).not.toMatch(/[a-z]/i);
  });

  it('does not leak unknown error objects', () => {
    expect(imageSearchError(new Error('stack trace')).en).not.toMatch(/stack/);
  });
});
