import { Category, ProductDetail } from './api.types';
import type { I18nStore } from './i18n.store';

/** What texts on the page need to be written in the shopper's language. */
export type Words = Pick<I18nStore, 't' | 'pick'> & { storeName: () => string };

const inEnglish: Words['pick'] = (en) => en;

const formatBdt = (price: string): string => {
  const num = Number(price);
  return Number.isFinite(num) ? `৳${Math.round(num).toLocaleString('en-US')}` : `৳${price}`;
};

const attributeValues = (p: ProductDetail, matcher: RegExp, pick = inEnglish): string[] => {
  const attr = p.attributes?.find((a) => matcher.test(a.name_en));
  return attr ? attr.values.map((v) => pick(v.label_en, v.label_bn)).filter(Boolean) : [];
};

/** Keyword-rich title fallback when admin seo_title is empty. */
export function productSeoTitle(p: ProductDetail): string {
  if (p.seo_title?.trim()) return p.seo_title.trim();
  return `${p.name_en} – Buy Online in Bangladesh`;
}

/**
 * High-CTR ~155-char meta description for Google Search when admin seo_description is empty.
 * Combines product name, starting BDT price, category, discreet packaging, and nationwide COD.
 */
export function productSeoDescription(p: ProductDetail): string {
  if (p.seo_description?.trim()) return p.seo_description.trim();
  if (p.short_description?.trim()) {
    const base = p.short_description.trim().replace(/\.$/, '');
    return `${base}. Price ${formatBdt(p.price_min)} in Bangladesh. Discreet plain-box delivery & Cash on Delivery at {store}.`;
  }
  const cat = p.categories[0]?.name_en;
  const price = formatBdt(p.price_min);
  const sizes = attributeValues(p, /size/i).slice(0, 4);
  const sizeText = sizes.length ? ` Sizes: ${sizes.join(', ')}.` : '';
  const inCat = cat ? ` in ${cat}` : '';
  return `Buy ${p.name_en}${inCat} online in Bangladesh at ${price}.${sizeText} Discreet plain-box packaging & Cash on Delivery nationwide from {store}.`;
}

/** What the page says about a product while its description is blank. */
export function productFallbackSummary(p: ProductDetail, { t, pick }: Words): string {
  if (p.short_description?.trim()) return p.short_description.trim();
  const category = p.categories[0];
  const sizes = attributeValues(p, /size/i, pick);
  const colours = attributeValues(p, /colou?r/i, pick);
  return [
    t('summary.intro', { name: pick(p.name_en, p.name_bn) }),
    ...(category
      ? [t('summary.category', { category: pick(category.name_en, category.name_bn) })]
      : []),
    ...(sizes.length ? [t('summary.sizes', { values: sizes.join(', ') })] : []),
    ...(colours.length ? [t('summary.colours', { values: colours.join(', ') })] : []),
    t('summary.delivery'),
  ].join(' ');
}

export interface ProductSpecRow {
  label: string;
  value: string;
}

/** Facts about a product for the page, in the shopper's language. */
export function productSpecs(p: ProductDetail, { t, pick, storeName }: Words): ProductSpecRow[] {
  const category = p.categories[0];
  const rows: ProductSpecRow[] = [
    { label: t('spec.category'), value: category ? pick(category.name_en, category.name_bn) : '' },
    { label: t('spec.brand'), value: p.brand?.name || storeName() },
    { label: t('spec.sizes'), value: attributeValues(p, /size/i, pick).join(', ') },
    { label: t('spec.colours'), value: attributeValues(p, /colou?r/i, pick).join(', ') },
    { label: t('spec.sku'), value: p.variants[0]?.sku ?? '' },
    { label: t('spec.packaging'), value: t('spec.packagingValue') },
    { label: t('spec.delivery'), value: t('spec.deliveryValue') },
  ];
  return rows.filter((row) => row.value);
}

/** Keyword-rich category description fallback for Google Search snippets. */
export function categorySeoDescription(c: Category): string {
  if (c.seo_description?.trim()) return c.seo_description.trim();
  if (c.description?.trim()) return c.description.trim();
  return `Shop ${c.name_en} online in Bangladesh at {store}. Soft, comfortable ${c.name_en} delivered in discreet plain-box packaging with Cash on Delivery nationwide.`;
}

/** Keyword-rich collection description fallback for Google Search snippets. */
export function collectionSeoDescription(name: string): string {
  return `Explore the ${name} collection online in Bangladesh at {store}. Discreet plain-box delivery & Cash on Delivery nationwide.`;
}
