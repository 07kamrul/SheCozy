import { I18nStore } from '../../core/i18n.store';

export interface OrderWish {
  product: string;
  options: readonly { name: string; value: string }[];
  qty: number;
  url: string;
}

/** What "Order on WhatsApp" writes for the shopper, who can still change it before sending. */
export function orderMessage(i18n: I18nStore, { product, options, qty, url }: OrderWish): string {
  const chosen = options.map(({ name, value }) => `${name}: ${value}`).join(', ');
  return [i18n.t('order.hello'), product, chosen, i18n.t('order.qty', { count: qty }), url]
    .filter(Boolean)
    .join('\n');
}
