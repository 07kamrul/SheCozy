import { ProductDetail } from '../../core/api.types';

/** Comma-separated value labels of the attribute with the given code, or an en dash. */
export function attributeLabels(product: ProductDetail, code: string): string {
  const attribute = product.attributes.find((a) => a.code === code || a.code === code + 's');
  const labels = attribute?.values.map((v) => v.label_en) ?? [];
  return labels.length ? labels.join(', ') : '–';
}
