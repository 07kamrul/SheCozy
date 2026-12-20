export type QuestionTab = 'pending' | 'published' | 'hidden' | 'all';

export const QUESTION_TABS: readonly { value: QuestionTab; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'published', label: 'Published' },
  { value: 'hidden', label: 'Hidden' },
  { value: 'all', label: 'All' },
];

const TAB_STATUS: Record<QuestionTab, string | null> = {
  pending: 'pending',
  published: 'published',
  hidden: 'rejected',
  all: null,
};

/** "Hidden" in the UI is the API's `rejected` moderation status. */
export function questionQuery(
  tab: QuestionTab,
  page: number,
  unansweredOnly = false,
): { status: string | null; page: number; unanswered?: boolean } {
  return unansweredOnly
    ? { status: TAB_STATUS[tab], page, unanswered: true }
    : { status: TAB_STATUS[tab], page };
}

/** The API cannot filter by answer, so "unanswered only" narrows the loaded page. */
export function visibleQuestions<T extends { answer: string | null }>(
  items: readonly T[],
  unansweredOnly: boolean,
): T[] {
  return unansweredOnly ? items.filter((q) => !q.answer?.trim()) : [...items];
}

export const COMMISSION_MAX = 50;
const COMMISSION_PATTERN = /^\d+(\.\d{1,2})?$/;

export function parseCommission(
  text: string,
): { ok: true; value: number | null } | { ok: false } {
  const t = text.trim();
  if (!t) return { ok: true, value: null };
  if (!COMMISSION_PATTERN.test(t)) return { ok: false };
  const value = Number(t);
  return value <= COMMISSION_MAX ? { ok: true, value } : { ok: false };
}

export function filenameFromDisposition(header: string | null, fallback: string): string {
  const match = header?.match(/filename="?([^";]+)"?/i);
  return match?.[1]?.trim() || fallback;
}
