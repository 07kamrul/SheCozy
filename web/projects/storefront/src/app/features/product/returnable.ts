import { Category } from '../../core/api.types';

/** Panties and sets with one. The API refuses their return by the same words (returns_service.py). */
const NOT_RETURNABLE = /pant(y|ies)|brief|thong|bikini|g-?string/i;

export function isReturnable(categories: readonly Category[]): boolean {
  return !categories.some(({ name_en, slug }) => NOT_RETURNABLE.test(`${name_en} ${slug}`));
}
