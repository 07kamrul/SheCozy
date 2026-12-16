import { describe, expect, it } from 'vitest';

import { affiliateShareLink, validateApplication } from './affiliate-rules';

describe('affiliate rules', () => {
  it('accepts a complete application', () => {
    expect(validateApplication({ full_address: 'House 1, Road 2, Dhaka', channel_description: 'I run a Facebook page' })).toEqual({});
  });

  it('flags too-short fields', () => {
    const errors = validateApplication({ full_address: 'abc', channel_description: 'short' });
    expect(errors.full_address).toBeDefined();
    expect(errors.channel_description).toBeDefined();
  });

  it('builds a shareable referral link', () => {
    expect(affiliateShareLink('https://shecozy.test', 'AB12')).toBe('https://shecozy.test/?ref=AB12');
  });
});
