import { describe, expect, it } from 'vitest';

import { returnStatusChip } from './return-status';

describe('returnStatusChip', () => {
  it('colours known statuses', () => {
    expect(returnStatusChip('approved')).toMatchObject({ label: 'Approved' });
    expect(returnStatusChip('rejected').classes).toContain('error');
  });

  it('humanises unknown statuses with a neutral chip', () => {
    expect(returnStatusChip('awaiting_pickup')).toEqual({
      label: 'Awaiting pickup',
      classes: 'bg-gray-100 text-gray-700',
    });
  });
});
