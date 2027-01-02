import { Category, CmsPage, ProductDetail } from './api.types';
import { formatTaka } from './format';
import type { I18nStore } from './i18n.store';
import { Message, bothOf } from './i18n/message';
import { stripHtml } from './structured-data';

/** What texts on the page need to be written in the shopper's language. */
export type Words = Pick<I18nStore, 't' | 'pick'> & { storeName: () => string };

const inEnglish: Words['pick'] = (en) => en;
const inBangla: Words['pick'] = (en, bn) => bn || en;

const BANGLA_LETTER = /[\u0980-\u09ff]/;
const MAX_SIZES = 4;
const DELIVERY_BN = 'গোপনীয় সাধারণ বাক্সে ডেলিভারি, সারা দেশে ক্যাশ অন ডেলিভারি।';

const attributeValues = (p: ProductDetail, matcher: RegExp, pick = inEnglish): string[] => {
  const attr = p.attributes?.find((a) => matcher.test(a.name_en));
  return attr ? attr.values.map((v) => pick(v.label_en, v.label_bn)).filter(Boolean) : [];
};

/** Staff write these texts in one language. A Bangla page shows them if that is Bangla, or else our own. */
function orOurs(written: string | null | undefined, ours: Message): Message {
  const text = written?.trim();
  if (!text) return ours;
  return { en: text, bn: BANGLA_LETTER.test(text) ? text : ours.bn };
}

/** Keyword-rich title fallback when admin seo_title is empty. */
export function productSeoTitle(p: ProductDetail): Message {
  return orOurs(p.seo_title, {
    en: `${p.name_en} – Buy Online in Bangladesh`,
    bn: `${p.name_bn || p.name_en} – অনলাইনে কিনুন`,
  });
}

/** The short description that staff wrote. The Bangla one is empty when there is only an English one. */
function ownSummary(p: ProductDetail): Message {
  const en = p.short_description?.trim() ?? '';
  return { en, bn: p.short_description_bn?.trim() || (BANGLA_LETTER.test(en) ? en : '') };
}

/** The first sizes of a product as a sentence, or nothing. */
function sizeSentence(p: ProductDetail): Message {
  const [en, bn] = [inEnglish, inBangla].map((pick) =>
    attributeValues(p, /size/i, pick).slice(0, MAX_SIZES).join(', '),
  );
  return { en: en && ` Sizes: ${en}.`, bn: bn && ` সাইজ: ${bn}।` };
}

/**
 * High-CTR ~155-char meta description for Google Search when admin seo_description is empty.
 * Combines product name, starting BDT price, category, discreet packaging, and nationwide COD.
 */
export function productSeoDescription(p: ProductDetail): Message {
  const price = { en: formatTaka(p.price_min), bn: formatTaka(p.price_min, 'whole', 'bn') };
  const cat = p.categories[0]?.name_en;
  const sizes = sizeSentence(p);
  const ours: Message = {
    en: `Buy ${p.name_en}${cat ? ` in ${cat}` : ''} online in Bangladesh at ${price.en}.${sizes.en} Discreet plain-box packaging & Cash on Delivery nationwide from {store}.`,
    bn: `{store}-এ অনলাইনে কিনুন ${p.name_bn || p.name_en}, দাম ${price.bn}।${sizes.bn} ${DELIVERY_BN}`,
  };
  const summary = ownSummary(p);
  const withoutStop = (text: string): string => text.replace(/[.।]$/, '');
  return orOurs(p.seo_description, {
    en: summary.en
      ? `${withoutStop(summary.en)}. Price ${price.en} in Bangladesh. Discreet plain-box delivery & Cash on Delivery at {store}.`
      : ours.en,
    bn: summary.bn ? `${withoutStop(summary.bn)}। দাম ${price.bn}। ${DELIVERY_BN}` : ours.bn,
  });
}

/** What the page says about a product while its description is blank. */
export function productFallbackSummary(p: ProductDetail, { t, pick }: Words): string {
  const own = ownSummary(p);
  const written = pick(own.en, own.bn || ' ').trim(); // the blank keeps an English text off a Bangla page
  if (written) return written;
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

export function categorySeoTitle(c: Category): Message {
  return orOurs(c.seo_title, bothOf(c.name_en, c.name_bn));
}

/** Keyword-rich category description fallback for Google Search snippets. */
export function categorySeoDescription(c: Category): Message {
  return orOurs(c.seo_description?.trim() || c.description, {
    en: `Shop ${c.name_en} online in Bangladesh at {store}. Soft, comfortable ${c.name_en} delivered in discreet plain-box packaging with Cash on Delivery nationwide.`,
    bn: `{store}-এ অনলাইনে কিনুন নরম ও আরামদায়ক ${c.name_bn || c.name_en}। ${DELIVERY_BN}`,
  });
}

/** What staff wrote for search results about a page, or else how its text starts. */
export function pageSeoDescription(p: CmsPage): Message {
  const text = bothOf(p.content_en, p.content_bn);
  return orOurs(p.seo_description, { en: stripHtml(text.en), bn: stripHtml(text.bn) });
}

/** Keyword-rich collection description fallback for Google Search snippets. */
export function collectionSeoDescription(name: string, nameBn?: string | null): Message {
  return {
    en: `Explore the ${name} collection online in Bangladesh at {store}. Discreet plain-box delivery & Cash on Delivery nationwide.`,
    bn: `{store}-এর “${nameBn || name}” কালেকশন অনলাইনে দেখুন। ${DELIVERY_BN}`,
  };
}
