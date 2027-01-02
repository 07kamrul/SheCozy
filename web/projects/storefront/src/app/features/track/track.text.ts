import { Message } from '../../core/i18n/message';

export const TRACK_TEXT = {
  deliveringTo: { en: 'Delivering to {place}', bn: 'ডেলিভারি হবে: {place}' },
} as const satisfies Record<string, Message>;
