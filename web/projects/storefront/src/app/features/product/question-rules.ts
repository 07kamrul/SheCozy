/** Mirrors backend QuestionCreate: question 5–1000 chars; guest_name 2–80 chars for guests. */
export const QUESTION_MIN = 5;
export const QUESTION_MAX = 1000;
export const NAME_MIN = 2;
export const NAME_MAX = 80;

export interface QuestionDraft {
  question: string;
  name: string;
}

/** Returns a user-facing error message, or null when the draft can be submitted. */
export function validateQuestion(draft: QuestionDraft, isGuest: boolean): string | null {
  const question = draft.question.trim();
  if (question.length < QUESTION_MIN) return `Please write at least ${QUESTION_MIN} characters.`;
  if (question.length > QUESTION_MAX)
    return `Please keep your question under ${QUESTION_MAX} characters.`;
  if (isGuest) {
    const name = draft.name.trim();
    if (name.length < NAME_MIN || name.length > NAME_MAX)
      return `Please enter your name (at least ${NAME_MIN} characters).`;
  }
  return null;
}
