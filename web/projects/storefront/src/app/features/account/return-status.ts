export interface StatusChip {
  label: string;
  classes: string;
}

const CHIPS: Record<string, StatusChip> = {
  requested: { label: 'Requested', classes: 'bg-amber-100 text-amber-800' },
  approved: { label: 'Approved', classes: 'bg-blue-100 text-blue-800' },
  rejected: { label: 'Rejected', classes: 'bg-red-100 text-red-800' },
  received: { label: 'Received', classes: 'bg-indigo-100 text-indigo-800' },
  refunded: { label: 'Refunded', classes: 'bg-green-100 text-green-800' },
  completed: { label: 'Completed', classes: 'bg-green-100 text-green-800' },
  closed: { label: 'Closed', classes: 'bg-gray-100 text-gray-700' },
};

const titleCase = (s: string): string => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export function returnStatusChip(status: string): StatusChip {
  return CHIPS[status] ?? { label: titleCase(status), classes: 'bg-gray-100 text-gray-700' };
}
