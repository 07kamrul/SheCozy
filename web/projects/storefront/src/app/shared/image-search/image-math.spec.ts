import { describe, expect, it } from 'vitest';

import {
  dragRect,
  fitWithin,
  fullCrop,
  hitTest,
  moveRect,
  resizeRect,
  validateImageFile,
} from './image-math';

const BOUNDS = { w: 400, h: 300 };

describe('fitWithin', () => {
  it('scales the longest side down to 1280 keeping aspect ratio', () => {
    expect(fitWithin({ w: 4000, h: 3000 })).toEqual({ w: 1280, h: 960 });
    expect(fitWithin({ w: 3000, h: 4000 })).toEqual({ w: 960, h: 1280 });
  });

  it('never upscales small images', () => {
    expect(fitWithin({ w: 640, h: 480 })).toEqual({ w: 640, h: 480 });
  });
});

describe('validateImageFile', () => {
  it('accepts jpeg, png and webp', () => {
    expect(validateImageFile({ type: 'image/webp', size: 1000 })).toBeNull();
  });

  it('rejects other types and absurdly large files', () => {
    expect(validateImageFile({ type: 'image/gif', size: 1000 })).toBe('type');
    expect(validateImageFile({ type: 'image/png', size: 50 * 1024 * 1024 })).toBe('size');
  });
});

describe('crop rectangle', () => {
  it('starts as the whole image', () => {
    expect(fullCrop(BOUNDS)).toEqual({ x: 0, y: 0, w: 400, h: 300 });
  });

  it('keeps a moved rectangle inside the image', () => {
    const rect = { x: 100, y: 100, w: 100, h: 100 };
    expect(moveRect(rect, 1000, -1000, BOUNDS)).toEqual({ x: 300, y: 0, w: 100, h: 100 });
  });

  it('resizes from the south-east corner within bounds', () => {
    const rect = { x: 50, y: 50, w: 100, h: 100 };
    expect(resizeRect(rect, 'se', 40, 20, BOUNDS)).toEqual({ x: 50, y: 50, w: 140, h: 120 });
    expect(resizeRect(rect, 'se', 9999, 9999, BOUNDS)).toEqual({ x: 50, y: 50, w: 350, h: 250 });
  });

  it('resizes from the north-west corner and enforces the minimum size', () => {
    const rect = { x: 50, y: 50, w: 100, h: 100 };
    expect(resizeRect(rect, 'nw', 20, 10, BOUNDS)).toEqual({ x: 70, y: 60, w: 80, h: 90 });
    const shrunk = resizeRect(rect, 'nw', 500, 500, BOUNDS, 48);
    expect(shrunk).toEqual({ x: 102, y: 102, w: 48, h: 48 });
  });

  it('detects corner handles before the move area', () => {
    const rect = { x: 50, y: 50, w: 100, h: 100 };
    expect(hitTest(rect, 52, 49, 12)).toBe('nw');
    expect(hitTest(rect, 100, 100, 12)).toBe('move');
    expect(hitTest(rect, 300, 300, 12)).toBeNull();
  });

  it('routes a drag to move or resize', () => {
    const rect = { x: 50, y: 50, w: 100, h: 100 };
    expect(dragRect(rect, 'move', 10, 10, BOUNDS)).toMatchObject({ x: 60, y: 60 });
    expect(dragRect(rect, 'se', 10, 10, BOUNDS)).toMatchObject({ w: 110, h: 110 });
  });
});
