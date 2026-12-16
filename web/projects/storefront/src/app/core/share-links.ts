/** Builders for WhatsApp / Messenger / Facebook links (no SDKs, plain URLs). */

const BD_COUNTRY_CODE = '880';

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

export function productInquiryText(productName: string, url: string): string {
  return `Hi, I'm interested in ${productName} ${url}`.trim();
}
