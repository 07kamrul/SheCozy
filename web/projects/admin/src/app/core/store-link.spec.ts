import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { Api, ApiFailure } from '@shecozy/core/api';
import { StoreLink } from './store-link';

async function linkFor(answer: Observable<unknown>): Promise<StoreLink> {
  const get = vi.fn(() => answer);
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { get } }] });
  const link = TestBed.inject(StoreLink);
  link.home();
  await vi.waitFor(() => expect(get).toHaveBeenCalledWith('/admin/storefront'));
  await new Promise((done) => setTimeout(done));
  return link;
}

describe('StoreLink', () => {
  it('leads to the store the server names', async () => {
    const link = await linkFor(of({ url: 'https://shop.example' }));
    expect(link.home()).toBe('https://shop.example');
    expect(link.product('soft bra')).toBe('https://shop.example/product/soft%20bra');
  });

  it.each([
    ['the server does not answer', throwError(() => new ApiFailure('ERR', 'Down', 500))],
    ['the address is not a web address', of({ url: 'javascript:alert(1)' })],
  ])('leads nowhere when %s', async (_, answer) => {
    const link = await linkFor(answer);
    expect(link.home()).toBeNull();
    expect(link.product('soft-bra')).toBeNull();
  });
});
