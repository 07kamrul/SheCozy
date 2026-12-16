import { describe, expect, it } from 'vitest';

import { EMPTY_AUDIT_FILTERS, auditDiff, toAuditQuery, withinDateRange } from './audit-log.logic';

describe('auditDiff', () => {
  it('lists the union of keys sorted and flags changes', () => {
    // Act
    const rows = auditDiff({ status: 'pending', note: 'x' }, { status: 'approved', note: 'x', by: 3 });
    // Assert
    expect(rows).toEqual([
      { key: 'by', before: '—', after: '3', changed: true },
      { key: 'note', before: '"x"', after: '"x"', changed: false },
      { key: 'status', before: '"pending"', after: '"approved"', changed: true },
    ]);
  });

  it('handles missing snapshots and nested values', () => {
    expect(auditDiff(null, null)).toEqual([]);
    expect(auditDiff(null, { tags: ['a'] })).toEqual([
      { key: 'tags', before: '—', after: '["a"]', changed: true },
    ]);
  });
});

describe('toAuditQuery', () => {
  it('trims filters, drops blanks and keeps a valid actor id', () => {
    // Arrange
    const filters = { ...EMPTY_AUDIT_FILTERS, actor_id: ' 12 ', action: ' order.status ', entity_type: '' };
    // Act
    const query = toAuditQuery(filters, 2);
    // Assert
    expect(query).toEqual({
      actor_id: 12,
      action: 'order.status',
      entity_type: null,
      entity_id: null,
      date_from: null,
      date_to: null,
      page: 2,
      limit: 25,
    });
  });

  it('ignores a non-numeric actor id', () => {
    expect(toAuditQuery({ ...EMPTY_AUDIT_FILTERS, actor_id: 'bob' }, 1)['actor_id']).toBeNull();
  });
});

describe('withinDateRange', () => {
  it('is inclusive on both ends and open when blank', () => {
    const at = '2026-03-10T08:00:00Z';
    expect(withinDateRange(at, '', '')).toBe(true);
    expect(withinDateRange(at, '2026-03-10', '2026-03-10')).toBe(true);
    expect(withinDateRange(at, '2026-03-11', '')).toBe(false);
    expect(withinDateRange(at, '', '2026-03-09')).toBe(false);
  });

  it('keeps rows without a timestamp only when no range is set', () => {
    expect(withinDateRange(null, '', '')).toBe(true);
    expect(withinDateRange(null, '2026-01-01', '')).toBe(false);
  });
});
