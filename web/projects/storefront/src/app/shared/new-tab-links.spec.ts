/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const PROJECTS = resolve(process.cwd(), 'projects');

/** Start tags of links; a quoted value may contain ">". */
const LINK_TAG = /<a\b(?:"[^"]*"|[^">])*>/g;

function newTabLinks(app: string): readonly string[] {
  const folder = join(PROJECTS, app, 'src/app');
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(ts|html)$/.test(file) && !file.endsWith('.spec.ts'))
    .flatMap((file) =>
      (readFileSync(join(folder, file), 'utf8').match(LINK_TAG) ?? [])
        .filter((tag) => tag.includes('target="_blank"'))
        .map((tag) => `${file}: ${tag.replace(/\s+/g, ' ')}`),
    );
}

// Reads the whole source tree, which takes long on a slow disk.
describe.each(['storefront', 'admin'])('links that open a new tab in the %s', (app) => {
  it('tell the other site nothing about this one', { timeout: 30_000 }, () => {
    const links = newTabLinks(app);

    expect(links.length).toBeGreaterThan(0);
    expect(links.filter((tag) => !tag.includes('rel="noopener noreferrer"'))).toEqual([]);
  });
});
