import { describe, expect, it } from 'vitest';

import { returnStatusLook } from './return-status';
import { RETURN_STATUS } from './returns.text';

describe('returnStatusLook', () => {
  it('has colours for every state that has a name', () => {
    const looks = Object.keys(RETURN_STATUS).map((status) => [status, returnStatusLook(status)]);
    expect(Object.fromEntries(looks)).toEqual({
      requested: 'bg-warning-soft text-warning',
      approved: 'bg-brand-100 text-plum',
      rejected: 'bg-error-soft text-error',
      received: 'bg-brand-100 text-plum',
      refunded: 'bg-success-soft text-success',
      completed: 'bg-success-soft text-success',
      closed: 'bg-gray-100 text-gray-700',
    });
  });

  it('gives a state that is not known yet a neutral colour', () => {
    expect(returnStatusLook('awaiting_pickup')).toBe('bg-gray-100 text-gray-700');
  });
});
