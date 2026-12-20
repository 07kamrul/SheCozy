import { describe, expect, it } from 'vitest';

import { Setting } from '../../core/admin.types';
import {
  changedStoreSetupSettings,
  rawStoreSetup,
  storeSetupFromSettings,
} from './store-setup.logic';

describe('store-setup logic', () => {
  it('reads defaults when settings are absent and hydrates existing values', () => {
    const defaults = storeSetupFromSettings([]);
    expect(defaults.store.name_en).toBe('SheCozy');
    expect(defaults.policies.return_days).toBe(3);
    expect(defaults.policies.discreet_packaging).toBe(true);

    const existing: Setting[] = [
      { key: 'store', value: { name_en: 'SheCozy BD', phone: '+8809638078908' }, is_public: true },
      { key: 'policies', value: { return_days: 7 }, is_public: true },
    ];
    const parsed = storeSetupFromSettings(existing);
    expect(parsed.store.name_en).toBe('SheCozy BD');
    expect(parsed.store.phone).toBe('+8809638078908');
    expect(parsed.policies.return_days).toBe(7);
  });

  it('emits only changed setting keys with visibility flags', () => {
    const orig = storeSetupFromSettings([]);
    const next = { ...orig, policies: { ...orig.policies, return_days: 5 } };
    const diff = changedStoreSetupSettings(orig, next);
    expect(diff.map((d) => [d.key, d.isPublic])).toEqual([['policies', true]]);
  });

  it('preserves stored keys the form does not edit when saving', () => {
    const settings: Setting[] = [
      { key: 'store', value: { name_en: 'SheCozy', logo_url: '/logo.png' }, is_public: true },
    ];
    const orig = storeSetupFromSettings(settings);
    const next = { ...orig, store: { ...orig.store, name_en: 'SheCozy BD' } };
    const [change] = changedStoreSetupSettings(orig, next, rawStoreSetup(settings));
    expect(change.value).toMatchObject({ name_en: 'SheCozy BD', logo_url: '/logo.png' });
  });
});
