import { ProductDetail } from '../../core/api.types';
import type { I18nStore } from '../../core/i18n.store';

/** Comma-separated value labels of the attribute with the given code, or an en dash. */
export function attributeLabels(
  product: ProductDetail,
  code: string,
  pick: I18nStore['pick'] = (en) => en,
): string {
  const attribute = product.attributes.find((a) => a.code === code || a.code === code + 's');
  const labels = attribute?.values.map((v) => pick(v.label_en, v.label_bn)) ?? [];
  return labels.length ? labels.join(', ') : '–';
}
