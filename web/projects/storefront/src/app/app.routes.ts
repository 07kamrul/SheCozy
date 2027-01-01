import { inject } from '@angular/core';
import { CanMatchFn, Router, Routes } from '@angular/router';

import { AuthStore } from './core/auth.store';

const signedIn: CanMatchFn = (_route, segments) => {
  const auth = inject(AuthStore);
  if (auth.isLoggedIn()) return true;
  const returnUrl = '/' + segments.map((s) => s.path).join('/');
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl } });
};

export const routes: Routes = [
  { path: '', loadComponent: () => import('./features/home/home.page').then((m) => m.HomePage) },
  {
    path: 'categories',
    loadComponent: () =>
      import('./features/categories/categories.page').then((m) => m.CategoriesPage),
  },
  {
    path: 'category/:slug',
    data: { mode: 'category' },
    loadComponent: () => import('./features/catalog/catalog.page').then((m) => m.CatalogPage),
  },
  {
    path: 'search',
    data: { mode: 'search' },
    loadComponent: () => import('./features/catalog/catalog.page').then((m) => m.CatalogPage),
  },
  {
    path: 'shop',
    data: { mode: 'all' },
    loadComponent: () => import('./features/catalog/catalog.page').then((m) => m.CatalogPage),
  },
  {
    path: 'collections/:slug',
    loadComponent: () => import('./features/catalog/collection.page').then((m) => m.CollectionPage),
  },
  {
    path: 'product/:slug',
    loadComponent: () => import('./features/product/product.page').then((m) => m.ProductPage),
  },
  {
    path: 'cart',
    loadComponent: () => import('./features/cart/cart.page').then((m) => m.CartPage),
  },
  {
    path: 'checkout',
    loadComponent: () => import('./features/checkout/checkout.page').then((m) => m.CheckoutPage),
  },
  {
    path: 'one-click-order',
    loadComponent: () =>
      import('./features/checkout/one-click-order.page').then((m) => m.OneClickOrderPage),
  },
  {
    path: 'order/:code/success',
    loadComponent: () =>
      import('./features/checkout/order-success.page').then((m) => m.OrderSuccessPage),
  },
  {
    path: 'payment/result',
    loadComponent: () =>
      import('./features/checkout/payment-result.page').then((m) => m.PaymentResultPage),
  },
  {
    path: 'track-order',
    loadComponent: () => import('./features/track/track.page').then((m) => m.TrackPage),
  },
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'account',
    canMatch: [signedIn],
    loadChildren: () => import('./features/account/account.routes').then((m) => m.ACCOUNT_ROUTES),
  },
  {
    path: 'notifications',
    canMatch: [signedIn],
    loadComponent: () =>
      import('./features/notifications/notifications.page').then((m) => m.NotificationsPage),
  },
  {
    path: 'compare',
    loadComponent: () => import('./features/compare/compare.page').then((m) => m.ComparePage),
  },
  {
    path: 'contact',
    loadComponent: () => import('./features/contact/contact.page').then((m) => m.ContactPage),
  },
  {
    path: 'app',
    loadComponent: () => import('./features/app/app.page').then((m) => m.AppPage),
  },
  {
    path: 'faq',
    loadComponent: () => import('./features/content/faq.page').then((m) => m.FaqPage),
  },
  {
    path: 'blog',
    loadComponent: () => import('./features/content/blog-list.page').then((m) => m.BlogListPage),
  },
  {
    path: 'blog/:slug',
    loadComponent: () => import('./features/content/blog-post.page').then((m) => m.BlogPostPage),
  },
  {
    path: 'page/:slug',
    loadComponent: () => import('./features/content/cms.page').then((m) => m.CmsPageComponent),
  },
  // Reference URL aliases so shared/bookmarked brashopbd.com paths resolve cleanly
  { path: 'defaultCheckout/payment_select', redirectTo: 'checkout', pathMatch: 'full' },
  { path: 'track-your-order', redirectTo: 'track-order', pathMatch: 'full' },
  { path: 'wishlists', redirectTo: 'account/wishlist', pathMatch: 'full' },
  { path: 'purchase_history', redirectTo: 'account/orders', pathMatch: 'full' },
  { path: 'all-notifications', redirectTo: 'notifications', pathMatch: 'full' },
  { path: 'affiliate', redirectTo: 'account/affiliate', pathMatch: 'full' },
  { path: 'register', redirectTo: 'users/registration', pathMatch: 'full' },
  { path: 'users/login', redirectTo: 'login', pathMatch: 'full' },
  {
    path: 'users/registration',
    data: { mode: 'register' },
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  { path: 'ios-app', redirectTo: 'app', pathMatch: 'full' },
  { path: 'return-policy', redirectTo: 'page/return-policy', pathMatch: 'full' },
  { path: 'privacy-policy', redirectTo: 'page/privacy-policy', pathMatch: 'full' },
  { path: 'terms-conditions', redirectTo: 'page/terms', pathMatch: 'full' },
  { path: 'support-policy', redirectTo: 'page/support-policy', pathMatch: 'full' },
  { path: 'seller-policy', redirectTo: 'page/seller-policy', pathMatch: 'full' },
  {
    path: '**',
    loadComponent: () => import('./features/content/not-found.page').then((m) => m.NotFoundPage),
  },
];
