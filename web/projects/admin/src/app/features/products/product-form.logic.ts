import { AdminProduct, ProductImageIn, ProductInput, ProductStatus } from '../../core/admin.types';

export interface ProductForm {
  name_en: string;
  name_bn: string;
  slug: string;
  short_description: string;
  short_description_bn: string;
  description_html: string;
  description_html_bn: string;
  brand_id: string;
  primary_category_id: string;
  category_ids: readonly number[];
  status: ProductStatus;
  is_featured: boolean;
  tags: string;
  size_chart_id: string;
  seo_title: string;
  seo_description: string;
  video_url: string;
  images: readonly ProductImageIn[];
}

export const EMPTY_PRODUCT_FORM: ProductForm = {
  name_en: '',
  name_bn: '',
  slug: '',
  short_description: '',
  short_description_bn: '',
  description_html: '',
  description_html_bn: '',
  brand_id: '',
  primary_category_id: '',
  category_ids: [],
  status: 'draft',
  is_featured: false,
  tags: '',
  size_chart_id: '',
  seo_title: '',
  seo_description: '',
  video_url: '',
  images: [],
};

export function productToForm(p: AdminProduct): ProductForm {
  return {
    name_en: p.name_en,
    name_bn: p.name_bn ?? '',
    slug: p.slug,
    short_description: p.short_description ?? '',
    short_description_bn: p.short_description_bn ?? '',
    description_html: p.description_html ?? '',
    description_html_bn: p.description_html_bn ?? '',
    brand_id: p.brand_id ? String(p.brand_id) : '',
    primary_category_id: String(p.primary_category_id),
    category_ids: p.category_ids.filter((id) => id !== p.primary_category_id),
    status: p.status,
    is_featured: p.is_featured,
    tags: p.tags.join(', '),
    size_chart_id: p.size_chart_id ? String(p.size_chart_id) : '',
    seo_title: p.seo_title ?? '',
    seo_description: p.seo_description ?? '',
    video_url: p.video_url ?? '',
    images: [...p.images]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(({ url, alt, color_value_id }) => ({ url, alt, color_value_id })),
  };
}

const optional = (s: string): string | null => s.trim() || null;
const optionalId = (s: string): number | null => (s ? Number(s) : null);
const HTTPS_URL_PATTERN = /^https:\/\/\S+$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type ProductErrors = Partial<Record<keyof ProductForm, string>>;

export function validateProduct(f: ProductForm): ProductErrors {
  const errors: ProductErrors = {};
  if (f.name_en.trim().length < 2) errors.name_en = 'Name is required';
  if (!f.primary_category_id) errors.primary_category_id = 'Choose a main category';
  if (f.slug.trim() && !SLUG_PATTERN.test(f.slug.trim()))
    errors.slug = 'Use lowercase letters, numbers and dashes';
  if (f.status === 'active' && f.images.length === 0)
    errors.images = 'Add at least one image before publishing';
  if (f.seo_description.length > 300) errors.seo_description = 'Keep it under 300 characters';
  if (f.video_url.trim() && !HTTPS_URL_PATTERN.test(f.video_url.trim()))
    errors.video_url = 'Use an https:// link (YouTube, Facebook or an .mp4)';
  return errors;
}

export function formToInput(f: ProductForm): ProductInput {
  const primary = Number(f.primary_category_id);
  return {
    name_en: f.name_en.trim(),
    name_bn: optional(f.name_bn),
    slug: optional(f.slug),
    short_description: optional(f.short_description),
    short_description_bn: optional(f.short_description_bn),
    description_html: optional(f.description_html),
    description_html_bn: optional(f.description_html_bn),
    brand_id: optionalId(f.brand_id),
    primary_category_id: primary,
    category_ids: [primary, ...f.category_ids.filter((id) => id !== primary)],
    status: f.status,
    is_featured: f.is_featured,
    tags: f.tags
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
    size_chart_id: optionalId(f.size_chart_id),
    seo_title: optional(f.seo_title),
    seo_description: optional(f.seo_description),
    video_url: optional(f.video_url),
    images: f.images.filter((i) => i.url.trim()),
  };
}

/** Number of variants a generation will create (cartesian product of chosen values). */
export function combinationCount(selection: Readonly<Record<string, readonly number[]>>): number {
  const sizes = Object.values(selection)
    .filter((ids) => ids.length > 0)
    .map((ids) => ids.length);
  return sizes.length ? sizes.reduce((a, b) => a * b, 1) : 0;
}

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
