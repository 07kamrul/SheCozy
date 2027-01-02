import { translate } from '../../core/i18n.store';
import { MessageKey } from '../../core/i18n/en';
import { Message } from '../../core/i18n/message';

/** Mirrors backend QuestionCreate: question 5–1000 chars; guest_name 2–80 chars for guests. */
export const QUESTION_MIN = 5;
export const QUESTION_MAX = 1000;
export const NAME_MIN = 2;
export const NAME_MAX = 80;

export interface QuestionDraft {
  question: string;
  name: string;
}

const withCount = (key: MessageKey, count: number): Message => ({
  en: translate('en', key, { count }),
  bn: translate('bn', key, { count }),
});

/** Returns a user-facing error message, or null when the draft can be submitted. */
export function validateQuestion(draft: QuestionDraft, isGuest: boolean): Message | null {
  const question = draft.question.trim();
  if (question.length < QUESTION_MIN) return withCount('qa.tooShort', QUESTION_MIN);
  if (question.length > QUESTION_MAX) return withCount('qa.tooLong', QUESTION_MAX);
  if (isGuest) {
    const name = draft.name.trim();
    if (name.length < NAME_MIN || name.length > NAME_MAX)
      return withCount('qa.needsName', NAME_MIN);
  }
  return null;
}
