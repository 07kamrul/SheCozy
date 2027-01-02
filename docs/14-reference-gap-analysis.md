# 14 — Reference Parity Gap Analysis & Implementation Plan

Re-audited 2026-12-15 against live brashopbd.com: the homepage plus its AJAX sections (`featured`, `best_selling`, `home_categories`), a product page, `/category/padded-bra`, `/categories`, `/cart`, `/compare`, `/search`, login, registration, `/affiliate`, `/track-your-order`, `/blog`, `/faq`, `/return-policy`, `/ios-app`, `/flash-deals` and `/brands`. Compared with the code in `web/projects/storefront`, `web/projects/admin`, `backend/app/modules` (OpenAPI with 157 paths) and `mobile/lib`.

Policy (from doc 02 §8): we match **capabilities and layout**, not the brand. SheCozy keeps its own palette (`--color-brand-500 #d81b60`), logo and copy.

## 1. Summary

| Area | Parity | Notes |
|---|---|---|
| Backend API | ~95% | Nearly every reference capability has an endpoint. Gaps: compare (client-side), SEO sitemap, social login |
| Storefront (Angular) | ~70% | Core commerce flow complete. **Several backend features have no UI**: Q&A, notifications, affiliate, image search |
| Admin | ~85% | No pages for Q&A moderation, affiliates, audit log, newsletter export, search reindex |
| Mobile (Flutter) | ~25% | Only catalog list, product, cart, checkout, orders. Reference ships an Android APK and an iOS app |
| Design / layout | ~75% | Missing: homepage per-category rows, "More to Love" infinite grid, product-card quick actions, PDP top-selling sidebar, floating WhatsApp |
| SEO / PWA / i18n | ~30% | No sitemap/robots, JSON-LD, PWA, analytics, or BN language toggle |

## 2. Already at parity (no work)

Header (top bar with track order and hotline, search with suggestions, account, wishlist, cart drawer) · category nav with sub-menus and mobile drawer · bottom nav · hero slider · "Shop by category" grid · configurable home sections (carousel, flash deal with countdown, "View all") · catalog with size/color/brand/price facets, 5 sort options and pagination · collections (campaigns) · PDP (gallery with zoom, size-chart dialog, size/color variant picker, qty, Add to cart, **Buy now**, wishlist, out-of-stock "Notify me", delivery/COD/discreet-packaging trust notes, description and reviews tabs, related products) · cart with coupon · guest checkout with OTP verification, Division/District/Area picker, shipping quote, COD and online payment, success and payment-result pages · track order · account (orders, order detail with cancel and return request, addresses, wishlist, profile) · blog, FAQ, CMS pages · footer (trust strip, help/company links, newsletter, payment methods).

Admin already covers: dashboard, orders (bulk status, invoice, shipments, payments), products and variants, inventory, customers, returns, reviews, shipments and remittances, purchasing, reports, staff and roles, settings, and generic CRUD for coupons, campaigns (flash deals), banners, home sections, categories, brands, size charts, shipping zones, suppliers, expenses, blocklist, pages, blog and FAQs.

## 3. Gaps

Priority: **P1** = visible on the reference and expected by shoppers. **P2** = engagement and growth. **P3** = nice to have.

### 3.1 Storefront features (backend already exists → UI only)

| # | Gap | Reference | Backend | Pri |
|---|---|---|---|---|
| S1 | **Product Q&A** on PDP: list answered questions, ask form | "Product Queries" section | `GET/POST /products/{slug}/questions` ✅ | P1 |
| S2 | **Notifications center** page + header/bottom-nav bell with unread badge | `/all-notifications`, bottom-nav tab | `/me/notifications`, `read`, `read-all` ✅ | P1 |
| S3 | **Image search**: camera icon in search box → upload / paste (Ctrl+V) / take photo → crop → results | "Search by image" modal | `POST /search/image` ✅ | P2 |
| S4 | **Affiliate** apply page + status in account | `/affiliate` form | `/me/affiliate`, `/me/affiliate/apply` ✅ | P2 |
| S5 | **Returns list** in account (`/account/returns`) | — (improvement) | `GET /me/returns` ✅ | P2 |
| S6 | **Contact page** with form (footer link) | footer Contact block | `POST /contact` ✅ (called but no page found) | P3 |

### 3.2 Storefront features (new work)

| # | Gap | Reference | Pri |
|---|---|---|---|
| S7 | **Product-card quick actions**: hover/tap wishlist ♡ and add-to-cart (open a variant mini-picker when the product has variants) | hover icons on every card | P1 |
| S8 | **Floating WhatsApp button** (number from `settings/public`), with a pre-filled message that includes the product name on the PDP | `whatsapp-float` | P1 |
| S9 | **All categories page** `/categories`: parent groups with image tiles of their children | `/categories` | P1 |
| S10 | **Social share** on PDP (Facebook, WhatsApp, copy link, `navigator.share` on mobile) | share block | P2 |
| S11 | **Compare products** (max 4, localStorage, `/compare` table of price/sizes/colors/rating; icon on card and PDP; header count) | `/compare` | P3 (doc 02: low value for lingerie) |
| S12 | **Recently viewed** strip on PDP/home (localStorage) | — (improvement) | P3 |
| S13 | **Password login / forgot password** as an alternative to OTP | "Use Email", "Forgot password?" | P3 (endpoints exist: `/auth/login`, `/auth/register`, `/auth/password/reset`) |
| S14 | **Social login** (Google / Facebook) | "Or Login With" | P3 — needs backend OAuth |
| S15 | **Product video** in the gallery (YouTube/MP4 slide) | `video` in PDP | P3 — needs `video_url` on product |
| S16 | **Messenger chat plugin** (toggle in settings) | `fb-customerchat` | P3 |

### 3.3 Design / layout parity

| # | Gap | Reference | Pri |
|---|---|---|---|
| D1 | **Homepage section order**: Hero → Top Categories → Featured → Best Selling → **one product row per top-level category** (Bra, Bra Panty Set, Nightwear, … each with "See More") → **More to Love** (infinite grid with "Load more") → New Arrival. Add `category_products` and `more_to_love` home-section types and seed this order | `home/section/home_categories` and others | P1 |
| D2 | **Desktop hero layout**: category list column to the left of the slider, side promo banners (`banners.placement = home_side`) | `home-banner-area` | P2 |
| D3 | **PDP "Top selling" sidebar** on desktop (sticky, 6 items) | Top Selling column | P2 |
| D4 | **Sticky mobile PDP action bar** (price, Add to cart, Buy now) | app-like mobile | P2 |
| D5 | **Mini-cart dropdown on desktop hover** (keep the drawer for mobile) | header cart dropdown | P3 |
| D6 | **Mobile bottom nav**: Home · Categories · Cart (count) · Notifications · Account, to match the reference (depends on S2, S9) | `aiz-mobile-bottom-nav` | P1 |

### 3.4 Admin gaps (backend exists → UI only)

| # | Gap | Backend | Pri |
|---|---|---|---|
| A1 | **Product Q&A moderation** (answer, publish/hide) | `/admin/questions` ✅ | P1 (pairs with S1) |
| A2 | **Affiliate applications** (approve/reject) | `/admin/affiliates` ✅ | P2 (pairs with S4) |
| A3 | **Audit log viewer** (filter by actor/entity/date) | `/admin/audit-logs` ✅ | P2 |
| A4 | **Newsletter subscribers** + CSV export | `/admin/newsletter/export` ✅ | P3 |
| A5 | **Search index** page: rebuild image index button | `/admin/search/reindex` ✅ | P3 |
| A6 | **Attribute definitions** CRUD | `/admin/attribute-defs` ✅ | P3 |
| A7 | **Send notification / broadcast** (push + in-app to segment) | needs `POST /admin/notifications` | P2 |

### 3.5 Platform: SEO, PWA, i18n, analytics

| # | Gap | Pri |
|---|---|---|
| P1 | `sitemap.xml` (products, categories, collections, blog, pages) + `robots.txt`, served from the SSR server or the API | P1 |
| P2 | JSON-LD: `Product` (offers, aggregateRating), `BreadcrumbList`, `Organization`, `FAQPage` | P1 |
| P3 | PWA: `@angular/service-worker`, web manifest, install prompt ("Get the app" banner) | P2 |
| P4 | Analytics: GA4 + Meta Pixel (IDs from settings), e-commerce events `view_item`, `add_to_cart`, `begin_checkout`, `purchase` | P1 (needed for FB ads) |
| P5 | EN ⇄ বাংলা toggle: the backend already returns `*_bn` fields; add a locale signal, a `| t` pipe and a UI string catalog | P2 |
| P6 | App download links in footer and `/app` page (Play Store / App Store, once published) | P3 |

### 3.6 Mobile app (Flutter): largest gap

Today: catalog list, product, cart, checkout, orders. Needed for parity with the reference app and with our web storefront:

| # | Screen / feature | Pri |
|---|---|---|
| M1 | Home (banners, categories, sections from `/home`) + bottom nav shell | P1 |
| M2 | Categories browser, search with suggestions, filters/sort | P1 |
| M3 | Auth (OTP) + account: profile, addresses, wishlist | P1 |
| M4 | Track order, order detail, cancel/return | P1 |
| M5 | Push notifications (FCM; register via `/me/devices`) + notifications screen | P2 |
| M6 | Size chart, reviews, Q&A, related on product page | P2 |
| M7 | Image search (camera), share, WhatsApp | P3 |
| M8 | Blog, FAQ, CMS pages | P3 |

### 3.7 Intentionally **not** cloned

| Reference item | Reason |
|---|---|
| Multi-vendor (`/sellers`, Seller Policy, "ask the seller") | SheCozy is single-vendor |
| Auction products, Club points | The reference sections are empty (requests return 0 bytes); no business case |
| Currency switcher | BDT only |
| Sideloaded APK | Replaced by Play Store / App Store builds (M1–M8) |
| Magenta `#ED0080`, Open Sans, the reference's copy and images | Trade dress: own brand (doc 02 §8) |
| Mixed size list in filters (e.g. "5 cm x 5 Meter" under bras) | We already scope facets per category, which is better |

## 4. Phased implementation plan

Each phase follows TDD: specs first, then implementation, then code review. Each one ends with a green build and the e2e smoke test.

**Phase A — Shopper-visible parity (P1)**, ~1 week
1. D1 home section types `category_products`, `more_to_love` (backend type + home service, `GET /products?…&page` for load-more) → storefront renderers → seed order.
2. S7 product-card quick actions (wishlist toggle; add to cart, or a variant mini-picker sheet when the product has variants).
3. S8 floating WhatsApp (setting `whatsapp_number`).
4. S9 `/categories` page; D6 bottom-nav rework.
5. S1 + A1 product Q&A (PDP section + admin moderation page).
6. S2 notifications page + bell badge (polls `/me/notifications?unread`).

**Phase B — SEO & growth (P1/P2)**, ~1 week
1. P1 sitemap/robots, P2 JSON-LD, P4 GA4 + Pixel with e-commerce events (consent-aware, IDs from settings).
2. S10 share, D3 top-selling sidebar, D4 sticky mobile buy bar, D2 hero + side banners.
3. A7 broadcast notifications (new endpoint, tests).

**Phase C — Discovery & programs (P2)**, ~1 week
1. S3 image search UI (upload, paste and camera; crop with a lightweight cropper) + A5 reindex.
2. S4 affiliate + A2 admin approvals; S5 returns list.
3. P3 PWA; P5 EN/BN toggle.
4. A3 audit log viewer.

**Phase D — Mobile parity**, ~2–3 weeks
M1 → M4 (P1), then M5–M6, then M7–M8. The API is unchanged; reuse the storefront's DTO shapes.

**Phase E — Optional (P3)**
S11 compare, S12 recently viewed, S13 password login, S14 social login (backend OAuth), S15 product video (`video_url` migration), S16 Messenger, D5 mini-cart hover, A4 newsletter, A6 attribute defs, S6 contact page, P6 app links.

## 4a. Implementation status (2026-12-16)

All phases A–E are implemented. Gap IDs S1–S16, D1–D6, A1–A7, P1–P6 and M1–M8 are covered, with these exceptions and caveats:

| Item | State |
|---|---|
| Push delivery (M5, A7 "push" channel) | Device registration and in-app notifications work. The backend push provider only logs (`ConsolePush`); plug in FCM to deliver. |
| Admin Q&A "unanswered" filter, audit-log date range | API has no such filters; the admin UI filters the loaded page only. |
| i18n (P5) | Every page of the website, its error messages, order statuses, dates and delivery areas are in both languages (doc 06 §1). Product descriptions and collection names show their English text until staff add the Bangla one. SEO texts and banners have no Bangla field. The admin, the app and text messages are in English. |
| Compare / image search | Shown only when `features.compare` / `features.image_search` are true in public settings (seeded true). |
| Mobile lists | Reviews, Q&A, orders, blog, notifications load page 1 only. |
| Not run in a real browser or device | Google/Facebook SDKs, camera, canvas crop, service worker and install prompt, mobile screens. |
| Test tooling | `ng test` hangs on the slow external drive; storefront passes with a serial runner config, admin specs pass under plain vitest. |
| Bundle size | Storefront initial bundle 516.5 kB, 16.5 kB over the 500 kB budget (warning only). |

Results: backend 341 tests, mobile 71, storefront 184, admin 66; storefront and admin production builds pass.

## 4b. Live re-audit & full parity closure (2026-12-20)

Re-audited live `brashopbd.com` via browser and closed the remaining live-site & caveat gaps:

| Feature / Gap | Implemented |
|---|---|
| **1-Click Order (`/one-click-order`)** + nav CTA (`১ ক্লিকেই অর্ডার`) | Added `/one-click-order` with Step 1 Smart Product Selection (instant text search + Upload/Camera/Ctrl+V photo search + inline variant picker), Step 2 `⚡ Smart Auto-Fill` WhatsApp/Messenger address parser (EN + Bangla digits + Dhaka/Outside zone detection), quick Inside/Outside Dhaka shipping cards, coupon & direct multi-item order placement (`POST /checkout/quote` and `POST /orders` now accept `items: list[LineIn]`). |
| **Dismissible Top Announcement Bar** | Added `sc-top-banner` (`"Cash on Delivery \| 100% Discreet Packaging \| Download App"` → `/app`) with session-persisted dismiss button. |
| **Dual Pill Language Toggle + Header/Mobile Nav Parity** | Upgraded `sc-language-toggle` to `English` / `বাংলা` dual pill switcher visible on all breakpoints; added `1-Click Order` CTA & `Blog` nav item to desktop & mobile nav; elevated circular Cart CTA in mobile bottom nav; added payment badges (COD, bKash, Rocket, Nagad, Cards) in footer. |
| **Homepage 18-Category Grid & Live Digital Clock** | Expanded `seed.py` taxonomy to all 18 reference categories (including `Intimate Outfit`, `Bikini Set`, `Stocking`, `Body Suit` with Bangla names), added `sc-live-clock` beside "Top Categories", expanded tiles to 18 (9×2 desktop / horizontal mobile strip), and wired `i18n.pick()` across homepage sections. |
| **PDP Live Social Proof & 3-Tab Bilingual Size Guide** | Added `products.view_count` (migration `9d7e3f1a2b4c`) + active viewers pill (`👁️ N viewing now \| 🔥 M total views`), unified 3-tab bilingual Size Guide (`Bra Size`, `Panty Size`, `Nighty Size`) always accessible on PDP, and missing-options alert dialog. |
| **Quick-View / Quick-Add Modal & Checkout Parity** | Added clickable gallery thumbnails, qty stepper, live total price and Buy Now to `QuickAddDialogComponent`; added inline qty `-`/`+`, remove, coupon apply/remove and Smart Auto-Fill to `/checkout`. |
| **Blog Topic Tabs & Search + Route Aliases** | Added `q` search param to `GET /blog/posts`, topic filter tabs (`All Topics`, `Life Style`, `Care & Hygiene`) + search bar on `/blog`, and redirect aliases for reference URLs (`/track-your-order`, `/wishlists`, `/affiliate`, `/register`, `/ios-app`, policy slugs). |
| **Admin Server-Side Filters** | Added `unanswered` filter on `GET /admin/questions` and `date_from`/`date_to` filters on `GET /admin/audit-logs`, wired to Admin Q&A and Audit Log pages. |

## 5. Risks & decisions

| Risk / decision | Mitigation |
|---|---|
| Image search quality depends on the embeddings model and catalog photos | Ship behind a setting flag; measure click-through from results |
| Analytics and Pixel add privacy and performance cost | Load lazily after first interaction; no PII in events; consent banner if required |
| "More to Love" infinite list hurts LCP/CLS | Server-render the first 12 items, load the rest on scroll with reserved space |
| Q&A spam | Login or OTP required to ask; questions publish only after moderation; rate limit (existing `rate_limit`) |
| Compare adds little value for lingerie | Kept at P3 (decision from doc 02) |
