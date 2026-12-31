/** Pure geometry/validation for the image-search crop step (no DOM needed, unit tested). */
export interface Size {
  w: number;
  h: number;
}
export interface Rect extends Size {
  x: number;
  y: number;
}
export type Handle = 'nw' | 'ne' | 'sw' | 'se';
export type Hit = Handle | 'move';

export const MAX_DIMENSION = 1280;
export const JPEG_QUALITY = 0.85;
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
export const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
export const MIN_CROP = 48;
export const ACCEPTED_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];

/** Scales down to fit `max` on the longest side; never upscales. */
export function fitWithin(size: Size, max = MAX_DIMENSION): Size {
  const longest = Math.max(size.w, size.h);
  if (longest <= max) return { w: size.w, h: size.h };
  const ratio = max / longest;
  return { w: Math.max(1, Math.round(size.w * ratio)), h: Math.max(1, Math.round(size.h * ratio)) };
}

export type FileProblem = 'type' | 'size' | null;

export function validateImageFile(file: { type: string; size: number }): FileProblem {
  if (!ACCEPTED_TYPES.includes(file.type)) return 'type';
  return file.size > MAX_SOURCE_BYTES ? 'size' : null;
}

export const fullCrop = (bounds: Size): Rect => ({ x: 0, y: 0, w: bounds.w, h: bounds.h });

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

export function moveRect(rect: Rect, dx: number, dy: number, bounds: Size): Rect {
  return {
    ...rect,
    x: clamp(rect.x + dx, 0, bounds.w - rect.w),
    y: clamp(rect.y + dy, 0, bounds.h - rect.h),
  };
}

export function resizeRect(
  rect: Rect,
  handle: Handle,
  dx: number,
  dy: number,
  bounds: Size,
  min = MIN_CROP,
): Rect {
  const minW = Math.min(min, bounds.w);
  const minH = Math.min(min, bounds.h);
  const right = rect.x + rect.w;
  const bottom = rect.y + rect.h;
  const west = handle === 'nw' || handle === 'sw';
  const north = handle === 'nw' || handle === 'ne';

  const x = west ? clamp(rect.x + dx, 0, right - minW) : rect.x;
  const y = north ? clamp(rect.y + dy, 0, bottom - minH) : rect.y;
  const edgeX = west ? right : clamp(right + dx, rect.x + minW, bounds.w);
  const edgeY = north ? bottom : clamp(bottom + dy, rect.y + minH, bounds.h);
  return { x, y, w: Math.abs(edgeX - x), h: Math.abs(edgeY - y) };
}

/** Which part of the crop rectangle a pointer at (px, py) grabs, if any. */
export function hitTest(rect: Rect, px: number, py: number, radius: number): Hit | null {
  const corners: [Handle, number, number][] = [
    ['nw', rect.x, rect.y],
    ['ne', rect.x + rect.w, rect.y],
    ['sw', rect.x, rect.y + rect.h],
    ['se', rect.x + rect.w, rect.y + rect.h],
  ];
  for (const [handle, cx, cy] of corners) {
    if (Math.abs(px - cx) <= radius && Math.abs(py - cy) <= radius) return handle;
  }
  const inside = px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
  return inside ? 'move' : null;
}

/** Applies a drag of (dx, dy) to the rectangle according to what was grabbed. */
export function dragRect(rect: Rect, hit: Hit, dx: number, dy: number, bounds: Size): Rect {
  return hit === 'move' ? moveRect(rect, dx, dy, bounds) : resizeRect(rect, hit, dx, dy, bounds);
}
