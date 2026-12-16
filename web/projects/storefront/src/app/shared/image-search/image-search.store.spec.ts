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
    expect(imageSearchError(new ApiFailure('X', 'raw backend text', status))).toMatch(pattern);
  });

  it('does not leak unknown error objects', () => {
    expect(imageSearchError(new Error('stack trace'))).not.toMatch(/stack/);
  });
});
