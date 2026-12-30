import { CategoryNode } from './api.types';

/** The categories from the top one to `slug`, itself included. Empty when it isn't in the menu. */
export function categoryPath(roots: readonly CategoryNode[], slug: string): CategoryNode[] {
  for (const node of roots) {
    if (node.slug === slug) return [node];
    const below = categoryPath(node.children, slug);
    if (below.length) return [node, ...below];
  }
  return [];
}

/** Where to go from a category: to its types, or to the ones next to it when it has none. */
export function categoriesNearby(roots: readonly CategoryNode[], slug: string): CategoryNode[] {
  const path = categoryPath(roots, slug);
  const [parent, current] = [path.at(-2), path.at(-1)];
  return current?.children.length ? current.children : (parent?.children ?? []);
}

export interface CategoryGroup {
  /** The category these are types of, or null for the ones without types. */
  of: CategoryNode | null;
  items: readonly CategoryNode[];
}

/** One group for each category that has types, then one with all the others. */
export function categoryGroups(roots: readonly CategoryNode[]): CategoryGroup[] {
  const withTypes = roots.filter((root) => root.children.length);
  const others = roots.filter((root) => !root.children.length);
  const groups = withTypes.map((root) => ({ of: root, items: root.children }));
  return others.length ? [...groups, { of: null, items: others }] : groups;
}
