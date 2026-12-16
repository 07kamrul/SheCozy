import { Routes } from '@angular/router';

import { AccountLayout } from './account-layout';

export const ACCOUNT_ROUTES: Routes = [
  {
    path: '',
    component: AccountLayout,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'orders' },
      { path: 'orders', loadComponent: () => import('./orders.page').then((m) => m.OrdersPage) },
      {
        path: 'orders/:code',
        loadComponent: () => import('./order-detail.page').then((m) => m.OrderDetailPage),
      },
      {
        path: 'addresses',
        loadComponent: () => import('./addresses.page').then((m) => m.AddressesPage),
      },
      {
        path: 'wishlist',
        loadComponent: () => import('./wishlist.page').then((m) => m.WishlistPage),
      },
      {
        path: 'returns',
        loadComponent: () => import('./returns.page').then((m) => m.ReturnsPage),
      },
      {
        path: 'affiliate',
        loadComponent: () => import('./affiliate.page').then((m) => m.AffiliatePage),
      },
      { path: 'profile', loadComponent: () => import('./profile.page').then((m) => m.ProfilePage) },
    ],
  },
];
