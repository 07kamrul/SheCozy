/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Config, Generator } from '@angular/service-worker/config';

interface DataGroup {
  readonly name: string;
  readonly patterns: readonly string[];
}

interface NavigationUrl {
  readonly positive: boolean;
  readonly regex: string;
}

interface BuiltConfig {
  readonly dataGroups: readonly DataGroup[];
  readonly navigationUrls: readonly NavigationUrl[];
}

/** The service worker's settings, read the way the build reads them. */
async function builtConfig(): Promise<BuiltConfig> {
  const file = resolve(process.cwd(), 'projects/storefront/ngsw-config.json');
  const noFiles = {
    list: async () => [],
    read: async () => '',
    hash: async () => '',
    write: async () => undefined,
  };
  const config = JSON.parse(readFileSync(file, 'utf8')) as Config;
  return (await new Generator(noFiles, '/').process(config)) as unknown as BuiltConfig;
}

describe('service worker', () => {
  let groups: readonly DataGroup[];
  let navigationUrls: readonly NavigationUrl[];
  beforeAll(async () => {
    ({ dataGroups: groups, navigationUrls } = await builtConfig());
  });
  /** Whether the service worker answers a visit to this address with the shop's page. */
  const opensShop = (path: string): boolean => {
    const matches = (positive: boolean): boolean =>
      navigationUrls.some((url) => url.positive === positive && new RegExp(url.regex).test(path));
    return matches(true) && !matches(false);
  };
  const isKept = (path: string): boolean =>
    groups.some(({ patterns }) => patterns.some((p) => new RegExp(p).test(`/api/v1${path}`)));

  it.each([
    '/me',
    '/me/orders?page=1&limit=10',
    '/me/orders/SC100123',
    '/me/addresses',
    '/me/wishlist',
    '/me/notifications?page=1',
    '/me/returns?page=1',
    '/me/affiliate',
    '/cart',
    '/checkout/quote',
    '/checkout/payment-methods',
    '/orders/track?code=SC100123&phone=%2B8801712345678',
    '/auth/refresh',
    '/payments/SC100123/initiate',
    '/admin/orders',
  ])('never keeps %s, which belongs to one shopper', (path) => {
    expect(isKept(path)).toBe(false);
  });

  it.each([
    '/home?platform=web',
    '/categories',
    '/categories/bras',
    '/collections/new',
    '/products?category=bras&page=2',
    '/products/soft-bra',
    '/products/soft-bra/related',
    '/search/suggest?q=bra',
    '/locations/divisions',
    '/locations/areas?district=4',
    '/pages/privacy',
    '/faqs',
    '/blog/posts?page=1',
    '/blog/posts/sizes',
    '/settings/public',
  ])('keeps %s for a weak connection', (path) => {
    expect(isKept(path)).toBe(true);
  });

  it.each(['/admin', '/admin/', '/admin/login', '/admin/orders/SC100123'])(
    'leaves %s to the admin',
    (path) => {
      expect(opensShop(path)).toBe(false);
    },
  );

  it.each(['/', '/shop', '/product/soft-bra', '/administrator'])('opens the shop at %s', (path) => {
    expect(opensShop(path)).toBe(true);
  });
});
