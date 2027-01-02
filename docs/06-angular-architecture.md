# 06 — Angular Frontend Architecture (Storefront + Admin)

## 1. Stack
- **Angular (latest stable at kickoff)**, standalone components, **signals** for local and feature state, `@angular/ssr` for the storefront (SSR + hydration + event replay).
- **Nx workspace** with two apps (`storefront`, `admin`) and shared libraries.
- **Storefront UI:** Tailwind CSS + Angular CDK (overlay, drawer, a11y). Material's look is far from the reference design, so we skip it here and build ~25 small custom components.
- **Admin UI:** Angular Material + CDK table, with ngx-charts or ECharts for the dashboards.
- **State:**
  - signals plus feature-level stores (`@ngrx/signals` SignalStore) for cart, auth and catalog filters
  - no global Redux-style store
  - server data cached by a small query layer (`httpResource` / resource API where stable).
- **Forms:** typed reactive forms; validators shared from `libs/shared/util-validation` (BD phone, etc.).
- **i18n:** our own small catalog for runtime EN ⇄ BN switching, without a separate build per locale. Words that several pages share are in `core/i18n/en.ts` and `bn.ts`; words of one page are in `<page>.text.ts` beside it, so they load with the page. `core/i18n/untranslated.spec.ts` fails when a page shows a text without Bangla. The admin is in English only.
- **API client:** TypeScript types and services **generated from the FastAPI OpenAPI spec** (`openapi-generator` or `orval`). This keeps the API contract type-safe.
- **Testing:** Jest/Vitest for unit tests, Angular Testing Library for components, Playwright for E2E.

## 2. Workspace layout

```
web/
├── apps/
│   ├── storefront/                 # SSR app
│   │   ├── src/app/app.routes.ts   # lazy feature routes
│   │   ├── src/app/app.config.ts   # providers: http, interceptors, transloco, hydration
│   │   └── server.ts               # Express SSR server (cache headers, sitemap proxy)
│   └── admin/
├── libs/
│   ├── shared/
│   │   ├── data-access-api/        # generated OpenAPI client + interceptors (auth, error, request-id)
│   │   ├── util-format/            # money ৳, dates, bn numerals
│   │   ├── util-validation/
│   │   ├── ui-tokens/              # design tokens (CSS vars) → Tailwind preset
│   │   └── auth/                   # token service, guards
│   ├── storefront/
│   │   ├── feature-home/
│   │   ├── feature-catalog/        # listing, filters, search
│   │   ├── feature-product/        # PDP, gallery, size chart, variant picker
│   │   ├── feature-cart/
│   │   ├── feature-checkout/
│   │   ├── feature-account/
│   │   ├── feature-content/        # blog, CMS pages, FAQ
│   │   ├── feature-image-search/
│   │   ├── data-access-cart/       # CartStore (signals) + API
│   │   └── ui/                     # product-card, price, rating, badge, carousel, drawer, header, footer, bottom-nav
│   └── admin/
│       ├── feature-dashboard/  feature-products/  feature-orders/  feature-inventory/
│       ├── feature-purchasing/ feature-customers/ feature-marketing/ feature-content/
│       ├── feature-reports/    feature-settings/  feature-users/
│       └── ui/                     # data-table, filters-bar, status-chip, image-uploader, rich-text
└── tools/  (generators, lint rules)
```

Module-boundary lint rules (`@nx/enforce-module-boundaries`): `feature → data-access, ui, util`; `ui → util` only; storefront libs can never import admin libs.

## 3. Storefront routing (lazy)

```ts
export const routes: Routes = [
  { path: '', loadComponent: () => import('@sc/storefront/feature-home').then(m => m.HomePage) },
  { path: 'category/:slug', loadChildren: () => import('@sc/storefront/feature-catalog').then(m => m.CATALOG_ROUTES) },
  { path: 'product/:slug', loadComponent: () => import('@sc/storefront/feature-product').then(m => m.ProductPage) },
  { path: 'cart', loadComponent: ... },
  { path: 'checkout', loadChildren: ... },
  { path: 'account', canMatch: [authGuard], loadChildren: ... },
  { path: 'blog', loadChildren: ... },
  { path: 'page/:slug', loadComponent: ... },
  { path: '**', loadComponent: ... NotFoundPage },
];
```

The SSR render mode is set per route in `app.routes.server.ts`:
- **Server** render: catalog, product, blog and home.
- **Client** render: account, cart and checkout (personalized, no SEO value).
- **Prerender:** static CMS pages.

## 4. Key components (storefront `ui`)

| Component | Notes |
|---|---|
| `sc-header` / `sc-mega-menu` / `sc-mobile-drawer` / `sc-bottom-nav` | Matches the reference layout; sticky; counts from CartStore/WishlistStore |
| `sc-search-box` | Debounced typeahead (250 ms), keyboard navigation, camera icon opens image search |
| `sc-product-card` | Image (NgOptimizedImage, srcset), discount badge, price/compare price, rating, hover actions (wishlist, quick add) |
| `sc-carousel` | Lightweight CSS scroll-snap + buttons (no heavy slider library) |
| `sc-filter-panel` | Facets from the API; writes to URL query params; mobile bottom-sheet variant |
| `sc-variant-picker` | Size/color buttons, disabled when out of stock, emits the chosen variant |
| `sc-size-chart-dialog` | Renders the size-chart JSON tabs |
| `sc-gallery` | Thumbnails + pinch/hover zoom |
| `sc-countdown` | Flash-deal timer (SSR-safe; starts only in the browser) |
| `sc-price` | `৳1,250`, compare price struck through |

## 5. Cross-cutting
- **Interceptors:**
  - `authInterceptor`: attaches the access token; on 401, calls refresh once, queues requests while refreshing, and logs out if refresh fails
  - `errorInterceptor`: maps the API error envelope to a toast message, user-friendly in EN/BN
  - `requestIdInterceptor`.
- **SEO service:** sets title, meta, canonical, OG and JSON-LD from API SEO fields during SSR.
- **Analytics service:** a typed `track(event)` that pushes GA4 e-commerce events to the dataLayer. Purchase events are also sent server-side (Meta CAPI) to avoid double counting.
- **PWA:** `@angular/pwa` service worker. App shell plus image cache; the API is never cached offline for cart or checkout.
- **Performance:**
  - `NgOptimizedImage` with priority on the LCP image
  - `@defer` for below-the-fold sections and reviews
  - budget: initial JS < 250 kB gzip.
- **Accessibility:** CDK focus trap in dialogs, visible focus rings, color contrast ≥ 4.5:1 checked against the brand palette.

## 6. Admin specifics
- Client-side SPA only (no SSR), served at `/admin` by the storefront's server with `noindex`.
- `permissionGuard('orders.read')` on routes, and a `*scHasPermission` directive to hide UI the user can't use.
- A generic `DataTableComponent` (server-side pagination, sorting and filters through query params) is reused by every list page.
- Image uploader uses presigned S3 uploads with progress and drag-reorder.
- Rich text: TipTap or ngx-editor for product descriptions and blog posts. HTML is sanitized on the server (bleach/nh3).
