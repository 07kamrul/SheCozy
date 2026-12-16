import { describe, expect, it } from 'vitest';

import {
  EMPTY_INTEGRATIONS,
  IntegrationsForm,
  changedIntegrationSettings,
  integrationsFromSettings,
  integrationsToSettings,
  validateIntegrations,
} from './integrations.logic';

const filled: IntegrationsForm = {
  ...EMPTY_INTEGRATIONS,
  whatsapp_number: '+8801711000000',
  ga4_measurement_id: 'G-ABC123',
  app_links: { android: 'https://play.google.com/store/apps/x', ios: '' },
  features: { image_search: true, compare: false, messenger_chat: true },
};

describe('integrationsFromSettings', () => {
  it('reads known keys and defaults the rest', () => {
    // Arrange
    const settings = [
      { key: 'whatsapp_number', value: '+8801711000000', is_public: true },
      { key: 'features', value: { compare: true }, is_public: true },
      { key: 'social_links', value: { instagram: 'https://instagram.com/shecozy' }, is_public: true },
      { key: 'unrelated', value: 1, is_public: false },
    ];
    // Act
    const form = integrationsFromSettings(settings);
    // Assert
    expect(form.whatsapp_number).toBe('+8801711000000');
    expect(form.features).toEqual({ image_search: false, compare: true, messenger_chat: false });
    expect(form.social_links.instagram).toBe('https://instagram.com/shecozy');
    expect(form.social_links.facebook).toBe('');
    expect(form.meta_pixel_id).toBe('');
  });

  it('ignores values of the wrong shape', () => {
    const form = integrationsFromSettings([
      { key: 'ga4_measurement_id', value: 42, is_public: true },
      { key: 'app_links', value: 'nope', is_public: true },
    ]);
    expect(form.ga4_measurement_id).toBe('');
    expect(form.app_links).toEqual({ android: '', ios: '' });
  });
});

describe('validateIntegrations', () => {
  it('accepts an empty form and a well-formed one', () => {
    expect(validateIntegrations(EMPTY_INTEGRATIONS)).toEqual({});
    expect(validateIntegrations(filled)).toEqual({});
  });

  it('flags malformed ids and non-https links', () => {
    // Act
    const errors = validateIntegrations({
      ...EMPTY_INTEGRATIONS,
      whatsapp_number: '01711-abc',
      messenger_page_id: 'my page',
      ga4_measurement_id: 'UA-1234',
      meta_pixel_id: 'px',
      app_links: { android: 'http://play.google.com', ios: '' },
      social_links: { ...EMPTY_INTEGRATIONS.social_links, tiktok: 'tiktok.com/@x' },
      social_login: { google_client_id: 'abc', facebook_app_id: '12ab' },
    });
    // Assert
    expect(Object.keys(errors).sort()).toEqual([
      'app_links.android',
      'ga4_measurement_id',
      'messenger_page_id',
      'meta_pixel_id',
      'social_links.tiktok',
      'social_login.facebook_app_id',
      'social_login.google_client_id',
      'whatsapp_number',
    ]);
  });
});

describe('integrationsToSettings', () => {
  it('produces one public setting per key with nulls for blanks', () => {
    // Act
    const settings = integrationsToSettings(filled);
    const byKey = Object.fromEntries(settings.map((s) => [s.key, s.value]));
    // Assert
    expect(settings).toHaveLength(8);
    expect(byKey['whatsapp_number']).toBe('+8801711000000');
    expect(byKey['meta_pixel_id']).toBeNull();
    expect(byKey['app_links']).toEqual({ android: 'https://play.google.com/store/apps/x', ios: null });
    expect(byKey['features']).toEqual({ image_search: true, compare: false, messenger_chat: true });
  });
});

describe('changedIntegrationSettings', () => {
  it('returns only keys whose value differs', () => {
    const changed = changedIntegrationSettings(EMPTY_INTEGRATIONS, filled);
    expect(changed.map((s) => s.key).sort()).toEqual([
      'app_links',
      'features',
      'ga4_measurement_id',
      'whatsapp_number',
    ]);
    expect(changedIntegrationSettings(filled, filled)).toEqual([]);
  });
});
