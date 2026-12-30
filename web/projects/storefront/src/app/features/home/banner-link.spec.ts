import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { bannerLink } from './banner-link';

describe('bannerLink', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  const resolve = (url: string | null) => {
    const { external, internal } = bannerLink(url, TestBed.inject(Router));
    return { external, internal: internal.toString() };
  };

  it('keeps the filters of a shop address', () => {
    expect(resolve('/shop?sort=newest&tag=eid')).toEqual({
      external: null,
      internal: '/shop?sort=newest&tag=eid',
    });
  });

  it('leaves the shop for a full web address only', () => {
    expect(resolve('https://example.com/sale').external).toBe('https://example.com/sale');
    expect(resolve('javascript:alert(1)').external).toBeNull();
  });

  it('leads to the shop page when no link is set', () => {
    expect(resolve(null).internal).toBe('/shop');
    expect(resolve('  ').internal).toBe('/shop');
  });
});
