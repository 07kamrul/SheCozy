import { CartLine, CartVariantOption } from '../../core/api.types';

export type OptionKind = 'size' | 'color';

const OTHER: Readonly<Record<OptionKind, OptionKind>> = { size: 'color', color: 'size' };

/** The sizes or colours that the product of a cart line comes in. */
export function optionsOf(line: CartLine, kind: OptionKind): string[] {
  const values = (line.sibling_variants ?? []).map((variant) => variant[kind]);
  return [...new Set(values.filter((value): value is string => !!value))];
}

export function currentOption(line: CartLine, kind: OptionKind): string {
  return line.sibling_variants?.find(({ id }) => id === line.variant_id)?.[kind] ?? '';
}

/** The variant to swap to: the same colour (or size) in stock if possible, or else any other one. */
export function swapTarget(
  line: CartLine,
  kind: OptionKind,
  value: string,
): CartVariantOption | undefined {
  const matches = (line.sibling_variants ?? []).filter((variant) => variant[kind] === value);
  const kept = currentOption(line, OTHER[kind]);
  return (
    matches.find((v) => v.in_stock && (v[OTHER[kind]] ?? '') === kept) ??
    matches.find((v) => v.in_stock) ??
    matches[0]
  );
}

/** The colour (or size) that a swap changes although the shopper only chose the other one. */
export function alsoChanged(
  line: CartLine,
  kind: OptionKind,
  target: CartVariantOption,
): string | null {
  const other = target[OTHER[kind]] ?? '';
  return other && other !== currentOption(line, OTHER[kind]) ? other : null;
}
