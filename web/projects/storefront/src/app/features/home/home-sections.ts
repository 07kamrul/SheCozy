import { CategoryNode, HomeSection } from '../../core/api.types';
import { isBrandImage } from '../../core/brand';
import { ProductQuery, SortKey } from '../../core/services';
import { IconName, isIconName } from '../../shared/icon';

const LIST_LIMIT = 12;
const MORE_TO_LOVE_LIMIT = 60;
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

const CATEGORY_SHOWCASES: readonly [string, string, string][] = [
  ['padded-bra', 'Padded Bra', 'প্যাডেড ব্রা'],
  ['tops', 'Tops', 'টপস'],
  ['strapless-bra', 'Strapless Bra', 'স্ট্র্যাপলেস ব্রা'],
  ['push-up-bra', 'Push Up Bra', 'পুশ আপ ব্রা'],
  ['silicon-bra', 'Silicon Bra', 'সিলিকন ব্রা'],
  ['minimizer-bra', 'Minimizer Bra', 'মিনিমাইজার ব্রা'],
  ['sports-bra', 'Sports Bra', 'স্পোর্টস ব্রা'],
  ['nursing-bra', 'Nursing Bra', 'নার্সিং ব্রা'],
  ['bra-panty-set', 'Bra Panty Set', 'ব্রা প্যান্টি সেট'],
  ['panty', 'Panty', 'প্যান্টি'],
  ['nightwear', 'Nightwear', 'নাইটওয়্যার'],
  ['intimate-outfit', 'Intimate Outfit', 'ইন্টিমেট আউটফিট'],
  ['bikini-set', 'Bikini Set', 'বিকিনি সেট'],
  ['cotton-bra', 'Cotton Bra', 'কটন ব্রা'],
  ['shapewear', 'Shapewear', 'শেপওয়্যার'],
  ['stocking', 'Stocking', 'স্টকিং'],
  ['body-suit', 'Body Suit', 'বডি স্যুট'],
  ['accessories', 'Accessories', 'অ্যাক্সেসরিজ'],
];

/** Exact brashopbd.com homepage sequence: Top Categories, More to Love, New Arrival, Featured Products, and 18 Category Showcases. */
export const DEFAULT_SECTIONS: readonly HomeSection[] = [
  {
    id: -1,
    type: 'category_tiles',
    title_en: 'Top Categories',
    title_bn: 'টপ ক্যাটাগরি',
    config: {},
  },
  {
    id: -2,
    type: 'more_to_love',
    title_en: 'More to Love',
    title_bn: 'আপনার পছন্দের পণ্য',
    config: { sort: 'newest', limit: MORE_TO_LOVE_LIMIT },
  },
  {
    id: -3,
    type: 'product_grid',
    title_en: 'New Arrival',
    title_bn: 'নতুন এসেছে',
    config: { sort: 'newest', limit: LIST_LIMIT },
  },
  {
    id: -4,
    type: 'product_grid',
    title_en: 'Featured Products',
    title_bn: 'বাছাই করা পণ্য',
    config: { sort: 'best_selling', limit: LIST_LIMIT },
  },
  ...CATEGORY_SHOWCASES.map(([slug, title_en, title_bn], idx) => ({
    id: -(idx + 5),
    type: 'product_grid' as const,
    title_en,
    title_bn,
    config: { category: slug, sort: 'newest', limit: LIST_LIMIT },
  })),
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
