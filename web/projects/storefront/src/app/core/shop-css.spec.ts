/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type App = 'storefront' | 'admin';

interface Workspace {
  readonly projects: Record<
    App,
    { readonly architect: { readonly build: { readonly options: { readonly styles: string[] } } } }
  >;
}

const read = (path: string): string => readFileSync(`${process.cwd()}/${path}`, 'utf8');
const workspace = JSON.parse(read('angular.json')) as Workspace;
const stylesOf = (app: App): string =>
  workspace.projects[app].architect.build.options.styles.map(read).join('\n');

// Tailwind collects class names from every file below web/, whichever of the two apps it builds.
describe('style sheet of the shop', () => {
  it('leaves out the classes of the admin, so work on the admin never makes the shop slower', () => {
    expect(stylesOf('storefront')).toContain("@source not '../../admin';");
  });

  it('keeps that rule out of the shared part, or the admin would lose its own classes', () => {
    expect(stylesOf('admin')).toContain("@import '../../storefront/src/styles.css';");
    expect(read('projects/storefront/src/styles.css')).not.toContain('@source');
  });

  it('never spreads the letters of a Bangla word, except the digits of a code being typed', () => {
    const rule = /^:lang\(bn\):not\(input\) \{\s*letter-spacing: normal;\s*\}$/m;
    expect(read('projects/storefront/src/styles.css')).toMatch(rule);
  });
});
