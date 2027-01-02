import { CategoryNode } from '../../core/api.types';
import { Locale, localDigits } from '../../core/i18n/message';
import { partOfDay } from '../../core/local-date';

export const MAX_TOP_CATEGORY_TILES = 18;

export interface ClockParts {
  hm: string;
  /** AM or PM, which Bangla writes as the part of the day. */
  ampm: string;
  /** With the colon before it. */
  sec: string;
}

export function formatClock(date: Date, locale: Locale = 'en'): ClockParts {
  const hour = date.getHours();
  const two = (n: number): string => localDigits(String(n).padStart(2, '0'), locale);
  const half = hour >= 12 ? 'PM' : 'AM';
  return {
    hm: `${two(hour % 12 || 12)}:${two(date.getMinutes())}`,
    ampm: locale === 'bn' ? partOfDay(hour) : half,
    sec: `:${two(date.getSeconds())}`,
  };
}

/** The categories to show on the home page: all top ones, with the types of bra instead of one "Bra" tile. */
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
