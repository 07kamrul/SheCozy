export const ADDRESS_MIN = 5;
export const ADDRESS_MAX = 255;
export const CHANNEL_MIN = 10;
export const CHANNEL_MAX = 1000;

export interface ApplicationErrors {
  full_address?: string;
  channel_description?: string;
}

export function validateApplication(input: { full_address: string; channel_description: string }): ApplicationErrors {
  const address = input.full_address.trim().length;
  const channel = input.channel_description.trim().length;
  return {
    ...(address < ADDRESS_MIN || address > ADDRESS_MAX
      ? { full_address: `Enter your full address (${ADDRESS_MIN}-${ADDRESS_MAX} characters).` }
      : {}),
    ...(channel < CHANNEL_MIN || channel > CHANNEL_MAX
      ? { channel_description: `Tell us how you will promote the shop (${CHANNEL_MIN}-${CHANNEL_MAX} characters).` }
      : {}),
  };
}

/** Link affiliates share; `?ref=` is remembered by the storefront and sent with the order. */
export function affiliateShareLink(origin: string, code: string): string {
  return `${origin}/?ref=${encodeURIComponent(code)}`;
}
