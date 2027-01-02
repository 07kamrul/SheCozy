/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const APP = `${process.cwd()}/projects/storefront/src/app`;

/** Pipes and directives that come from Angular's own libraries, as they look in a template. */
const LIBRARY_PARTS =
  /\|\s*(?:async|date|number|percent|currency|json|keyvalue|slice|titlecase|uppercase|lowercase)\b|\b(?:ngSrc|ngClass|ngStyle|ngTemplateOutlet|ngComponentOutlet|routerLink(?:Active)?)\b/g;
const partsIn = (html: string): string[] => html.match(LIBRARY_PARTS) ?? [];

/** The templates of the app, those written inside a component too. */
function templates(): { path: string; html: string }[] {
  return readdirSync(APP, { recursive: true, encoding: 'utf8' })
    .filter((path) => /(?<!\.spec)\.(?:ts|html)$/.test(path))
    .map((path) => {
      const text = readFileSync(`${APP}/${path}`, 'utf8');
      const html = path.endsWith('.html') ? text : (/template: `([^`]*)`/.exec(text)?.[1] ?? '');
      return { path: path.replaceAll('\\', '/'), html };
    });
}

/** Takes the main parts of the `@defer` blocks out of a template. */
function split(html: string): { deferred: string; rest: string } {
  let deferred = '';
  let rest = html;
  for (let at = rest.indexOf('@defer'); at >= 0; at = rest.indexOf('@defer')) {
    const start = rest.indexOf('{', at);
    let end = start + 1;
    for (let open = 1; open > 0 && end < rest.length; end++) {
      if (rest[end] === '{') open++;
      if (rest[end] === '}') open--;
    }
    deferred += rest.slice(start, end);
    rest = rest.slice(0, at) + rest.slice(end);
  }
  return { deferred, rest };
}

// Reads the whole source tree, which takes long on a slow disk.
describe('deferred parts of a page', { timeout: 30_000 }, () => {
  it('are found, with what is around them', () => {
    const html =
      '<b>{{ a }}</b> @defer (on idle) { @if (b) { {{ c | async }} } } @placeholder { d }';
    const { deferred, rest } = split(html);
    expect(partsIn(deferred)).toEqual(['| async']);
    expect(rest).toBe('<b>{{ a }}</b>  @placeholder { d }');
  });

  it.each(['sc-cart-drawer', 'sc-quick-add-dialog', 'sc-image-search-dialog'])(
    'hold the %s, which no first page needs',
    (popUp) => {
      const app = templates().find(({ path }) => path === 'app.ts')!;
      const { deferred, rest } = split(app.html);
      expect(deferred).toContain(`<${popUp} />`);
      expect(rest).not.toContain(popUp);
    },
  );

  // What only a @defer block uses is loaded later, with an import of its own. For one pipe of Angular that is
  // the whole library, and it ends up in the first load of every page. Using it outside the block too avoids that.
  it('are not the only users of a pipe or directive from Angular', () => {
    const alone = templates().flatMap(({ path, html }) => {
      const { deferred, rest } = split(html);
      return partsIn(deferred)
        .filter((part) => !partsIn(rest).includes(part))
        .map((part) => `${path}: ${part}`);
    });
    expect(alone).toEqual([]);
  });
});
