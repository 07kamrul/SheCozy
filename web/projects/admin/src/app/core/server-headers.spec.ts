/// <reference types="node" />
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Tests run from web/, next to the server's settings. */
const read = (path: string): string => readFileSync(resolve(process.cwd(), path), 'utf8');

interface Header {
  readonly value: string;
  readonly isAlways: boolean;
}

/** What nginx adds to its answers. "always" means to error pages as well. */
function serverHeaders(conf: string): ReadonlyMap<string, Header> {
  const lines = conf.matchAll(/^\s*add_header\s+(\S+)\s+"([^"]*)"(\s+always)?;/gm);
  return new Map(
    [...lines].map(([, name, value, always]) => [name, { value, isAlways: !!always }]),
  );
}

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

describe('the admin web server', () => {
  const conf = read('nginx-admin.conf');
  const headers = serverHeaders(conf);
  const policy = policyOf(headers.get('Content-Security-Policy')?.value ?? '');

  it.each([
    ['X-Content-Type-Options', 'nosniff'],
    ['X-Frame-Options', 'DENY'],
    ['Referrer-Policy', 'strict-origin-when-cross-origin'],
    ['X-Robots-Tag', 'noindex, nofollow'],
  ])('sends %s: %s, on error pages too', (name, value) => {
    expect(headers.get(name)).toEqual({ value, isAlways: true });
  });

  it('sends a content policy, on error pages too', () => {
    expect(headers.get('Content-Security-Policy')?.isAlways).toBe(true);
  });

  it('sends them from every location', () => {
    // nginx forgets the server's headers in a location that adds one of its own.
    const locations = [...conf.matchAll(/location[^{]*\{([^}]*)\}/g)].map(([, body]) => body);

    expect(locations.length).toBeGreaterThan(0);
    for (const body of locations) expect(body).not.toContain('add_header');
  });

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

  it('gets its stylesheet without an inline script, which the policy would block', () => {
    const { projects } = JSON.parse(read('angular.json')) as {
      projects: { admin: { architect: { build: { configurations: Record<string, unknown> } } } };
    };

    expect(projects.admin.architect.build.configurations['production']).toMatchObject({
      optimization: { scripts: true, styles: { minify: true, inlineCritical: false } },
    });
    expect(read('projects/admin/src/index.html')).not.toMatch(/<script|\son\w+=/);
  });
});
