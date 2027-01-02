const NEUTRAL = 'bg-gray-100 text-gray-700';
const LOOKS: Readonly<Record<string, string>> = {
  requested: 'bg-warning-soft text-warning',
  approved: 'bg-brand-100 text-plum',
  rejected: 'bg-error-soft text-error',
  received: 'bg-brand-100 text-plum',
  refunded: 'bg-success-soft text-success',
  completed: 'bg-success-soft text-success',
  closed: NEUTRAL,
};

/** Colours of the badge that shows the state of a return. Its words are in RETURN_STATUS. */
export function returnStatusLook(status: string): string {
  return LOOKS[status] ?? NEUTRAL;
}
