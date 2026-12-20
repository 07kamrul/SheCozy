import { RESOURCES } from '../shared/resource/resources';

export interface NavItem {
  label: string;
  path: string;
  permission: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

const res = (key: string, label?: string): NavItem => {
  const cfg = RESOURCES.find((r) => r.key === key);
  if (!cfg) throw new Error(`Unknown resource ${key}`);
  return { label: label ?? cfg.title, path: `/r/${key}`, permission: cfg.readPermission };
};

export const NAV: readonly NavGroup[] = [
  { label: 'Overview', items: [{ label: 'Dashboard', path: '/', permission: 'dashboard.read' }] },
  {
    label: 'Sales',
    items: [
      { label: 'Orders', path: '/orders', permission: 'orders.read' },
      { label: 'Create order (POS)', path: '/orders/new', permission: 'orders.write' },
      { label: 'Shipments', path: '/shipments', permission: 'shipping.read' },
      { label: 'Payments', path: '/payments', permission: 'payments.read' },
      { label: 'Returns', path: '/returns', permission: 'returns.read' },
      { label: 'Customers', path: '/customers', permission: 'customers.read' },
      res('blocklist'),
    ],
  },
  {
    label: 'Catalog',
    items: [
      { label: 'Products', path: '/products', permission: 'products.read' },
      res('categories'),
      res('brands'),
      res('size-charts'),
      { label: 'Attributes & values', path: '/attributes', permission: 'products.read' },
      { label: 'Inventory', path: '/inventory', permission: 'inventory.read' },
      { label: 'Reviews', path: '/reviews', permission: 'reviews.moderate' },
    ],
  },
  {
    label: 'Purchasing',
    items: [
      { label: 'Purchase orders', path: '/purchase-orders', permission: 'purchasing.read' },
      res('suppliers'),
    ],
  },
  {
    label: 'Marketing',
    items: [res('coupons'), res('campaigns'), res('banners'), res('home-sections')],
  },
  {
    label: 'Engagement',
    items: [
      { label: 'Product Q&A', path: '/questions', permission: 'reviews.moderate' },
      { label: 'Notifications', path: '/notifications', permission: 'notifications.send' },
      { label: 'Newsletter', path: '/newsletter', permission: 'marketing.read' },
      { label: 'Affiliates', path: '/affiliates', permission: 'marketing.read' },
    ],
  },
  {
    label: 'Content',
    items: [res('pages'), res('blog-posts'), res('blog-categories'), res('faqs')],
  },
  {
    label: 'Finance',
    items: [{ label: 'Reports & P&L', path: '/reports', permission: 'reports.read' }, res('expenses')],
  },
  {
    label: 'Settings',
    items: [
      { label: 'Staff & roles', path: '/staff', permission: 'users.read' },
      res('shipping-zones'),
      { label: 'Store settings', path: '/settings', permission: 'settings.read' },
    ],
  },
  {
    label: 'System',
    items: [
      { label: 'Audit log', path: '/audit-log', permission: 'audit.read' },
      { label: 'Search index', path: '/search-index', permission: 'products.write' },
    ],
  },
];

/** Only groups/items the user may open. */
export function visibleNav(can: (permission: string) => boolean): NavGroup[] {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => can(i.permission)) })).filter(
    (g) => g.items.length,
  );
}

/** Filter visible sidebar groups by search term (Active eCommerce "Search in menu" parity). */
export function filterNav(groups: readonly NavGroup[], rawQuery: string): NavGroup[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [...groups];
  return groups
    .map((g) => ({
      ...g,
      items: g.items.filter(
        (i) => i.label.toLowerCase().includes(q) || g.label.toLowerCase().includes(q),
      ),
    }))
    .filter((g) => g.items.length > 0);
}

/** Route global header quick-search input to order detail, orders search, or products search. */
export function resolveQuickSearch(
  rawQuery: string,
): { commands: string[]; queryParams?: Record<string, string> } | null {
  const q = rawQuery.trim();
  if (!q) return null;
  if (/^SC\d{4,}$/i.test(q)) {
    return { commands: ['/orders', q.toUpperCase()] };
  }
  const digits = q.replace(/[\s+-]/g, '');
  if (/^(?:880)?0?1[3-9]\d{4,}$/.test(digits)) {
    return { commands: ['/orders'], queryParams: { q } };
  }
  return { commands: ['/products'], queryParams: { q } };
}
