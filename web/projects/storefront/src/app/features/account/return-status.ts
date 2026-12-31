export interface StatusChip {
  label: string;
  classes: string;
}

const CHIPS: Record<string, StatusChip> = {
  requested: { label: 'Requested', classes: 'bg-warning-soft text-warning' },
  approved: { label: 'Approved', classes: 'bg-brand-100 text-plum' },
  rejected: { label: 'Rejected', classes: 'bg-error-soft text-error' },
  received: { label: 'Received', classes: 'bg-brand-100 text-plum' },
  refunded: { label: 'Refunded', classes: 'bg-success-soft text-success' },
  completed: { label: 'Completed', classes: 'bg-success-soft text-success' },
  closed: { label: 'Closed', classes: 'bg-gray-100 text-gray-700' },
};

const titleCase = (s: string): string => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export function returnStatusChip(status: string): StatusChip {
  return CHIPS[status] ?? { label: titleCase(status), classes: 'bg-gray-100 text-gray-700' };
}
