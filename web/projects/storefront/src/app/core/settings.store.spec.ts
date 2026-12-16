import { describe, expect, it } from 'vitest';

import { DEFAULT_SETTINGS, normalizeSettings } from './settings.store';

describe('normalizeSettings', () => {
  it('returns defaults for missing or invalid payloads', () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('oops')).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps known string keys and trims them', () => {
    const s = normalizeSettings({ whatsapp_number: ' 01700000000 ', messenger_page_id: 'shecozy' });
    expect(s.whatsapp_number).toBe('01700000000');
    expect(s.messenger_page_id).toBe('shecozy');
  });

  it('coerces non-string values to empty strings', () => {
    const s = normalizeSettings({ whatsapp_number: 42, ga4_measurement_id: null });
    expect(s.whatsapp_number).toBe('');
    expect(s.ga4_measurement_id).toBe('');
  });

  it('reads feature flags as strict booleans', () => {
    const s = normalizeSettings({ features: { messenger_chat: true, compare: 'yes' } });
    expect(s.features).toEqual({ image_search: false, compare: false, messenger_chat: true });
  });

  it('merges nested link maps over defaults', () => {
    const s = normalizeSettings({ social_links: { facebook: 'https://fb.com/x', tiktok: 5 } });
    expect(s.social_links.facebook).toBe('https://fb.com/x');
    expect(s.social_links.tiktok).toBe('');
    expect(s.app_links).toEqual({ android: '', ios: '' });
  });

  it('keeps the raw payload for keys it does not model', () => {
    const s = normalizeSettings({ hotline: '123' });
    expect(s.raw['hotline']).toBe('123');
  });

  it('reads social login client ids', () => {
    const s = normalizeSettings({ social_login: { google_client_id: ' g-id ', facebook_app_id: 7 } });
    expect(s.social_login).toEqual({ google_client_id: 'g-id', facebook_app_id: '' });
  });
});
