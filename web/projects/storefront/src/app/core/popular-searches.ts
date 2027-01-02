import { Message } from './i18n/message';

/** What shoppers often look for. The shop finds the products by the English words. */
export const POPULAR_SEARCHES: readonly Message[] = [
  { en: 'teenager bra', bn: 'টিনেজ ব্রা' },
  { en: 'padded bra', bn: 'প্যাডেড ব্রা' },
  { en: 'push up bra', bn: 'পুশ আপ ব্রা' },
  { en: 'strapless bra', bn: 'স্ট্র্যাপলেস ব্রা' },
  { en: 'silicon bra', bn: 'সিলিকন ব্রা' },
  { en: 'bra panty set', bn: 'ব্রা প্যান্টি সেট' },
  { en: 'cotton bra', bn: 'কটন ব্রা' },
  { en: 'nightwear', bn: 'নাইটওয়্যার' },
  { en: 'panty', bn: 'প্যান্টি' },
  { en: 'shapewear', bn: 'শেপওয়্যার' },
];

/** The fewest letters that are worth a suggestion. */
export const MIN_QUERY = 2;
const MAX_POPULAR = 4;

/** The popular searches with the typed letters in them, in either language. */
export function popularSearches(typed: string): readonly Message[] {
  const letters = typed.normalize().trim().toLowerCase();
  if (letters.length < MIN_QUERY) return [];
  const isMatch = ({ en, bn }: Message): boolean => en.includes(letters) || bn.includes(letters);
  return POPULAR_SEARCHES.filter(isMatch).slice(0, MAX_POPULAR);
}

/** What a page was searched for, to show it: a popular search in both languages, the rest as typed. */
export function searchWords(query: string): Message {
  return POPULAR_SEARCHES.find(({ en }) => en === query) ?? { en: query, bn: query };
}
