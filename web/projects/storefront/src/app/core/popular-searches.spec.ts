import { POPULAR_SEARCHES, popularSearches, searchWords } from './popular-searches';

describe('popularSearches', () => {
  it('finds them by words in either language', () => {
    expect(popularSearches('Cotton').map(({ en }) => en)).toEqual(['cotton bra']);
    expect(popularSearches('কটন').map(({ en }) => en)).toEqual(['cotton bra']);
  });

  it('finds a word however the keyboard stores its letters', () => {
    const typed = 'নাইটওয়্যার'.normalize('NFD');
    expect(popularSearches(typed).map(({ en }) => en)).toEqual(['nightwear']);
    // Most Bangla keyboards write this letter as one character.
    expect(popularSearches('নাইটও\u09df').map(({ en }) => en)).toEqual(['nightwear']);
  });

  it('waits for two letters and lists only a few', () => {
    expect(popularSearches('b')).toEqual([]);
    expect(popularSearches(' ')).toEqual([]);
    expect(popularSearches('bra')).toHaveLength(4);
  });
});

describe('searchWords', () => {
  it('knows a popular search in both languages', () => {
    expect(searchWords('padded bra')).toEqual({ en: 'padded bra', bn: 'প্যাডেড ব্রা' });
  });

  it('leaves the words of a shopper as they typed them', () => {
    expect(searchWords('Lace top')).toEqual({ en: 'Lace top', bn: 'Lace top' });
  });

  it('has each search only once', () => {
    expect(new Set(POPULAR_SEARCHES.map(({ bn }) => bn)).size).toBe(POPULAR_SEARCHES.length);
  });
});
