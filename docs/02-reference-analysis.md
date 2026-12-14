# 02 — Reference Website Analysis (brashopbd.com)

Analyzed 2026-12-13 from live HTML: home, `/category/padded-bra`, `/product/anti-sagging-push-up-bra`, `/faq`, `/return-policy`, `/blog`, `/track-your-order`, `/affiliate`.

## 1. Platform fingerprint

- **Platform:** a Laravel-based multi-vendor CMS. The fingerprints are the Active eCommerce CMS conventions: `/public/uploads/all/*.webp`, `aiz-*` CSS classes (`aiz-carousel`, `aiz-card-box`, `aiz-mobile-bottom-nav`), `/purchase_history`, `/seller-policy`, `/compare`, `/affiliate`, `/all-notifications`, and a CSRF meta token. The site is server-rendered HTML with jQuery/Bootstrap-style vendor bundles.
- **PWA:** has `manifest.json` and a service worker (`/sw.js`).
- **Android app:** an APK download link (`/brashop-v2.apk`, sideloaded) plus an `/ios-app` page.
- **Analytics:** Google Analytics 4 through gtag.
- **SEO:** title, meta description and keywords, Open Graph and Twitter cards, `robots: index, follow`, and slug URLs (`/product/{slug}`, `/category/{slug}`).
- **Image search:** the search form has a hidden `vector` field, and a crop-and-upload modal posts the image. This points to embedding (vector) similarity search on the server.

**Takeaway:** most features we see come from that CMS. SheCozy rebuilds the same *capability set* on the requested stack, with a cleaner architecture and native apps.

## 2. Visual design system (observed)

| Token | Reference | SheCozy plan |
|---|---|---|
| Primary color | `#ED0080` (hot magenta), CSS var `--primary` | Own palette with the same role mapping. Proposal: **Berry Rose `#D81B60`**, soft tint `#FCE4EC`, dark `#880E4F` (open question) |
| Font | Open Sans 300–800 | **Poppins** (Latin) + **Hind Siliguri** (Bangla). Bangla must render well |
| Layout | Bootstrap-like 12-col grid, container ~1200–1320px, white background, light-gray section separators | Same grid rhythm, Tailwind container `max-w-7xl` |
| Product card | Square image (webp, lazy-load placeholder), price in primary color (৳ prefix, bold), 2-line title, hover reveals wishlist/compare/cart icons | Same anatomy + discount badge + rating stars |
| Icons | Line icons (Line Awesome-style) | Lucide / Material Symbols Outlined |
| Mobile | Fixed bottom nav: Home · Categories · Cart (count) · Notifications · Account | Same 5-tab bottom nav (web + app) |

## 3. Page-by-page structure

### 3.1 Header (all pages)
1. **Top bar:** language switcher (English, with Bangla labels mixed into the UI), currency (Taka ৳), hotline `+880…`, Login | Sign Up.
2. **Main header:** logo, search box with **"Search by image"** camera icon, Compare (count), Wishlist (count), Cart (count + mini-cart dropdown "Your Cart is empty").
3. **Nav bar:** Track Order · ব্লগ (Blog) · **Bra ▾** (Padded, Strapless, Push Up, Silicon, Minimizer, Sports, Nursing, Cotton) · Bra Panty Set · Panty · Tops · Nightwear · Outfit · Shape Wear · Bikini · Accessories.
4. **Mobile:** hamburger drawer with the same tree, a search bar, and the bottom tab bar.

### 3.2 Homepage (section order)
1. **Hero banner slider** (`home-banner-area`, carousel) next to or below the category list.
2. **Top Categories:** an icon/image tile grid with 18 categories.
3. **Flash deal / countdown block** (timer "12:00 AM :00" placeholder) — timed campaign products.
4. **Category quick list** (repeat of the categories as chips/links).
5. **"More to Love"** product grid (~48 products) + "See More".
6. **"New Arrival"** carousel + "See More".
7. **Footer** (below).

### 3.3 Category / listing page (`/category/{slug}`)
- Breadcrumb: Home › All categories › "Padded Bra".
- **Left sidebar filters:** Categories tree, **Price range** slider, **Filter by Size** (checkbox list: XXXL…S, 30–44, A–D, Free/One Size, 38D–48D, A-32…E-40, hook counts, accessory dimensions), **Brands** (checkbox).
- **Sort by:** Newest, Oldest, Price low→high, Price high→low.
- Product grid (4 columns desktop, 2 mobile), numbered pagination (‹ 1 2 3 4 ›).
- *Issue seen:* size values from every attribute are mixed in one list (e.g. "5 cm x 5 Meter" shows under bras). **SheCozy improvement:** only show the attribute values that exist in the current result set (faceted counts).

### 3.4 Product details page (`/product/{slug}`)
- Image gallery with thumbnails (+ zoom).
- Title, **Price: ৳650 /Pcs**.
- **Size Chart modal** with tabs: Bra Size, Panty Size, Nighty Size. Bilingual (Bangla notes), inch measurements (under-bust/over-bust, waist/hip, chest/length), and Free Size guidance.
- Variant selectors: **Size** (32/34/36/38), **Color** (Black/Skin) as buttons.
- Quantity stepper, **Add to cart**, **Buy Now**, "Out of Stock" state.
- Add to wishlist, Add to compare.
- Sidebar: **Top Selling** products.
- Tabs: Description · Reviews · Download.
- **Related products** carousel.
- **Product Queries** (Q&A): customers must log in to ask; seller answers.
- Validation modal: "Please select a size and color before continuing."
- Login modal (phone with country code, remember me, social login).

### 3.5 Cart & checkout (inferred from the FAQ and the platform)
- Cart page → checkout: name, phone, full address (division/district/area), delivery zone fee, payment method (COD, bKash, Nagad, card), order note, coupon → order placed → confirmation page with order code.
- Guest checkout is allowed (the FAQ says only name, phone and address are needed).
- **Alternative channels:** hotline and WhatsApp ordering.

### 3.6 Account area
Login/registration (phone first), Purchase History (`/purchase_history`), Wishlist (`/wishlists`), Notifications (`/all-notifications`), Track Order (`/track-your-order`: order code + phone), Compare (`/compare`), Affiliate application (`/affiliate`: name, email, address, phone, "How will you affiliate?").

### 3.7 Content & policy pages
Blog (Bangla articles with a category such as "Care & Hygiene", excerpt and "View More"), FAQ (bilingual EN + BN), Terms & Conditions, Privacy Policy, Seller Policy, Return Policy, Support Policy, About (in the footer), Contact (in the footer).

### 3.8 Footer
4 columns: **About Us** (brand blurb), **Contact Us** (address, phone, email), **Subscribe** (newsletter email), **Useful Links** (policies, FAQ, Blog), **Account** (Login, Wishlist, Track Order, Order History, Affiliating). Bottom: © line and social icons (X, Facebook, Instagram). App download links.

## 4. Business rules extracted

| Rule | Reference behavior |
|---|---|
| COD | 100% nationwide |
| Prepaid | bKash, Nagad, card |
| Delivery time | Dhaka 24–48h; outside 2–4 business days |
| Packaging | Plain, unbranded, nothing on the label about the product |
| Returns | Report defects within 3 days (FAQ says 24h — inconsistent); panties never returnable; size exchange at customer's shipping cost; closed-box delivery |
| Size help | WhatsApp / hotline "size consulting" |
| Languages | English UI + Bangla content mixed |

## 5. Strengths to keep
- A clear category tree that matches how customers think (by bra type).
- Rich size-chart modal with Bangla notes, which cuts down size mistakes.
- Buy Now (one-click to checkout) and a low-friction guest checkout.
- Trust messaging around privacy and COD.
- A mobile bottom nav that feels like an app.
- Image search, which helps customers who saw a product on Facebook or TikTok.

## 6. Weaknesses → SheCozy improvements

| Weakness | SheCozy improvement |
|---|---|
| Filters mix unrelated size values; no facet counts | Faceted filters scoped to the category, with counts and color swatches |
| No reviews on many products; Q&A only after login | Verified-buyer reviews with photo, review incentives, guest Q&A with moderation |
| Policy inconsistency (24h vs 3 days) | One source of truth: policies managed in the CMS |
| APK sideload for Android | Proper Play Store + App Store apps (Flutter) |
| Heavy jQuery pages, base64 placeholders | Angular SSR, responsive webp/avif through a CDN, Core Web Vitals targets |
| No visible order-status timeline | Track page with courier events timeline + SMS links |
| Multi-vendor leftovers ("Seller Policy", "submit questions to seller") | Single-vendor wording throughout |
| Third-party brand names in filters | List only genuinely sourced brands |

## 7. Advanced features found

| Feature | Present | SheCozy phase |
|---|---|---|
| Image-based search (upload / camera / paste, crop box) | Yes | Phase 4 (see doc 03 §4) |
| Compare products | Yes | Phase 4 (low value for lingerie; keep it simple) |
| Affiliate program | Yes | Phase 4 |
| PWA + service worker | Yes | Phase 1 (Angular PWA) |
| Product Q&A | Yes | Phase 2 |
| Notifications center | Yes | Phase 2 |
| Multi-language / currency switch | Language yes; currency effectively BDT only | EN/BN i18n Phase 2; BDT only |

## 8. Decision needed: color identity

Matching the reference **layout** is fine. Using the same magenta plus the same layout plus the same category names would make SheCozy look like a clone, which weakens brand recall and invites a trade-dress complaint. Recommendation: same layout, SheCozy's own palette and logo. All colors are design tokens and admin-configurable, so changing them later is a single setting.
