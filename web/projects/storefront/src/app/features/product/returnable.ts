import { Category } from '../../core/api.types';

/** Panties and sets with one. The API refuses their return by the same words (returns_service.py). */
const NOT_RETURNABLE = /pant(y|ies)|brief|thong|bikini|g-?string/i;

/** Days after delivery to ask for a return, as the API allows (RETURN_WINDOW_DAYS in returns_service.py). */
export const RETURN_WINDOW_DAYS = 3;

export function isReturnable(categories: readonly Category[]): boolean {
  return !categories.some(({ name_en, slug }) => NOT_RETURNABLE.test(`${name_en} ${slug}`));
}
