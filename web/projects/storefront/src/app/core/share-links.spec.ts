import { describe, expect, it } from 'vitest';

import { I18nStore, Locale, translate } from './i18n.store';
import {
  facebookShareLink,
  messengerLink,
  normalizeWhatsappNumber,
  productInquiryText,
  whatsappLink,
} from './share-links';

describe('normalizeWhatsappNumber', () => {
  it('strips formatting characters', () => {
    expect(normalizeWhatsappNumber('+880 1700-000000')).toBe('8801700000000');
  });

  it('adds the Bangladesh country code to local 01X numbers', () => {
    expect(normalizeWhatsappNumber('01700000000')).toBe('8801700000000');
  });

  it.each([null, undefined, '', '   ', 'abc'])('returns an empty string for %s', (raw) => {
    expect(normalizeWhatsappNumber(raw)).toBe('');
  });
});

describe('whatsappLink', () => {
  it('builds a wa.me link with an encoded message', () => {
    expect(whatsappLink('01700000000', 'Hi & hello')).toBe(
      'https://wa.me/8801700000000?text=Hi%20%26%20hello',
    );
  });

  it('omits the text parameter when there is no message', () => {
    expect(whatsappLink('8801700000000')).toBe('https://wa.me/8801700000000');
  });

  it('builds a share-anything link when no number is given', () => {
    expect(whatsappLink('', 'Look')).toBe('https://wa.me/?text=Look');
  });
});

describe('messengerLink', () => {
  it('builds an m.me link for the page id', () => {
    expect(messengerLink('shecozy.bd')).toBe('https://m.me/shecozy.bd');
  });

  it('returns null for an empty id', () => {
    expect(messengerLink('  ')).toBeNull();
  });
});

describe('facebookShareLink', () => {
  it('encodes the shared url', () => {
    expect(facebookShareLink('https://shecozy.com/product/a?b=1')).toBe(
      'https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fshecozy.com%2Fproduct%2Fa%3Fb%3D1',
    );
  });
});

describe('productInquiryText', () => {
  const words = (locale: Locale): Pick<I18nStore, 't'> => ({
    t: (text, params) => translate(locale, text, params),
  });

  it('mentions the product and its url', () => {
    expect(productInquiryText(words('en'), 'Soft Bra', 'https://x.com/p')).toBe(
      "Hi, I'm interested in Soft Bra https://x.com/p",
    );
  });

  it('is in Bangla for a shopper who reads Bangla', () => {
    expect(productInquiryText(words('bn'), 'সফট ব্রা', 'https://x.com/p')).toBe(
      'আসসালামু আলাইকুম, আমি এই পণ্যটি সম্পর্কে জানতে চাই: সফট ব্রা https://x.com/p',
    );
  });
});
