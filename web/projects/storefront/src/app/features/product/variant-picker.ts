import { ProductAttribute, Variant } from '../../core/api.types';

/** attributeId → selected valueId */
export type Selection = Readonly<Record<number, number>>;

/** The variant matching every selected value, if the selection is complete. */
export function matchVariant(
  attributes: ProductAttribute[],
  variants: Variant[],
  selection: Selection,
): Variant | null {
  if (attributes.some((a) => selection[a.id] === undefined)) return null;
  const wanted = Object.values(selection);
  return variants.find((v) => wanted.every((id) => v.value_ids.includes(id))) ?? null;
}

/** Whether choosing `valueId` can still lead to an in-stock variant given the other selections. */
export function isValueAvailable(
  attributeId: number,
  valueId: number,
  variants: Variant[],
  selection: Selection,
): boolean {
  const others = Object.entries(selection)
    .filter(([attr]) => Number(attr) !== attributeId)
    .map(([, value]) => value);
  return variants.some(
    (v) =>
      v.in_stock && v.value_ids.includes(valueId) && others.every((id) => v.value_ids.includes(id)),
  );
}

/** Preselect single-choice attributes, or the first in-stock value for single-attribute products. */
export function initialSelection(attributes: ProductAttribute[], variants: Variant[]): Selection {
  const out: Record<number, number> = {};
  for (const attr of attributes) {
    if (attr.values.length === 1) out[attr.id] = attr.values[0].id;
  }
  if (attributes.length === 1 && out[attributes[0].id] === undefined) {
    const first = variants.find((v) => v.in_stock);
    const value = first && attributes[0].values.find((val) => first.value_ids.includes(val.id));
    if (value) out[attributes[0].id] = value.id;
  }
  return out;
}
