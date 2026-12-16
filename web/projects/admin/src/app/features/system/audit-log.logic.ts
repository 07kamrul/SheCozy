import { PAGE_SIZE, Query } from '../../core/admin.services';

export interface AuditFilters {
  actor_id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  date_from: string;
  date_to: string;
}

export const EMPTY_AUDIT_FILTERS: AuditFilters = {
  actor_id: '',
  entity_type: '',
  entity_id: '',
  action: '',
  date_from: '',
  date_to: '',
};

export interface DiffRow {
  key: string;
  before: string;
  after: string;
  changed: boolean;
}

const ABSENT = '—';
type Snapshot = Readonly<Record<string, unknown>> | null | undefined;

const show = (snap: Snapshot, key: string): string =>
  snap && key in snap ? JSON.stringify(snap[key]) : ABSENT;

/** Side-by-side before/after rows for every key in either snapshot. */
export function auditDiff(before: Snapshot, after: Snapshot): DiffRow[] {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].sort();
  return keys.map((key) => {
    const b = show(before, key);
    const a = show(after, key);
    return { key, before: b, after: a, changed: a !== b };
  });
}

const blankToNull = (s: string): string | null => s.trim() || null;

/** API query; date_from/date_to are sent for servers that support them and also applied client-side. */
export function toAuditQuery(f: AuditFilters, page: number): Query {
  const actor = f.actor_id.trim();
  return {
    actor_id: /^[1-9]\d*$/.test(actor) ? Number(actor) : null,
    action: blankToNull(f.action),
    entity_type: blankToNull(f.entity_type),
    entity_id: blankToNull(f.entity_id),
    date_from: blankToNull(f.date_from),
    date_to: blankToNull(f.date_to),
    page,
    limit: PAGE_SIZE,
  };
}

/** Inclusive YYYY-MM-DD range check on an ISO timestamp (blank bounds are open). */
export function withinDateRange(createdAt: string | null | undefined, from: string, to: string): boolean {
  if (!from && !to) return true;
  if (!createdAt) return false;
  const day = createdAt.slice(0, 10);
  return (!from || day >= from) && (!to || day <= to);
}
