import { ProductCard } from '../../core/api.types';

/** Append a new page, skipping products already shown (rankings can shift between requests). */
export function appendUnique(existing: readonly ProductCard[], incoming: readonly ProductCard[]) {
  const seen = new Set(existing.map((p) => p.id));
  return [...existing, ...incoming.filter((p) => !seen.has(p.id))];
}

export function hasMore(page: number, limit: number, total: number): boolean {
  return page * limit < total;
}
