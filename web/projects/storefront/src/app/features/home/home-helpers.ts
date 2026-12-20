import { CategoryNode } from '../../core/api.types';

export const MAX_TOP_CATEGORY_TILES = 18;

export interface ClockParts {
  hm: string;
  ampm: string;
  sec: string;
}

export function formatClock(date: Date): ClockParts {
  const rawHours = date.getHours();
  const hours = rawHours % 12 || 12;
  const mins = date.getMinutes();
  const secs = date.getSeconds();
  return {
    hm: `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`,
    ampm: rawHours >= 12 ? 'PM' : 'AM',
    sec: `:${String(secs).padStart(2, '0')}`,
  };
}

/**
 * Flatten top-level categories + bra sub-categories into up to 18 tiles matching the
 * reference 9x2 "Top Categories" showcase (Padded Bra, Strapless Bra, ..., Accessories).
 */
export function buildTopCategoryTiles(roots: readonly CategoryNode[]): CategoryNode[] {
  const flat: CategoryNode[] = [];
  for (const root of roots) {
    if (root.children.length > 0 && /bra/i.test(root.slug) && !/set/i.test(root.slug)) {
      flat.push(...root.children);
    } else {
      flat.push(root);
    }
  }
  const featured = flat.filter((c) => c.is_featured);
  return (featured.length >= 6 ? featured : flat).slice(0, MAX_TOP_CATEGORY_TILES);
}
