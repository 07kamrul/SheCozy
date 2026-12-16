import { describe, expect, it } from 'vitest';

import {
  BroadcastForm,
  EMPTY_BROADCAST,
  parseUserIds,
  toBroadcastPayload,
  toggleChannel,
  validateBroadcast,
} from './broadcast.logic';

const valid: BroadcastForm = { ...EMPTY_BROADCAST, title: 'Eid sale', body: 'Up to 50% off' };

describe('parseUserIds', () => {
  it('splits on commas, spaces and newlines and dedupes', () => {
    // Act
    const result = parseUserIds('1, 2\n3 2,,');
    // Assert
    expect(result).toEqual({ ids: [1, 2, 3], invalid: [] });
  });

  it('reports tokens that are not positive integers', () => {
    expect(parseUserIds('4, abc, -1, 0, 5.5').invalid).toEqual(['abc', '-1', '0', '5.5']);
  });
});

describe('validateBroadcast', () => {
  it('accepts a minimal broadcast to everyone', () => {
    expect(validateBroadcast(valid)).toEqual({});
  });

  it('requires title and body within limits', () => {
    // Arrange
    const form = { ...valid, title: ' ', body: 'x'.repeat(501) };
    // Act
    const errors = validateBroadcast(form);
    // Assert
    expect(errors.title).toBeDefined();
    expect(errors.body).toBeDefined();
    expect(validateBroadcast({ ...valid, title: 'x'.repeat(121) }).title).toBeDefined();
  });

  it('only allows relative or https links', () => {
    expect(validateBroadcast({ ...valid, link_url: '/collections/eid' }).link_url).toBeUndefined();
    expect(validateBroadcast({ ...valid, link_url: 'https://x.com/a' }).link_url).toBeUndefined();
    expect(validateBroadcast({ ...valid, link_url: 'http://x.com' }).link_url).toBeDefined();
    expect(validateBroadcast({ ...valid, link_url: '//evil.com' }).link_url).toBeDefined();
    expect(validateBroadcast({ ...valid, link_url: 'javascript:alert(1)' }).link_url).toBeDefined();
  });

  it('requires at least one channel', () => {
    expect(validateBroadcast({ ...valid, channels: [] }).channels).toBeDefined();
  });

  it('requires valid user ids for the user_ids audience', () => {
    const base = { ...valid, audience: 'user_ids' as const };
    expect(validateBroadcast({ ...base, user_ids_text: '' }).user_ids_text).toBeDefined();
    expect(validateBroadcast({ ...base, user_ids_text: '1, x' }).user_ids_text).toBeDefined();
    expect(validateBroadcast({ ...base, user_ids_text: '1, 2' }).user_ids_text).toBeUndefined();
  });
});

describe('toBroadcastPayload', () => {
  it('omits user ids and empty link for segment audiences', () => {
    // Act
    const payload = toBroadcastPayload({ ...valid, title: ' Eid sale ', user_ids_text: '1' });
    // Assert
    expect(payload).toEqual({
      title: 'Eid sale',
      body: 'Up to 50% off',
      audience: 'all',
      channels: ['in_app'],
    });
  });

  it('includes user ids and link when given', () => {
    const payload = toBroadcastPayload({
      ...valid,
      audience: 'user_ids',
      user_ids_text: '7 8',
      link_url: '/sale',
      channels: ['in_app', 'push'],
    });
    expect(payload.user_ids).toEqual([7, 8]);
    expect(payload.link_url).toBe('/sale');
    expect(payload.channels).toEqual(['in_app', 'push']);
  });
});

describe('toggleChannel', () => {
  it('adds and removes without mutating', () => {
    // Arrange
    const original = ['in_app'] as const;
    // Act
    const added = toggleChannel(original, 'push', true);
    const removed = toggleChannel(added, 'in_app', false);
    // Assert
    expect(added).toEqual(['in_app', 'push']);
    expect(removed).toEqual(['push']);
    expect(original).toEqual(['in_app']);
    expect(toggleChannel(added, 'push', true)).toEqual(['in_app', 'push']);
  });
});
