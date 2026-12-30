const CUPS = ['', 'aa', 'a', 'b', 'c', 'd', 'dd', 'ddd', 'e', 'f', 'ff', 'g', 'h'];
const LETTERS = ['xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', 'xxxl', 'xxxxl', 'xxxxxl'];
const LETTERS_FROM = 100_000;
const UNKNOWN = 200_000;

/** 34B → by band, then cup; M → by letter; anything else (free size, names) comes last. */
function rank(label: string): number {
  const [first] = label
    .trim()
    .toLowerCase()
    .split(/[\s/-]/);
  const band = /^(\d{2,3})([a-z]{0,3})$/.exec(first);
  if (band) return Number(band[1]) * CUPS.length + Math.max(0, CUPS.indexOf(band[2]));
  const letters = first.replace(/^(\d)xl$/, (_, count: string) => 'x'.repeat(Number(count)) + 'l');
  const index = LETTERS.indexOf(letters);
  return index < 0 ? UNKNOWN : LETTERS_FROM + index;
}

/** The items in the order shoppers expect sizes: 32B, 34A, 34B, then S, M, L, then free size. */
export function inSizeOrder<T>(items: readonly T[], label: (item: T) => string): T[] {
  return [...items].sort((a, b) => rank(label(a)) - rank(label(b)));
}
