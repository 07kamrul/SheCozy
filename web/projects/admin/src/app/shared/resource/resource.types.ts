export type FieldType =
  | 'text'
  | 'textarea'
  | 'html'
  | 'number'
  | 'bool'
  | 'select'
  | 'date'
  | 'datetime'
  | 'json'
  | 'ids'
  | 'tags'
  | 'image';

export interface FieldOption {
  value: string;
  label: string;
}

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** Only sent on create (e.g. coupon code, which the API won't change). */
  createOnly?: boolean;
  options?: readonly FieldOption[];
  help?: string;
  /** Default for new items, as a form string ('true' / 'false' for bools). */
  initial?: string;
}

export type ColumnType = 'text' | 'money' | 'bool' | 'date' | 'image' | 'badge';

export interface ColumnDef {
  key: string;
  label: string;
  type?: ColumnType;
}

export interface ResourceConfig {
  key: string;
  title: string;
  /** API path under /api/v1, e.g. /admin/coupons */
  endpoint: string;
  readPermission: string;
  writePermission: string;
  columns: readonly ColumnDef[];
  fields: readonly FieldDef[];
  idKey?: string;
  canDelete?: boolean;
  /** Endpoint returns a bare array (no paging/search), e.g. /admin/categories. */
  unpaged?: boolean;
}

export type FormValues = Record<string, string | boolean>;
export type ResourceItem = Record<string, unknown>;
