import { describe, expect, it } from 'vitest';

import { Setting } from '../../core/admin.types';
import { changedStoreSetupSettings, storeSetupFromSettings } from './store-setup.logic';

describe('store-setup logic', () => {
  it('reads defaults when settings are absent and hydrates existing values', () => {
    const defaults = storeSetupFromSettings([]);
    expect(defaults.store.name_en).toBe('SheCozy');
    expect(defaults.shipping.free_threshold).toBe(3000);
    expect(defaults.policies.discreet_packaging).toBe(true);

    const existing: Setting[] = [
      { key: 'store', value: { name_en: 'SheCozy BD', phone: '+8809638078908' }, is_public: true },
      { key: 'shipping', value: { free_threshold: 2500, cod_otp_threshold: 2000 }, is_public: false },
    ];
    const parsed = storeSetupFromSettings(existing);
    expect(parsed.store.name_en).toBe('SheCozy BD');
    expect(parsed.store.phone).toBe('+8809638078908');
    expect(parsed.shipping.free_threshold).toBe(2500);
  });

  it('emits only changed setting keys with appropriate visibility flags', () => {
    const orig = storeSetupFromSettings([]);
    const next = {
      ...orig,
      shipping: { ...orig.shipping, free_threshold: 2000 },
      announcement: { ...orig.announcement, text_en: 'Eid Sale 20% Off' },
    };
    const diff = changedStoreSetupSettings(orig, next);
    expect(diff.map((d) => [d.key, d.isPublic])).toEqual([
      ['shipping', false],
      ['announcement', true],
    ]);
  });
});
