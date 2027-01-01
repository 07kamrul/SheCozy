import { CategoryNode, HomeSection } from '../../core/api.types';
import { momentTiles, sectionQuery, showsProducts } from './home-sections';

const category = (slug: string, children: CategoryNode[] = []): CategoryNode => ({
  id: 1,
  parent_id: null,
  slug,
  name_en: slug,
  name_bn: null,
  description: null,
  image_url: null,
  icon_url: null,
  is_featured: false,
  seo_title: null,
  seo_description: null,
  children,
});
const section = (type: HomeSection['type'], config: HomeSection['config'] = {}): HomeSection => ({
  id: 1,
  type,
  title_en: 'Title',
  title_bn: null,
  config,
});

describe('sectionQuery', () => {
  it('passes on what an admin set for the section, and only asks for products in stock', () => {
    const config = { category: 'nightwear', sort: 'best_selling', sold: true, limit: 12 };
    expect(sectionQuery(section('product_carousel', config))).toEqual({
      category: 'nightwear',
      tag: null,
      sort: 'best_selling',
      sold: true,
      limit: 12,
      in_stock: true,
    });
  });

  it('falls back to the newest products, and to best sellers under "More to love"', () => {
    expect(sectionQuery(section('product_grid'))).toMatchObject({ sort: 'newest', limit: 12 });
    expect(sectionQuery(section('more_to_love'))).toMatchObject({
      sort: 'best_selling',
      limit: 60,
    });
  });
});

describe('showsProducts', () => {
  it('is true for every type of section that lists products', () => {
    const types = ['product_grid', 'product_carousel', 'flash_deal', 'more_to_love'] as const;
    expect(types.every((type) => showsProducts(section(type)))).toBe(true);
    expect(showsProducts(section('category_tiles'))).toBe(false);
    expect(showsProducts(section('banner_slider'))).toBe(false);
  });
});

describe('momentTiles', () => {
  const tree = [category('all-type-bra', [category('cotton-bra')]), category('nightwear')];

  it('lists tiles whose category exists, also below another one', () => {
    const tiles = [
      { title_en: 'Everyday', title_bn: 'প্রতিদিন', category: 'cotton-bra', icon: 'sun' },
      { title_en: 'Sleep', category: 'nightwear', icon: 'moon', image_url: '/media/sleep.webp' },
      { title_en: 'Gone', category: 'removed-category', icon: 'sun' },
    ];
    expect(momentTiles(tiles, tree)).toEqual([
      {
        title_en: 'Everyday',
        title_bn: 'প্রতিদিন',
        category: 'cotton-bra',
        icon: 'sun',
        image_url: null,
      },
      {
        title_en: 'Sleep',
        title_bn: null,
        category: 'nightwear',
        icon: 'moon',
        image_url: '/media/sleep.webp',
      },
    ]);
  });

  it('survives anything an admin may have typed into the settings', () => {
    expect(momentTiles('nonsense', tree)).toEqual([]);
    expect(momentTiles([null, 5, {}, { title_en: '', category: 'nightwear' }], tree)).toEqual([]);
    const odd = {
      title_en: 'Sleep',
      category: 'nightwear',
      icon: 'no-such-icon',
      image_url: 'javascript:x',
    };
    expect(momentTiles([odd], tree)).toEqual([
      {
        title_en: 'Sleep',
        title_bn: null,
        category: 'nightwear',
        icon: 'sparkles',
        image_url: null,
      },
    ]);
  });
});
