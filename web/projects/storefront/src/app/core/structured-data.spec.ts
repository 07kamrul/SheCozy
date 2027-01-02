import { describe, expect, it } from 'vitest';

import { FaqGroup, ProductDetail } from './api.types';
import { DEFAULT_BRAND } from './brand';
import {
  articleJsonLd,
  breadcrumbJsonLd,
  faqJsonLd,
  itemListJsonLd,
  organizationJsonLd,
  productBreadcrumbs,
  productJsonLd,
  serializeJsonLd,
  stripHtml,
  websiteJsonLd,
} from './structured-data';

const ORIGIN = 'https://shecozy.test';
const product = (over: Partial<ProductDetail> = {}): ProductDetail =>
  ({
    slug: 'lace-bra',
    name_en: 'Lace Bra',
    short_description: 'Soft',
    seo_description: null,
    brand: { slug: 'b', name: 'Bella' },
    categories: [{ slug: 'bras', name_en: 'Bras' }],
    images: [{ url: 'https://cdn/x.jpg' }],
    variants: [{ sku: 'LB-1' }],
    price_min: '500',
    price_max: '500',
    in_stock: true,
    avg_rating: '4.5',
    review_count: 0,
    ...over,
  }) as unknown as ProductDetail;

describe('structured data', () => {
  it('escapes script-closing sequences in serialized JSON-LD', () => {
    const out = serializeJsonLd({ name: '</script><script>alert(1)</script>' });
    expect(out).not.toContain('</script>');
    expect(JSON.parse(out).name).toBe('</script><script>alert(1)</script>');
  });

  it('builds a single Offer in BDT with availability', () => {
    const ld = productJsonLd(ORIGIN, product()) as Record<string, any>;
    expect(ld['offers']).toMatchObject({ '@type': 'Offer', price: '500.00', priceCurrency: 'BDT' });
    expect(ld['offers'].availability).toBe('https://schema.org/InStock');
    expect(ld['sku']).toBe('LB-1');
  });

  it('uses an AggregateOffer for a price range and flags out of stock', () => {
    const ld = productJsonLd(ORIGIN, product({ price_max: '900', in_stock: false })) as Record<
      string,
      any
    >;
    expect(ld['offers']).toMatchObject({
      '@type': 'AggregateOffer',
      lowPrice: '500.00',
      highPrice: '900.00',
    });
    expect(ld['offers'].availability).toBe('https://schema.org/OutOfStock');
  });

  it('adds aggregateRating only when reviews exist', () => {
    expect(productJsonLd(ORIGIN, product())).not.toHaveProperty('aggregateRating');
    const ld = productJsonLd(ORIGIN, product({ review_count: 3 })) as Record<string, any>;
    expect(ld['aggregateRating']).toMatchObject({ ratingValue: 4.5, reviewCount: 3 });
  });

  it('builds ordered breadcrumbs with absolute urls', () => {
    const ld = breadcrumbJsonLd(ORIGIN, productBreadcrumbs(product())) as Record<string, any>;
    expect(ld['itemListElement'].map((i: any) => i.position)).toEqual([1, 2, 3]);
    expect(ld['itemListElement'][0]).toMatchObject({ name: 'Home', item: 'https://shecozy.test/' });
    expect(ld['itemListElement'][1].item).toBe('https://shecozy.test/category/bras');
  });

  it('builds WebSite with a search action and Organization with only http social links', () => {
    expect((websiteJsonLd(ORIGIN) as any).potentialAction.target.urlTemplate).toContain(
      '/search?q={search_term_string}',
    );
    const org = organizationJsonLd(ORIGIN, ['https://fb.com/x', '', 'javascript:1']) as any;
    expect(org.sameAs).toEqual(['https://fb.com/x']);
  });

  it('flattens FAQ groups into Question entities with plain-text answers', () => {
    const groups = [
      { group: 'a', items: [{ id: 1, question_en: 'Q?', answer_en: '<p>Yes <b>sure</b></p>' }] },
    ] as FaqGroup[];
    const ld = faqJsonLd(groups) as any;
    expect(ld.mainEntity[0].acceptedAnswer.text).toBe('Yes sure');
  });

  it('reads the signs that HTML writes as a name', () => {
    expect(stripHtml('<p>Bras&nbsp;&amp; panties,\n32&quot; &lt; 34&quot;</p>')).toBe(
      'Bras & panties, 32" < 34"',
    );
    expect(stripHtml('<p>It&#39;s &amp;lt; here &copy;</p>')).toBe("It's &lt; here &copy;");
  });

  it('states the delivery days and return days of the shop on Product offers', () => {
    const terms = { returnDays: 3, deliveryDays: { min: 1, max: 5 } };
    const ld = productJsonLd(ORIGIN, product({ brand: null }), DEFAULT_BRAND, terms) as Record<
      string,
      any
    >;
    expect(ld['brand']).toEqual({ '@type': 'Brand', name: 'SheCozy' });
    expect(ld['category']).toBe('Bras');
    expect(ld['offers'].itemCondition).toBe('https://schema.org/NewCondition');
    expect(ld['offers'].shippingDetails.shippingDestination.addressCountry).toBe('BD');
    expect(ld['offers'].shippingDetails.deliveryTime.transitTime).toMatchObject({
      minValue: 1,
      maxValue: 5,
    });
    expect(ld['offers'].hasMerchantReturnPolicy).toMatchObject({
      applicableCountry: 'BD',
      returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
      merchantReturnDays: 3,
    });
  });

  it('says that an item cannot be returned', () => {
    const terms = { returnDays: null, deliveryDays: null };
    const ld = productJsonLd(ORIGIN, product(), DEFAULT_BRAND, terms) as Record<string, any>;
    const policy = ld['offers'].hasMerchantReturnPolicy;
    expect(policy.returnPolicyCategory).toBe('https://schema.org/MerchantReturnNotPermitted');
    expect(policy).not.toHaveProperty('merchantReturnDays');
  });

  it('claims no delivery days or return policy it does not know', () => {
    const unknownDays = productJsonLd(ORIGIN, product(), DEFAULT_BRAND, {
      returnDays: 3,
      deliveryDays: null,
    }) as Record<string, any>;
    expect(unknownDays['offers'].shippingDetails).not.toHaveProperty('deliveryTime');
    expect((productJsonLd(ORIGIN, product()) as Record<string, any>)['offers']).not.toHaveProperty(
      'hasMerchantReturnPolicy',
    );
  });

  it('builds BlogPosting and ItemList schemas', () => {
    const article = articleJsonLd(ORIGIN, {
      slug: 'bra-fit-guide',
      title: 'Bra Fit Guide',
      excerpt: 'How to measure',
      cover_url: '/media/fit.webp',
      published_at: '2026-01-01T00:00:00Z',
    }) as Record<string, any>;
    expect(article['@type']).toBe('BlogPosting');
    expect(article['headline']).toBe('Bra Fit Guide');
    expect(article['image']).toEqual(['https://shecozy.test/media/fit.webp']);

    const list = itemListJsonLd(ORIGIN, 'Bras', [
      { name: 'Lace Bra', path: '/product/lace-bra' },
    ]) as Record<string, any>;
    expect(list['@type']).toBe('ItemList');
    expect(list['numberOfItems']).toBe(1);
    expect(list['itemListElement'][0].url).toBe('https://shecozy.test/product/lace-bra');
  });
});
