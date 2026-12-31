import { IconName } from '../shared/icon';
import { RESOURCES } from '../shared/resource/resources';

export interface NavItem {
  label: string;
  path: string;
  permission: string;
  icon: IconName;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

const RESOURCE_ICONS: Readonly<Record<string, IconName>> = {
  blocklist: 'blocklist',
  categories: 'categories',
  brands: 'brands',
  'size-charts': 'size-charts',
  suppliers: 'suppliers',
  coupons: 'coupons',
  campaigns: 'campaigns',
  banners: 'banners',
  'home-sections': 'home-sections',
  pages: 'pages',
  'blog-posts': 'blog',
  'blog-categories': 'categories',
  faqs: 'faqs',
  expenses: 'expenses',
  'shipping-zones': 'shipping-zones',
};

const res = (key: string, label?: string): NavItem => {
  const cfg = RESOURCES.find((r) => r.key === key);
  if (!cfg) throw new Error(`Unknown resource ${key}`);
  return {
    label: label ?? cfg.title,
    path: `/r/${key}`,
    permission: cfg.readPermission,
    icon: RESOURCE_ICONS[key] ?? 'pages',
  };
};

export const NAV: readonly NavGroup[] = [
  {
    label: 'Overview',
    items: [{ label: 'Dashboard', path: '/', permission: 'dashboard.read', icon: 'dashboard' }],
  },
  {
    label: 'Sales',
    items: [
      { label: 'Orders', path: '/orders', permission: 'orders.read', icon: 'orders' },
      { label: 'Create order (POS)', path: '/orders/new', permission: 'orders.write', icon: 'pos' },
      { label: 'Shipments', path: '/shipments', permission: 'shipping.read', icon: 'shipments' },
      { label: 'Payments', path: '/payments', permission: 'payments.read', icon: 'payments' },
      { label: 'Returns', path: '/returns', permission: 'returns.read', icon: 'returns' },
      { label: 'Customers', path: '/customers', permission: 'customers.read', icon: 'customers' },
      res('blocklist'),
    ],
  },
  {
    label: 'Catalog',
    items: [
      { label: 'Products', path: '/products', permission: 'products.read', icon: 'products' },
      res('categories'),
      res('brands'),
      res('size-charts'),
      {
        label: 'Attributes & values',
        path: '/attributes',
        permission: 'products.read',
        icon: 'attributes',
      },
      { label: 'Inventory', path: '/inventory', permission: 'inventory.read', icon: 'inventory' },
      { label: 'Reviews', path: '/reviews', permission: 'reviews.moderate', icon: 'reviews' },
    ],
  },
  {
    label: 'Purchasing',
    items: [
      {
        label: 'Purchase orders',
        path: '/purchase-orders',
        permission: 'purchasing.read',
        icon: 'purchase-orders',
      },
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
      {
        label: 'Product Q&A',
        path: '/questions',
        permission: 'reviews.moderate',
        icon: 'questions',
      },
      {
        label: 'Notifications',
        path: '/notifications',
        permission: 'notifications.send',
        icon: 'notifications',
      },
      {
        label: 'Newsletter',
        path: '/newsletter',
        permission: 'marketing.read',
        icon: 'newsletter',
      },
      {
        label: 'Affiliates',
        path: '/affiliates',
        permission: 'marketing.read',
        icon: 'affiliates',
      },
    ],
  },
  {
    label: 'Content',
    items: [res('pages'), res('blog-posts'), res('blog-categories'), res('faqs')],
  },
  {
    label: 'Finance',
    items: [
      { label: 'Reports & P&L', path: '/reports', permission: 'reports.read', icon: 'reports' },
      res('expenses'),
    ],
  },
  {
    label: 'Settings',
    items: [
      { label: 'Staff & roles', path: '/staff', permission: 'users.read', icon: 'staff' },
      res('shipping-zones'),
      {
        label: 'Store settings',
        path: '/settings',
        permission: 'settings.read',
        icon: 'settings',
      },
    ],
  },
  {
    label: 'System',
    items: [
      { label: 'Audit log', path: '/audit-log', permission: 'audit.read', icon: 'audit' },
      {
        label: 'Search index',
        path: '/search-index',
        permission: 'products.write',
        icon: 'search-index',
      },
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
