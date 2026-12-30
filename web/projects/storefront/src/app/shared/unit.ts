import { MessageKey } from '../core/i18n/en';

const UNITS: Readonly<Record<string, MessageKey>> = {
  pcs: 'unit.pcs',
  set: 'unit.set',
  pair: 'unit.pair',
};

/** Text key for what a price is for: one piece, one set or one pair. */
export function unitKey(unit: string | null | undefined): MessageKey {
  return UNITS[unit ?? ''] ?? 'unit.pcs';
}
