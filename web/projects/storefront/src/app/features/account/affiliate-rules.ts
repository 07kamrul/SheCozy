import { Message, localDigits } from '../../core/i18n/message';

export const ADDRESS_MIN = 5;
export const ADDRESS_MAX = 255;
export const CHANNEL_MIN = 10;
export const CHANNEL_MAX = 1000;

const inBangla = (value: number): string => localDigits(value, 'bn');

const ADDRESS_RULE: Message = {
  en: `Enter your full address (${ADDRESS_MIN}-${ADDRESS_MAX} characters).`,
  bn: `আপনার সম্পূর্ণ ঠিকানা লিখুন (${inBangla(ADDRESS_MIN)}-${inBangla(ADDRESS_MAX)} অক্ষর)।`,
};
const CHANNEL_RULE: Message = {
  en: `Tell us how you will promote the shop (${CHANNEL_MIN}-${CHANNEL_MAX} characters).`,
  bn: `কীভাবে দোকানটির প্রচার করবেন, লিখুন (${inBangla(CHANNEL_MIN)}-${inBangla(CHANNEL_MAX)} অক্ষর)।`,
};

export interface ApplicationErrors {
  full_address?: Message;
  channel_description?: Message;
}

export function validateApplication(input: {
  full_address: string;
  channel_description: string;
}): ApplicationErrors {
  const address = input.full_address.trim().length;
  const channel = input.channel_description.trim().length;
  return {
    ...(address < ADDRESS_MIN || address > ADDRESS_MAX ? { full_address: ADDRESS_RULE } : {}),
    ...(channel < CHANNEL_MIN || channel > CHANNEL_MAX
      ? { channel_description: CHANNEL_RULE }
      : {}),
  };
}

/** Link affiliates share; `?ref=` is remembered by the storefront and sent with the order. */
export function affiliateShareLink(origin: string, code: string): string {
  return `${origin}/?ref=${encodeURIComponent(code)}`;
}
