import { Route, Routes } from '@angular/router';

import { askBeforeLeaving, hasRoutePermission, logOutOrHome, staffOnly } from './core/guards';
import { RESOURCES } from './shared/resource/resources';

/** Lazy feature route gated by an API permission (the API enforces it too). */
const feature = (path: string, permission: string, load: Route['loadComponent']): Route => ({
  path,
  data: { permission },
  canMatch: [hasRoutePermission],
  loadComponent: load,
});

const resourceRoutes: Routes = RESOURCES.map((cfg) => ({
  path: `r/${cfg.key}`,
  data: { permission: cfg.readPermission, resource: cfg },
  canMatch: [hasRoutePermission],
  loadComponent: () => import('./shared/resource/resource.page').then((m) => m.ResourcePage),
}));

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [logOutOrHome],
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: '',
    loadComponent: () => import('./layout/shell').then((m) => m.ShellComponent),
    canMatch: [staffOnly],
    children: [
      // Landing page is unguarded so a permission redirect to '/' can never loop.
      { path: '', loadComponent: () => import('./features/dashboard/dashboard.page').then((m) => m.DashboardPage) },
      feature('orders', 'orders.read', () => import('./features/orders/orders.page').then((m) => m.OrdersPage)),
      feature('orders/new', 'orders.write', () => import('./features/orders/order-create.page').then((m) => m.OrderCreatePage)),
      feature('orders/:code', 'orders.read', () => import('./features/orders/order-detail.page').then((m) => m.OrderDetailPage)),
      feature('payments', 'payments.read', () => import('./features/payments/payments.page').then((m) => m.PaymentsPage)),
      feature('products', 'products.read', () => import('./features/products/products.page').then((m) => m.ProductsPage)),
      {
        ...feature('products/upload', 'products.write', () => import('./features/products/product-upload.page').then((m) => m.ProductUploadPage)),
        canDeactivate: [askBeforeLeaving],
      },
      feature('products/:id', 'products.read', () => import('./features/products/product-edit.page').then((m) => m.ProductEditPage)),
      feature('attributes', 'products.read', () => import('./features/catalog/attributes.page').then((m) => m.AttributesPage)),
      feature('inventory', 'inventory.read', () => import('./features/inventory/inventory.page').then((m) => m.InventoryPage)),
      feature('customers', 'customers.read', () => import('./features/customers/customers.page').then((m) => m.CustomersPage)),
      feature('customers/:id', 'customers.read', () => import('./features/customers/customer-detail.page').then((m) => m.CustomerDetailPage)),
      feature('returns', 'returns.read', () => import('./features/aftersales/returns.page').then((m) => m.ReturnsPage)),
      feature('reviews', 'reviews.moderate', () => import('./features/aftersales/reviews.page').then((m) => m.ReviewsPage)),
      feature('shipments', 'shipping.read', () => import('./features/shipments/shipments.page').then((m) => m.ShipmentsPage)),
      feature('purchase-orders', 'purchasing.read', () => import('./features/purchasing/purchase-orders.page').then((m) => m.PurchaseOrdersPage)),
      feature('purchase-orders/:id', 'purchasing.read', () => import('./features/purchasing/purchase-order.page').then((m) => m.PurchaseOrderPage)),
      feature('reports', 'reports.read', () => import('./features/reports/reports.page').then((m) => m.ReportsPage)),
      feature('staff', 'users.read', () => import('./features/staff/staff.page').then((m) => m.StaffPage)),
      feature('questions', 'reviews.moderate', () => import('./features/engagement/questions.page').then((m) => m.QuestionsPage)),
      feature('affiliates', 'marketing.read', () => import('./features/engagement/affiliates.page').then((m) => m.AffiliatesPage)),
      feature('newsletter', 'marketing.read', () => import('./features/engagement/newsletter.page').then((m) => m.NewsletterPage)),
      feature('notifications', 'notifications.send', () => import('./features/engagement/broadcast.page').then((m) => m.BroadcastPage)),
      feature('audit-log', 'audit.read', () => import('./features/system/audit-log.page').then((m) => m.AuditLogPage)),
      feature('search-index', 'products.write', () => import('./features/system/search-index.page').then((m) => m.SearchIndexPage)),
      feature('settings', 'settings.read', () => import('./features/settings/settings.page').then((m) => m.SettingsPage)),
      ...resourceRoutes,
    ],
  },
  { path: '**', redirectTo: '' },
];
