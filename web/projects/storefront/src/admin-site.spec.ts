/// <reference types="node" />
import express from 'express';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { ADMIN_HEADERS, adminSite } from './admin-site';

/** Tests run from web/. */
const read = (path: string): string => readFileSync(resolve(process.cwd(), path), 'utf8');

/** The policy as directive -> sources. */
function policyOf(value: string): ReadonlyMap<string, readonly string[]> {
  const directives = value.split(';').map((part) => part.trim().split(/\s+/));
  return new Map(directives.map(([name, ...sources]) => [name, sources]));
}

function inlineScripts(source: string): readonly string[] {
  return [...source.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, script]) => script);
}

const hashOf = (script: string): string =>
  `'sha256-${createHash('sha256').update(script).digest('base64')}'`;

describe('the admin under /admin', () => {
  let folder: string;
  let server: Server;
  let origin: string;

  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), 'sc-admin-'));
    writeFileSync(join(folder, 'index.html'), 'admin page');
    writeFileSync(join(folder, 'main-ABCD1234.js'), 'admin script');
    const app = express();
    app.use('/admin', adminSite(folder));
    app.use((_req, res) => void res.send('shop page'));
    server = app.listen(0, '127.0.0.1');
    await new Promise((done) => server.once('listening', done));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => {
    server.close();
    rmSync(folder, { recursive: true });
  });

  it.each(['/admin', '/admin/', '/admin/login?returnUrl=%2Forders', '/admin/orders/SC100123'])(
    'opens the admin at %s, always in its newest version',
    async (path) => {
      const res = await fetch(origin + path);

      expect(res.status).toBe(200);
      expect(await res.text()).toBe('admin page');
      expect(res.headers.get('cache-control')).toBe('no-cache');
    },
  );

  it('lets browsers keep files whose name changes with their content', async () => {
    const res = await fetch(`${origin}/admin/main-ABCD1234.js`);

    expect(await res.text()).toBe('admin script');
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  });

  it('answers 404 for a missing file instead of a page', async () => {
    expect((await fetch(`${origin}/admin/main-OLD00000.js`)).status).toBe(404);
  });

  it.each(['/', '/administrator', '/shop'])('leaves %s to the shop', async (path) => {
    const res = await fetch(origin + path);

    expect(await res.text()).toBe('shop page');
    expect(res.headers.get('x-robots-tag')).toBeNull();
  });

  it.each(['/admin', '/admin/main-ABCD1234.js', '/admin/missing.js'])(
    'sends every security header with %s',
    async (path) => {
      const { headers } = await fetch(origin + path);

      for (const [name, value] of Object.entries(ADMIN_HEADERS)) {
        expect(headers.get(name)).toBe(value);
      }
    },
  );

  it('keeps search engines and other sites out', () => {
    expect(ADMIN_HEADERS).toMatchObject({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Robots-Tag': 'noindex, nofollow',
    });
  });
});

describe('the content policy of the admin', () => {
  const policy = policyOf(ADMIN_HEADERS['Content-Security-Policy']);

  it('runs only its own scripts', () => {
    const scripts = policy.get('script-src') ?? [];

    expect(scripts).toContain("'self'");
    expect(scripts.filter((s) => s !== "'self'" && !s.startsWith("'sha256-"))).toEqual([]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'self'"]);
  });

  it('cannot be shown inside another site', () => {
    expect(policy.get('frame-ancestors')).toEqual(["'none'"]);
  });

  it.each([
    ['parcel label', 'projects/admin/src/app/features/orders/order-detail.page.ts'],
    ['invoice', '../backend/app/modules/orders/admin_router.py'],
  ])('lets the %s open the print dialog by itself', (_, file) => {
    // Both open from the admin as blob: pages, which follow the admin's policy.
    const scripts = inlineScripts(read(file));

    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) expect(policy.get('script-src')).toContain(hashOf(script));
  });
});

describe('the admin build', () => {
  const { projects } = JSON.parse(read('angular.json')) as {
    projects: { admin: { architect: { build: { configurations: Record<string, unknown> } } } };
  };
  const production = projects.admin.architect.build.configurations['production'];

  it('looks for its files and pages under /admin/', () => {
    expect(production).toMatchObject({ baseHref: '/admin/' });
  });

  it('gets its stylesheet without an inline script, which the policy would block', () => {
    expect(production).toMatchObject({
      optimization: { scripts: true, styles: { minify: true, inlineCritical: false } },
    });
    expect(read('projects/admin/src/index.html')).not.toMatch(/<script|\son\w+=/);
  });
});
