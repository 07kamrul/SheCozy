import { ProductListItem } from '../../core/admin.types';

/** Photos that are stored already, with their address. */
export type UploadedPhotos = ReadonlyMap<File, string>;

export interface ProductSummary {
  sizes: string;
  colors: string;
  priceMin: number;
  priceMax: number;
  stock: number;
}

export const COLUMN_HELP: readonly { name: string; required?: boolean; text: string }[] = [
  {
    name: 'name',
    required: true,
    text: 'The name shoppers see. Rows with the same name become one product.',
  },
  { name: 'name_bn', text: 'The name in Bangla.' },
  {
    name: 'category',
    required: true,
    text: 'One of your categories. The first row of each product is enough.',
  },
  { name: 'brand', text: 'Only if it has one. Add new brands under Brands first.' },
  { name: 'description', text: 'Your own words. Every new line starts a new paragraph.' },
  { name: 'description_bn', text: 'The same in Bangla.' },
  {
    name: 'size',
    text: 'For example 34B. Write 34B, 36B when both have the same price and the same stock.',
  },
  { name: 'colour', text: 'For example Black. Works like size.' },
  { name: 'price', required: true, text: 'What the customer pays, in taka.' },
  {
    name: 'old_price',
    text: 'Only a price you really asked before. The shop shows the difference as a discount.',
  },
  { name: 'stock', required: true, text: 'How many pieces you have of each size and colour.' },
  { name: 'cost_price', text: 'What you paid for one. Only staff can see it.' },
  { name: 'sku', text: 'Your own code for this size and colour. Left empty, the shop makes one.' },
  {
    name: 'photos',
    text: 'File names, such as black-1.jpg, black-2.jpg. The first one is the main photo. In a row with one colour they belong to that colour.',
  },
];

/** The chosen photos after choosing more. A photo with the same name replaces the earlier one. */
export function addPhotos(chosen: readonly File[], more: readonly File[]): readonly File[] {
  return [...new Map([...chosen, ...more].map((file) => [file.name, file])).values()];
}

/** The chosen photos that a product uses and that are not stored yet. */
export function photosToUpload(
  products: readonly ProductListItem[],
  chosen: readonly File[],
  uploaded: UploadedPhotos,
): readonly File[] {
  const used = new Set(products.flatMap((product) => product.photos));
  return chosen.filter((file) => used.has(file.name) && !uploaded.has(file));
}

/** What the server needs to know about the photos: their names, and the address of each stored one. */
export function sentPhotos(
  chosen: readonly File[],
  uploaded: UploadedPhotos = new Map(),
): Record<string, string | null> {
  return Object.fromEntries(chosen.map((file) => [file.name, uploaded.get(file) ?? null]));
}

const count = (amount: number, one: string, many: string): string =>
  `${amount} ${amount === 1 ? one : many}`;

export function countList(products: readonly ProductListItem[]): string {
  const variants = products.flatMap((product) => product.variants);
  const pieces = variants.reduce((sum, variant) => sum + variant.stock, 0);
  const photos = new Set(products.flatMap((product) => product.photos)).size;
  return [
    count(products.length, 'product', 'products'),
    count(variants.length, 'size or colour', 'sizes and colours'),
    count(pieces, 'piece in stock', 'pieces in stock'),
    count(photos, 'photo', 'photos'),
  ].join(', ');
}

const listed = (values: readonly (string | null)[]): string =>
  [...new Set(values.filter((value) => value !== null))].join(', ');

export function summarize({ variants }: ProductListItem): ProductSummary {
  const prices = variants.map((variant) => Number(variant.price));
  return {
    sizes: listed(variants.map((variant) => variant.size)),
    colors: listed(variants.map((variant) => variant.color)),
    priceMin: Math.min(...prices),
    priceMax: Math.max(...prices),
    stock: variants.reduce((sum, variant) => sum + variant.stock, 0),
  };
}
