import { describe, expect, it } from 'vitest';

import { DEFAULT_BRAND } from '@shecozy/core/brand';
import { Setting } from '../../core/admin.types';
import {
  changedStoreSetupSettings,
  rawStoreSetup,
  storeSetupFromSettings,
  validateStore,
} from './store-setup.logic';

const saved = (value: Record<string, unknown>): Setting[] => [{ key: 'store', value, is_public: true }];

describe('store profile form', () => {
  it('starts without contacts instead of suggesting made-up ones', () => {
    const { store } = storeSetupFromSettings([]);

    expect([store.phone, store.email, store.address, store.address_bn]).toEqual(['', '', '', '']);
  });

  it('clears the made-up phone number that older versions saved', () => {
    expect(storeSetupFromSettings(saved({ phone: '+8801700000000' })).store.phone).toBe('');
    expect(storeSetupFromSettings(saved({ phone: '+8801811111111' })).store.phone).toBe('+8801811111111');
  });

  it('shows saved branding and leaves the rest blank, so the website keeps using its defaults', () => {
    const { store } = storeSetupFromSettings(saved({ name_en: 'Rosalie', seo_title: 'Soft things' }));

    expect(store).toMatchObject({ name_en: 'Rosalie', name_bn: DEFAULT_BRAND.name_bn, seo_title: 'Soft things' });
    expect([store.tagline_en, store.logo_url, store.seo_description]).toEqual(['', '', '']);
  });

  it('saves the whole profile as one public setting', () => {
    const settings = saved({ name_en: 'SheCozy', custom: 'kept' });
    const original = storeSetupFromSettings(settings);
    const next = { ...original, store: { ...original.store, logo_url: '/media/brand/a.webp' } };

    const changes = changedStoreSetupSettings(original, next, rawStoreSetup(settings));

    expect(changes.map((c) => [c.key, c.isPublic])).toEqual([['store', true]]);
    expect(changes[0].value).toMatchObject({ logo_url: '/media/brand/a.webp', custom: 'kept' });
  });
});

describe('validateStore', () => {
  const store = storeSetupFromSettings([]).store;

  it('accepts blank optional fields', () => {
    expect(validateStore(store)).toEqual({});
  });

  it('needs a name', () => {
    expect(validateStore({ ...store, name_en: '  ' })).toHaveProperty('name_en');
  });

  it.each([
    ['phone', 'call me', '+880 1811-111111'],
    ['email', 'care(at)shop', 'care@shop.com.bd'],
    ['logo_url', 'javascript:alert(1)', '/media/brand/logo.webp'],
    ['favicon_url', 'http://shop.test/i.png', 'https://shop.test/i.png'],
    ['color_button', 'pink', '#A8405A'],
  ] as const)('checks %s', (key, wrong, right) => {
    expect(validateStore({ ...store, [key]: wrong })).toHaveProperty(key);
    expect(validateStore({ ...store, [key]: right })).toEqual({});
  });
});
