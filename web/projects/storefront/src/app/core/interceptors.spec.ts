import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { REQUEST, REQUEST_CONTEXT } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { PageVisitor, apiOriginInterceptor } from './interceptors';

describe('apiOriginInterceptor', () => {
  const FORWARDED = 'X-Forwarded-For';

  function send(url: string, request: Request | null, visitor: PageVisitor | null): TestRequest {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiOriginInterceptor])),
        provideHttpClientTesting(),
        { provide: REQUEST, useValue: request },
        { provide: REQUEST_CONTEXT, useValue: visitor },
      ],
    });
    TestBed.inject(HttpClient).get(url).subscribe();
    return TestBed.inject(HttpTestingController).expectOne(() => true);
  }

  const pageRequest = (headers: Record<string, string> = {}): Request =>
    new Request('https://shop.test/product/lace-bra', { headers });

  it('leaves requests of the browser as they are', () => {
    const { request } = send('/api/v1/home', null, null);
    expect(request.url).toBe('/api/v1/home');
    expect(request.headers.has(FORWARDED)).toBe(false);
  });

  it('tells the API which visitor a page is drawn for', () => {
    const visitor = { ip: '203.0.113.7' };
    const { request } = send('/api/v1/home', pageRequest({ 'user-agent': 'Phone' }), visitor);
    expect(request.url).toMatch(/^http:\/\/.+\/api\/v1\/home$/);
    expect(request.headers.get(FORWARDED)).toBe('203.0.113.7');
    expect(request.headers.get('User-Agent')).toBe('Phone');
  });

  it('never passes on an address that the visitor wrote', () => {
    const forged = pageRequest({ 'x-forwarded-for': '198.51.100.1' });
    expect(send('/api/v1/home', forged, null).request.headers.has(FORWARDED)).toBe(false);
  });

  it('tells other servers nothing about the visitor', () => {
    const { request } = send('https://example.com/x', pageRequest(), { ip: '203.0.113.7' });
    expect(request.headers.keys()).toEqual([]);
  });
});
