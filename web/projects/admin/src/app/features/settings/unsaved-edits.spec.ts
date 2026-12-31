import { describe, expect, it } from 'vitest';

import { Setting } from '../../core/admin.types';
import { SettingDraft, draftsAfterReload, parseSettingValue, withEdits } from './unsaved-edits';

describe('withEdits', () => {
  const before = { name: 'Rosalie', links: { ios: '', android: 'a' } };

  it('shows what is saved now where nobody typed', () => {
    const now = { name: 'Rosalie Dhaka', links: { ios: 'i', android: 'a' } };

    expect(withEdits(now, before, before)).toEqual(now);
  });

  it('keeps each field that was changed and not saved', () => {
    const now = { name: 'Rosalie Dhaka', links: { ios: 'i', android: 'a' } };
    const edited = { name: 'Rosalie', links: { ios: '', android: 'typed' } };

    expect(withEdits(now, before, edited)).toEqual({
      name: 'Rosalie Dhaka',
      links: { ios: 'i', android: 'typed' },
    });
  });
});

describe('draftsAfterReload', () => {
  const saved = (key: string, value: unknown): Setting => ({ key, value, is_public: true });
  const draft = (key: string, text: string, changes: Partial<SettingDraft> = {}): SettingDraft => ({
    key,
    text,
    is_public: true,
    isNew: false,
    ...changes,
  });
  const before = [saved('fees', 1), saved('note', 'old')];

  it('starts with the saved settings', () => {
    expect(draftsAfterReload(before, [], [])).toEqual([draft('fees', '1'), draft('note', '"old"')]);
  });

  it('shows new values, but not over unsaved changes', () => {
    const now = [saved('fees', 2), saved('note', 'new')];
    const drafts = [draft('fees', '1'), draft('note', '"half ty')];

    expect(draftsAfterReload(now, before, drafts)).toEqual([
      draft('fees', '2'),
      draft('note', '"half ty'),
    ]);
  });

  it('keeps an unsaved change of who can read a setting', () => {
    const drafts = [draft('fees', '1', { is_public: false }), draft('note', '"old"')];

    expect(draftsAfterReload(before, before, drafts)[0].is_public).toBe(false);
  });

  it('treats a draft as saved once the server has the same value', () => {
    const drafts = [draft('fees', '{"a":1}'), draft('gift', '"x"', { isNew: true })];
    const now = [saved('fees', { a: 1 }), saved('gift', 'x')];

    expect(draftsAfterReload(now, before, drafts)).toEqual([
      draft('fees', '{\n  "a": 1\n}'),
      draft('gift', '"x"'),
    ]);
  });

  it('knows a saved draft again when the database has reordered its fields', () => {
    const drafts = [draft('gift', '{"bb":[{"y":1,"x":2}],"a":2}', { isNew: true })];
    const now = [...before, saved('gift', { a: 2, bb: [{ x: 2, y: 1 }] })];

    const after = draftsAfterReload(now, before, drafts);

    expect(after.map((d) => [d.key, d.isNew])).toEqual([
      ['fees', false],
      ['note', false],
      ['gift', false],
    ]);
  });

  it.each(['{"a":2}', '{"a":2,"b":null,"c":1}', '{"a":2,"b":[1]}', '[2,1]'])(
    'does not take %s for something else that is saved',
    (text) => {
      const now = [saved('gift', text === '[2,1]' ? [1, 2] : { a: 2, b: null })];
      expect(draftsAfterReload(now, [], [draft('gift', text)])[0].text).toBe(text);
    },
  );

  it('keeps an added setting on top until it is saved', () => {
    const added = draft('', '""', { isNew: true });

    expect(draftsAfterReload(before, before, [added]).map((d) => d.key)).toEqual([
      '',
      'fees',
      'note',
    ]);
  });
});

describe('parseSettingValue', () => {
  it('reads JSON and refuses anything else', () => {
    expect(parseSettingValue('{"a": 1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseSettingValue('{a: 1}')).toEqual({ ok: false });
  });
});
