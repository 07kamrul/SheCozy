export type Locale = 'en' | 'bn';

/** A text in both languages. A page keeps its own in a file beside it (`*.text.ts`), which loads with the page. */
export interface Message {
  readonly en: string;
  readonly bn: string;
}

/** A text of the API, whose Bangla version may be missing. */
export function bothOf(en: string, bn?: string | null): Message {
  return { en, bn: bn || en };
}

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

/** Writes the digits of a number as the language does: 12 is "১২" in Bangla. */
export function localDigits(value: string | number, locale: Locale): string {
  const text = String(value);
  return locale === 'bn' ? text.replace(/\d/g, (digit) => BANGLA_DIGITS[Number(digit)]) : text;
}

/** The other way round, for numbers that a shopper types on a Bangla keyboard: "০১৭" is "017". */
export function normalizeDigits(text: string): string {
  return text.replace(/[০-৯]/g, (digit) => String(BANGLA_DIGITS.indexOf(digit)));
}
