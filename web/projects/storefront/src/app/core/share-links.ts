/** Builders for WhatsApp / Messenger / Facebook links (no SDKs, plain URLs). */
import type { I18nStore } from './i18n.store';
import { Message } from './i18n/message';

const BD_COUNTRY_CODE = '880';
const INQUIRY: Message = {
  en: "Hi, I'm interested in {product} {url}",
  bn: 'আসসালামু আলাইকুম, আমি এই পণ্যটি সম্পর্কে জানতে চাই: {product} {url}',
};

/** Digits-only international number for wa.me; local "01XXXXXXXXX" gets the BD prefix. */
export function normalizeWhatsappNumber(raw: string | null | undefined): string {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('01') ? BD_COUNTRY_CODE + digits.slice(1) : digits;
}

export function whatsappLink(number: string | null | undefined, text?: string | null): string {
  const target = normalizeWhatsappNumber(number);
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${target}${query}`;
}

export function messengerLink(pageId: string | null | undefined): string | null {
  const id = (pageId ?? '').trim();
  return id ? `https://m.me/${encodeURIComponent(id)}` : null;
}

export function facebookShareLink(url: string): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}

export function productInquiryText(
  i18n: Pick<I18nStore, 't'>,
  productName: string,
  url: string,
): string {
  return i18n.t(INQUIRY, { product: productName, url }).trim();
}
