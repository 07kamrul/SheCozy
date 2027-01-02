import { describe, expect, it } from 'vitest';

import { socialLinkList } from './social-links';

describe('socialLinkList', () => {
  it('keeps configured http(s) links in a stable order', () => {
    const list = socialLinkList({
      tiktok: 'https://tiktok.com/@x',
      facebook: 'https://fb.com/x',
      instagram: '',
    });
    expect(list.map((l) => l.name.en)).toEqual(['Facebook', 'TikTok']);
  });

  it('drops unsafe schemes', () => {
    expect(socialLinkList({ facebook: 'javascript:alert(1)' })).toEqual([]);
  });
});
