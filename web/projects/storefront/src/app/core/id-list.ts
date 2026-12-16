/** Pure helpers for small persisted lists of product ids (compare, recently viewed). */

export function parseIds(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is number => Number.isInteger(v) && v > 0);
  } catch {
    return [];
  }
}

/** Moves `id` to the front, dropping duplicates and anything beyond `max`. */
export function pushRecent(list: readonly number[], id: number, max: number): number[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, max);
}

/** Toggles membership; adding beyond `max` is refused (returns the list unchanged). */
export function toggleLimited(
  list: readonly number[],
  id: number,
  max: number,
): { ids: number[]; full: boolean } {
  if (list.includes(id)) return { ids: list.filter((x) => x !== id), full: false };
  if (list.length >= max) return { ids: [...list], full: true };
  return { ids: [...list, id], full: false };
}

/** Re-sorts `items` to follow `ids`; items whose id is not listed are dropped. */
export function orderByIds<T extends { id: number }>(items: readonly T[], ids: readonly number[]): T[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return ids.map((id) => byId.get(id)).filter((i): i is T => i !== undefined);
}
