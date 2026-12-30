import { CategoryNode, HomeSection } from '../../core/api.types';
import { isBrandImage } from '../../core/brand';
import { ProductQuery, SortKey } from '../../core/services';
import { IconName, isIconName } from '../../shared/icon';

const LIST_LIMIT = 10;
const MORE_TO_LOVE_LIMIT = 20;
const PRODUCT_TYPES: readonly HomeSection['type'][] = [
  'product_grid',
  'product_carousel',
  'flash_deal',
  'more_to_love',
];

/** A picture link of a `category_tiles` section, checked and ready to show. */
export interface MomentTile {
  title_en: string;
  title_bn: string | null;
  category: string;
  icon: IconName;
  image_url: string | null;
}

/** Shown until an admin has set up the home page. */
export const DEFAULT_SECTIONS: readonly HomeSection[] = [
  {
    id: -1,
    type: 'product_carousel',
    title_en: 'New Arrivals',
    title_bn: 'নতুন এসেছে',
    config: { sort: 'newest', limit: 12 },
  },
  {
    id: -2,
    type: 'product_carousel',
    title_en: 'Trending',
    title_bn: 'এখন জনপ্রিয়',
    config: { sort: 'best_selling', sold: true, limit: 12 },
  },
  {
    id: -3,
    type: 'category_tiles',
    title_en: 'Shop by Style',
    title_bn: 'স্টাইল অনুযায়ী কিনুন',
    config: {},
  },
  {
    id: -4,
    type: 'more_to_love',
    title_en: 'More to Love',
    title_bn: 'আরও দেখুন',
    config: { sort: 'newest', limit: 12 },
  },
];

export const showsProducts = (section: HomeSection): boolean =>
  PRODUCT_TYPES.includes(section.type);

/** The products an admin wants in a section. */
export function sectionQuery({ type, config }: HomeSection): ProductQuery {
  const isLast = type === 'more_to_love';
  return {
    category: config.category ?? null,
    tag: config.tag ?? null,
    sort: (config.sort as SortKey | undefined) ?? (isLast ? 'best_selling' : 'newest'),
    sold: config.sold ?? null,
    limit: config.limit ?? (isLast ? MORE_TO_LOVE_LIMIT : LIST_LIMIT),
    in_stock: true,
  };
}

const slugsOf = (nodes: readonly CategoryNode[]): string[] =>
  nodes.flatMap((node) => [node.slug, ...slugsOf(node.children)]);

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Admins type tiles as JSON, so anything unusable is left out, and so are tiles of removed categories. */
export function momentTiles(saved: unknown, categories: readonly CategoryNode[]): MomentTile[] {
  if (!Array.isArray(saved)) return [];
  const known = new Set(slugsOf(categories));
  return saved
    .filter((tile): tile is Record<string, unknown> => typeof tile === 'object' && tile !== null)
    .filter((tile) => text(tile['title_en']) && known.has(text(tile['category'])))
    .map((tile) => ({
      title_en: text(tile['title_en']),
      title_bn: text(tile['title_bn']) || null,
      category: text(tile['category']),
      icon: isIconName(tile['icon']) ? tile['icon'] : 'sparkles',
      image_url: isBrandImage(text(tile['image_url'])) ? text(tile['image_url']) : null,
    }));
}
