import { describe, expect, it, vi } from 'vitest';

import { fetchSeoDocument, seoUpstreamUrl } from './seo-proxy';

const ORIGIN = new URL('http://api:8000');
const reply = (ok: boolean, status: number, type: string | null, body: string) =>
  vi.fn(async () => ({
    ok,
    status,
    headers: { get: () => type },
    text: async () => body,
  }));

describe('seo proxy', () => {
  it('maps sitemap and robots to the backend seo endpoints', () => {
    expect(seoUpstreamUrl(ORIGIN, '/sitemap.xml')).toBe('http://api:8000/api/v1/seo/sitemap.xml');
    expect(seoUpstreamUrl(ORIGIN, '/robots.txt')).toBe('http://api:8000/api/v1/seo/robots.txt');
  });

  it('ignores paths that are not seo documents', () => {
    expect(seoUpstreamUrl(ORIGIN, '/admin')).toBeNull();
  });

  it('passes through content type and caches successful responses for an hour', async () => {
    const doc = await fetchSeoDocument(ORIGIN, '/sitemap.xml', reply(true, 200, 'application/xml', '<x/>'));
    expect(doc).toEqual({
      status: 200,
      contentType: 'application/xml',
      cacheControl: 'public, max-age=3600',
      body: '<x/>',
    });
  });

  it('does not cache upstream failures', async () => {
    const doc = await fetchSeoDocument(ORIGIN, '/robots.txt', reply(false, 500, null, 'err'));
    expect(doc?.status).toBe(500);
    expect(doc?.cacheControl).toBe('no-store');
    expect(doc?.contentType).toBe('text/plain');
  });

  it('answers 502 when the backend is unreachable', async () => {
    const doc = await fetchSeoDocument(ORIGIN, '/robots.txt', vi.fn().mockRejectedValue(new Error('down')));
    expect(doc?.status).toBe(502);
  });
});
