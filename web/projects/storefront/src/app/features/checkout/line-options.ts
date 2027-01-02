import { CartLine, CartVariantOption } from '../../core/api.types';
import { Message, bothOf } from '../../core/i18n/message';

export type OptionKind = 'size' | 'color';

const OTHER: Readonly<Record<OptionKind, OptionKind>> = { size: 'color', color: 'size' };

const nameOf = (variant: CartVariantOption, kind: OptionKind): Message =>
  bothOf(variant[kind] ?? '', variant[`${kind}_bn`]);

/** The sizes or colours that the product of a cart line comes in. The English name is also the value. */
export function optionsOf(line: CartLine, kind: OptionKind): Message[] {
  const names = (line.sibling_variants ?? []).map((variant) => nameOf(variant, kind));
  return [...new Map(names.filter(({ en }) => en).map((name) => [name.en, name])).values()];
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
): Message | null {
  const other = nameOf(target, OTHER[kind]);
  return other.en && other.en !== currentOption(line, OTHER[kind]) ? other : null;
}
