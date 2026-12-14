# 03 — Feature Specification

Priority: **P0** = launch blocker (MVP), **P1** = within 1 month of launch, **P2** = growth phase.
Channels: **W** = web storefront, **A** = mobile app, **AD** = admin.

## 1. Customer-facing features

### 1.1 Catalog & discovery
| ID | Feature | Pri | Ch | Acceptance criteria |
|---|---|---|---|---|
| C-01 | Category tree (2 levels) with mega-menu / drawer | P0 | W A | Admin-managed order; SEO slug; image + icon |
| C-02 | Product listing with pagination / infinite scroll (app) | P0 | W A | 24 per page; SSR on web |
| C-03 | Faceted filters: price range, size, color, brand, in-stock | P0 | W A | Only values present in the result set; counts shown; URL query reflects state |
| C-04 | Sort: newest, price ↑↓, best selling, top rated | P0 | W A | |
| C-05 | Text search with typeahead suggestions | P0 | W A | Products + categories within 150 ms p95; typo-tolerant (pg_trgm); Bangla + English |
| C-06 | Product detail: gallery, zoom, variant selector, stock state | P0 | W A | Cannot add without size/color; out-of-stock variants disabled |
| C-07 | Size chart modal per category template (bilingual) | P0 | W A | Admin edits tables in a structured form |
| C-08 | Related products (same category / tags) & "Top selling" | P0 | W A | |
| C-09 | Recently viewed | P1 | W A | Local storage / device |
| C-10 | Recommended ("Customers also bought") | P2 | W A | Co-purchase stats computed by a nightly job |
| C-11 | Image-based search | P2 | W A | See §4 |
| C-12 | Compare products (up to 4) | P2 | W | Client-side list |
| C-13 | Collections & campaign landing pages | P1 | W A | e.g. `/collections/eid-2027` |
| C-14 | Product Q&A | P1 | W A | Guest questions held for moderation |

### 1.2 Cart & checkout
| ID | Feature | Pri | Ch | Acceptance criteria |
|---|---|---|---|---|
| K-01 | Cart (guest + logged-in, merged on login) | P0 | W A | Server-side cart, guest token in cookie / secure storage |
| K-02 | Mini-cart dropdown / drawer | P0 | W | |
| K-03 | Buy Now (skip cart) | P0 | W A | |
| K-04 | Guest checkout: name, phone, address (Division → District → Area), note | P0 | W A | BD phone validation `^01[3-9]\d{8}$` |
| K-05 | Delivery fee by zone (Inside Dhaka / Sub-Dhaka / Outside) + free-shipping threshold | P0 | W A | Fees configured in admin |
| K-06 | Coupon code apply/remove with clear error messages | P0 | W A | Server re-validates on order placement |
| K-07 | Payment: COD | P0 | W A | |
| K-08 | Payment: bKash (Tokenized Checkout) | P1 | W A | Webhook / callback verification + query API reconciliation |
| K-09 | Payment: SSLCommerz (cards, Nagad, Rocket, etc.) | P1 | W A | IPN validation |
| K-10 | Nagad direct | P2 | W A | |
| K-11 | Optional COD phone OTP verification | P1 | W A | Rule-based: first order / outside Dhaka / > ৳3,000 |
| K-12 | Partial advance (delivery fee via bKash) for risky COD | P2 | W A | Rule engine flag |
| K-13 | Order confirmation page + SMS + email (if given) | P0 | W A | Neutral wording |
| K-14 | Address book (saved addresses, default) | P1 | W A | |

### 1.3 Account
| ID | Feature | Pri | Ch |
|---|---|---|---|
| U-01 | Register/login with phone + OTP | P0 | W A |
| U-02 | Email + password login, forgot password | P1 | W A |
| U-03 | Google sign-in (Facebook later) | P2 | W A |
| U-04 | Dashboard: recent orders, wishlist count, addresses | P1 | W A |
| U-05 | Order history & detail with status timeline | P0 | W A |
| U-06 | Track order (guest: order code + phone) | P0 | W A |
| U-07 | Wishlist | P1 | W A |
| U-08 | Reviews (verified purchase, rating + text + photos) | P1 | W A |
| U-09 | Back-in-stock & price-drop subscription | P1 | W A |
| U-10 | Notification center | P1 | W A |
| U-11 | Return/exchange request from order detail | P1 | W A |
| U-12 | Delete account & personal data | P1 | W A |
| U-13 | Affiliate application & dashboard | P2 | W |
| U-14 | Loyalty points | P2 | W A |

### 1.4 Content & engagement
| ID | Feature | Pri | Ch |
|---|---|---|---|
| T-01 | Home page builder (banner slider, category tiles, flash deal, product sections) | P0 | W A AD |
| T-02 | Blog (categories, Bangla/English posts, SEO) | P1 | W |
| T-03 | Static pages: About, Contact, FAQ, Terms, Privacy, Return, Shipping, Support | P0 | W A |
| T-04 | Newsletter subscribe | P1 | W |
| T-05 | WhatsApp floating button + hotline | P0 | W A |
| T-06 | Language toggle EN / বাংলা | P1 | W A |
| T-07 | Push notifications (campaigns, order status) | P1 | A |
| T-08 | PWA (installable, offline shell) | P1 | W |

### 1.5 SEO & analytics
| ID | Feature | Pri |
|---|---|---|
| S-01 | Angular SSR, clean slugs, canonical URLs, meta/OG per page (admin-editable) | P0 |
| S-02 | `sitemap.xml`, `robots.txt`, JSON-LD (Product, Offer, BreadcrumbList, Organization, Article) | P0 |
| S-03 | GA4 + Google Tag Manager; e-commerce events (view_item, add_to_cart, begin_checkout, purchase) | P0 |
| S-04 | Meta Pixel + **Conversions API (server-side)** for purchase events | P0 |
| S-05 | Product feed (Meta catalog / Google Merchant) XML/CSV | P1 |
| S-06 | Core Web Vitals: LCP < 2.5 s on 4G, CLS < 0.1 | P0 |

## 2. Admin features
See [11-admin-dashboard.md](11-admin-dashboard.md) for the full specification.

## 3. Non-functional requirements
| Area | Requirement |
|---|---|
| Performance | API p95 < 300 ms for catalog reads (cached), < 800 ms for checkout; storefront TTFB < 600 ms |
| Scale (launch target) | 50k monthly visitors, 300 orders/day peak (Eid ×5) without re-architecture |
| Availability | 99.5% monthly; daily DB backups + point-in-time recovery (WAL) |
| Security | OWASP ASVS L2 baseline; rate limiting; JWT rotation; RBAC; audit log |
| Privacy | Neutral notifications; PII minimization; masked phones for non-privileged roles |
| Accessibility | WCAG 2.2 AA on storefront core flows |
| Localization | EN + BN UI strings; Bangla numerals optional; BDT `৳` formatting `৳1,250` |
| Observability | Structured JSON logs, request IDs, Sentry errors, Prometheus metrics, uptime checks |

## 4. Image-based search — evaluation

**How the reference does it:** an upload/camera/paste modal with a crop box. A `vector` field suggests an embedding is computed and compared against product embeddings.

**SheCozy design:**
1. **Model:** CLIP-family image encoder (open-source `open_clip` ViT-B/32 or SigLIP). It runs on CPU in a worker container. ViT-B/32 takes about 50–150 ms per image on 2 vCPU.
2. **Indexing:** when product images are uploaded, a Celery task creates a 512-dim embedding per image and stores it in `product_image_embeddings (vector(512))` with a `pgvector` HNSW index (cosine).
3. **Query:** the client crops the image and uploads it (max 2 MB, resized to 512 px on the client) to `POST /api/v1/search/image`. The server embeds it, runs a k-NN query (top 40 images), groups them by product, filters to active and in-stock products, and returns the ranked products.
4. **Cost:** no external API fees. A 4 GB RAM worker is enough for 10k images. If load grows, move the encoder to a dedicated inference container.
5. **Quality:** good at matching color, pattern and style. Weaker on fine details. Combine it with a category filter to improve results.
6. **Effort:** about 1.5–2 weeks (backend 1 week, web + app UI 0.5–1 week).
7. **Privacy:** uploaded query images are processed in memory and **not stored** (stated in the UI).

**Verdict:** worth building in Phase 4. Many customers find products as screenshots on Facebook or TikTok, so this matches real behavior. It is not needed for launch.

## 5. Out of scope (for now)
Multi-vendor marketplace, multi-currency, live chat built in-house (use WhatsApp / Messenger plugin instead), AR try-on.
