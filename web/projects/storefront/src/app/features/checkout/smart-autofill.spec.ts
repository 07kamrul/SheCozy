import { describe, expect, it } from 'vitest';

import { normalizeDigits, parseOrderText } from './smart-autofill';

describe('normalizeDigits', () => {
  it('converts Bangla numerals to ASCII digits', () => {
    expect(normalizeDigits('০১৭১১-২২৩৩৪৪')).toBe('01711-223344');
  });
});

describe('parseOrderText', () => {
  it('parses a comma-separated single-line WhatsApp message with Dhaka detection', () => {
    const res = parseOrderText('Sumaiya Akter, 01711223344, House 10, Road 5, Uttara, Dhaka');
    expect(res).toEqual({
      name: 'Sumaiya Akter',
      phone: '01711223344',
      address: 'House 10, Road 5, Uttara, Dhaka',
      zoneHint: 'inside_dhaka',
    });
  });

  it('parses labeled multi-line Bangla & English details with +880 phone and outside Dhaka detection', () => {
    const res = parseOrderText(
      'নাম: নুসরাত জাহান\nমোবাইল: +৮৮০১৮১২-৩৪৫৬৭৮\nঠিকানা: জিন্দাবাজার, সিলেট',
    );
    expect(res).toEqual({
      name: 'নুসরাত জাহান',
      phone: '01812345678',
      address: 'জিন্দাবাজার, সিলেট',
      zoneHint: 'outside_dhaka',
    });
  });

  it('handles unlabeled multi-line text', () => {
    const res = parseOrderText('Farhana Rahman\n01911223344\nHouse 12, Dhanmondi 27');
    expect(res).toEqual({
      name: 'Farhana Rahman',
      phone: '01911223344',
      address: 'House 12, Dhanmondi 27',
      zoneHint: 'inside_dhaka',
    });
  });

  it('returns nulls for blank text', () => {
    expect(parseOrderText('   ')).toEqual({
      name: null,
      phone: null,
      address: null,
      zoneHint: null,
    });
  });
});
