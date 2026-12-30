import { Category } from '../../core/api.types';

/** The API refuses returns from categories with this word in their English name (returns_service.py). */
const NOT_RETURNABLE = /panty/i;

export function isReturnable(categories: readonly Category[]): boolean {
  return !categories.some((category) => NOT_RETURNABLE.test(category.name_en));
}
