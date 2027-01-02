import { describe, expect, it } from 'vitest';

import { parseOrderText } from './smart-autofill';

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

  it('reads the example that the Bangla page gives', () => {
    const res = parseOrderText('সুমাইয়া আক্তার, 01711223344, বাসা ১০, উত্তরা, ঢাকা');
    expect(res).toEqual({
      name: 'সুমাইয়া আক্তার',
      phone: '01711223344',
      address: 'বাসা ১০, উত্তরা, ঢাকা',
      zoneHint: 'inside_dhaka',
    });
  });

  it('reads a number in Bangla digits, and leaves the address as it was typed', () => {
    const res = parseOrderText('মিতু\n০১৮১২-৩৪৫৬৭৮\nবাসা ৪/ক, রোড ৭, সিলেট');
    expect(res).toMatchObject({
      name: 'মিতু',
      phone: '01812345678',
      address: 'বাসা ৪/ক, রোড ৭, সিলেট',
    });
  });

  it.each(['মোবাইল নম্বর', 'ফোন নাম্বার', 'Mobile number', 'Phone no.'])(
    'does not take the label "%s" for a part of the address',
    (label) => {
      const res = parseOrderText(`Name: Mitu\n${label}: 01812345678\nAddress: Zindabazar, Sylhet`);
      expect(res).toMatchObject({ name: 'Mitu', address: 'Zindabazar, Sylhet' });
    },
  );

  it('knows a district however its letters are stored', () => {
    const typed = 'নো\u09dfাখালী'; // one code for the last letter of "নোয়", as some keyboards send it
    expect(parseOrderText(`Mitu, 01812345678, ${typed}`).zoneHint).toBe('outside_dhaka');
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
