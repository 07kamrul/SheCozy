import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Catalog/content pages are server-rendered for SEO. Personal pages (cart, checkout,
 * account, login) depend on browser-only session state, so they render on the client.
 */
export const serverRoutes: ServerRoute[] = [
  { path: 'cart', renderMode: RenderMode.Client },
  { path: 'compare', renderMode: RenderMode.Client },
  { path: 'checkout', renderMode: RenderMode.Client },
  { path: 'one-click-order', renderMode: RenderMode.Client },
  { path: 'login', renderMode: RenderMode.Client },
  { path: 'account/**', renderMode: RenderMode.Client },
  { path: 'notifications', renderMode: RenderMode.Client },
  { path: 'order/:code/success', renderMode: RenderMode.Client },
  { path: 'payment/result', renderMode: RenderMode.Client },
  { path: 'track-order', renderMode: RenderMode.Client },
  { path: '**', renderMode: RenderMode.Server },
];
