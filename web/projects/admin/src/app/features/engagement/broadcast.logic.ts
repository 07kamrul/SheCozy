export type BroadcastAudience = 'all' | 'customers_with_orders' | 'user_ids';
export type BroadcastChannel = 'in_app' | 'push';

export const TITLE_MAX = 120;
export const BODY_MAX = 500;

export const AUDIENCES: readonly { value: BroadcastAudience; label: string }[] = [
  { value: 'all', label: 'All customers' },
  { value: 'customers_with_orders', label: 'Customers with at least one order' },
  { value: 'user_ids', label: 'Specific user IDs' },
];

export const CHANNELS: readonly { value: BroadcastChannel; label: string }[] = [
  { value: 'in_app', label: 'In-app inbox' },
  { value: 'push', label: 'Push notification' },
];

export interface BroadcastForm {
  title: string;
  body: string;
  link_url: string;
  audience: BroadcastAudience;
  user_ids_text: string;
  channels: readonly BroadcastChannel[];
}

export interface BroadcastInput {
  title: string;
  body: string;
  link_url?: string;
  audience: BroadcastAudience;
  user_ids?: number[];
  channels: BroadcastChannel[];
}

export const EMPTY_BROADCAST: BroadcastForm = {
  title: '',
  body: '',
  link_url: '',
  audience: 'all',
  user_ids_text: '',
  channels: ['in_app'],
};

export type BroadcastErrors = Partial<Record<keyof BroadcastForm, string>>;

const POSITIVE_INT = /^[1-9]\d*$/;
/** Relative storefront path ("/sale", not "//host") or an https URL. */
const LINK_PATTERN = /^(\/(?!\/)\S*|https:\/\/\S+)$/;

export function parseUserIds(text: string): { ids: number[]; invalid: string[] } {
  const tokens = text.split(/[\s,]+/).filter(Boolean);
  const invalid = tokens.filter((t) => !POSITIVE_INT.test(t));
  const ids = [...new Set(tokens.filter((t) => POSITIVE_INT.test(t)).map(Number))];
  return { ids, invalid };
}

function userIdsError(text: string): string | undefined {
  const { ids, invalid } = parseUserIds(text);
  if (invalid.length) return `Not valid user IDs: ${invalid.slice(0, 5).join(', ')}`;
  if (!ids.length) return 'Enter at least one user ID';
  return undefined;
}

export function validateBroadcast(f: BroadcastForm): BroadcastErrors {
  const title = f.title.trim();
  const body = f.body.trim();
  const link = f.link_url.trim();
  const errors: BroadcastErrors = {};
  if (!title) errors.title = 'Title is required';
  else if (title.length > TITLE_MAX) errors.title = `Keep it under ${TITLE_MAX} characters`;
  if (!body) errors.body = 'Message is required';
  else if (body.length > BODY_MAX) errors.body = `Keep it under ${BODY_MAX} characters`;
  if (link && !LINK_PATTERN.test(link))
    errors.link_url = 'Use a storefront path like /sale or an https:// link';
  if (!f.channels.length) errors.channels = 'Pick at least one channel';
  if (f.audience === 'user_ids') {
    const err = userIdsError(f.user_ids_text);
    if (err) errors.user_ids_text = err;
  }
  return errors;
}

export function toBroadcastPayload(f: BroadcastForm): BroadcastInput {
  const link = f.link_url.trim();
  return {
    title: f.title.trim(),
    body: f.body.trim(),
    audience: f.audience,
    channels: [...f.channels],
    ...(link ? { link_url: link } : {}),
    ...(f.audience === 'user_ids' ? { user_ids: parseUserIds(f.user_ids_text).ids } : {}),
  };
}

export function toggleChannel(
  channels: readonly BroadcastChannel[],
  channel: BroadcastChannel,
  on: boolean,
): BroadcastChannel[] {
  const without = channels.filter((c) => c !== channel);
  return on ? [...without, channel] : without;
}
