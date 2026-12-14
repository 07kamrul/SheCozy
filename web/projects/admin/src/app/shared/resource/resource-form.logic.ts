import { FieldDef, FormValues, ResourceItem } from './resource.types';

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO timestamp → value for <input type="datetime-local"> in the browser's timezone. */
export function toLocalDateTime(iso: unknown): string {
  if (typeof iso !== 'string' || !iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Build editable form strings from an API item (or defaults for a new one). */
export function toFormValues(fields: readonly FieldDef[], item: ResourceItem | null): FormValues {
  const out: FormValues = {};
  for (const f of fields) {
    const raw = item ? item[f.key] : undefined;
    if (f.type === 'bool') {
      out[f.key] = item ? raw === true : f.initial === 'true';
      continue;
    }
    if (raw === undefined || raw === null) {
      out[f.key] = item ? '' : (f.initial ?? '');
      continue;
    }
    switch (f.type) {
      case 'datetime':
        out[f.key] = toLocalDateTime(raw);
        break;
      case 'json':
        out[f.key] = JSON.stringify(raw, null, 2);
        break;
      case 'ids':
      case 'tags':
        out[f.key] = Array.isArray(raw) ? raw.join(', ') : String(raw);
        break;
      default:
        out[f.key] = String(raw);
    }
  }
  return out;
}

export type FieldErrors = Record<string, string>;

export interface PayloadResult {
  payload: Record<string, unknown>;
  errors: FieldErrors;
}

function splitList(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function convert(f: FieldDef, value: string | boolean): { value?: unknown; error?: string } {
  if (f.type === 'bool') return { value: value === true };
  const text = String(value).trim();
  if (!text) return f.required ? { error: `${f.label} is required` } : { value: null };
  switch (f.type) {
    case 'number': {
      const n = Number(text);
      return Number.isFinite(n) ? { value: n } : { error: `${f.label} must be a number` };
    }
    case 'datetime': {
      const d = new Date(text);
      return Number.isNaN(d.getTime())
        ? { error: `${f.label} is not a valid date` }
        : { value: d.toISOString() };
    }
    case 'json':
      try {
        return { value: JSON.parse(text) };
      } catch {
        return { error: `${f.label} must be valid JSON` };
      }
    case 'ids': {
      const ids = splitList(text).map(Number);
      return ids.every((n) => Number.isInteger(n) && n > 0)
        ? { value: ids }
        : { error: `${f.label} must be comma-separated numeric IDs` };
    }
    case 'tags':
      return { value: splitList(text) };
    case 'select':
      if (f.options && !f.options.some((o) => o.value === text))
        return { error: `Choose a valid ${f.label}` };
      return { value: text };
    default:
      return { value: text };
  }
}

/** Validate + convert form strings into an API payload. Create-only fields are skipped on update. */
export function toPayload(
  fields: readonly FieldDef[],
  values: FormValues,
  isCreate: boolean,
): PayloadResult {
  const payload: Record<string, unknown> = {};
  const errors: FieldErrors = {};
  for (const f of fields) {
    if (f.createOnly && !isCreate) continue;
    const res = convert(f, values[f.key] ?? '');
    if (res.error) errors[f.key] = res.error;
    else payload[f.key] = res.value;
  }
  return { payload, errors };
}
