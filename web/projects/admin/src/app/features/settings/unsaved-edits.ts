import { Setting } from '../../core/admin.types';

type Fields = Readonly<Record<string, unknown>>;

const isGroup = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A form after its settings were read again: every field shows what is saved now, except the ones
 * that staff changed since they were read `before`.
 */
export function withEdits<T extends object>(now: T, before: T, edited: T): T {
  const [was, is] = [before as Fields, edited as Fields];
  return Object.fromEntries(
    Object.entries(now).map(([key, value]) => {
      const [old, current] = [was[key], is[key]];
      if (isGroup(value) && isGroup(old) && isGroup(current))
        return [key, withEdits(value, old, current)];
      return [key, current === old ? value : current];
    }),
  ) as T;
}

export interface SettingDraft {
  key: string;
  text: string;
  is_public: boolean;
  isNew: boolean;
}

/** Parses the editor text as JSON. */
export function parseSettingValue(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

const draftOf = ({ key, value, is_public }: Setting): SettingDraft => ({
  key,
  text: JSON.stringify(value, null, 2),
  is_public,
  isNew: false,
});

/** Whether two JSON values are the same. The order of fields does not count: the database changes it. */
function isEqual(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((item, i) => isEqual(item, b[i]));
  if (!isGroup(a) || !isGroup(b)) return a === b;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && isEqual(a[key], b[key]))
  );
}

/** Whether a draft says the same as a setting that is saved, however its JSON is laid out. */
function isSame(draft: SettingDraft, saved: Setting | undefined): boolean {
  const parsed = parseSettingValue(draft.text);
  return (
    saved !== undefined &&
    parsed.ok &&
    draft.is_public === saved.is_public &&
    isEqual(parsed.value, saved.value)
  );
}

/** The raw drafts after the settings were read again. Those with unsaved changes stay as they are. */
export function draftsAfterReload(
  now: readonly Setting[],
  before: readonly Setting[],
  drafts: readonly SettingDraft[],
): readonly SettingDraft[] {
  const find = (list: readonly Setting[], key: string) => list.find((s) => s.key === key);
  const unsaved = drafts.filter(
    (d) => !isSame(d, find(now, d.key)) && (d.isNew || !isSame(d, find(before, d.key))),
  );
  const listed = now.map((s) => unsaved.find((d) => !d.isNew && d.key === s.key) ?? draftOf(s));
  return [...unsaved.filter((d) => d.isNew), ...listed];
}
