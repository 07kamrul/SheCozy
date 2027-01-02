import { Message, bothOf } from '../../core/i18n/message';

/** What the API says for a shopper without a name (backend: ANONYMOUS in modules/reviews/service.py). */
const NO_NAME: Message = { en: 'Customer', bn: 'ক্রেতা' };

/** Who wrote a review or a question. Names stay as they were typed. */
export function authorName(name: string): Message {
  return name === NO_NAME.en ? NO_NAME : bothOf(name);
}
