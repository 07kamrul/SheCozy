/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const LAYOUT = `${process.cwd()}/projects/storefront/src/app/layout`;

describe('install prompt', () => {
  it('stays below the open bag drawer, so it never covers the total in it', () => {
    const layer = (file: string, pattern: RegExp): number =>
      Number(pattern.exec(readFileSync(`${LAYOUT}/${file}`, 'utf8'))![1]);

    const prompt = layer('install-prompt.ts', /\bz-\[?(\d+)/);
    const drawer = layer('cart-drawer.ts', /fixed inset-0 z-\[?(\d+)/);

    expect(prompt).toBeLessThan(drawer);
  });
});
