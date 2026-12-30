import { describe, expect, it } from 'vitest';

import { fitWithin, shrinkPhoto } from './shrink-photo';

const file = (type: string, bytes: number): File =>
  new File([new Uint8Array(bytes)], 'photo', { type });

describe('fitWithin', () => {
  it.each([
    [4000, 3000, 1600, 1200],
    [3000, 4000, 1200, 1600],
    [1600, 900, 1600, 900],
    [800, 600, 800, 600],
  ])('scales %i × %i to %i × %i', (width, height, newWidth, newHeight) => {
    expect(fitWithin(width, height, 1600)).toEqual({ width: newWidth, height: newHeight });
  });
});

describe('shrinkPhoto', () => {
  it.each([
    ['a small photo', file('image/jpeg', 1_000_000)],
    ['a logo that may be transparent', file('image/png', 2_000_000)],
    ['a photo that the browser cannot read', file('image/jpeg', 2_000_000)],
  ])('sends %s as it is', async (_, original) => {
    expect(await shrinkPhoto(original)).toBe(original);
  });
});
