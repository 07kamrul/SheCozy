# 09 — Database Design (PostgreSQL)

Conventions:
- `snake_case`, plural table names
- PK `id BIGINT GENERATED ALWAYS AS IDENTITY` (internal), plus a `public_id UUID` where the ID is exposed in URLs or apps
- `created_at`/`updated_at TIMESTAMPTZ DEFAULT now()`
- money is `NUMERIC(12,2)` in BDT
- soft delete through `deleted_at` on catalog/content only
- extensions: `pg_trgm`, `unaccent`, `citext`, `vector`.

## 1. ER diagram (core)

```mermaid
erDiagram
  users ||--o{ addresses : has
  users ||--o{ user_roles : has
  roles ||--o{ user_roles : ""
  roles ||--o{ role_permissions : ""
  permissions ||--o{ role_permissions : ""
  users ||--o{ refresh_tokens : ""

  categories ||--o{ categories : parent
  categories ||--o{ product_categories : ""
  products ||--o{ product_categories : ""
  brands ||--o{ products : ""
  size_charts ||--o{ categories : default_chart
  products ||--o{ product_images : ""
  products ||--o{ product_variants : ""
  product_variants ||--o{ variant_attribute_values : ""
  attribute_values ||--o{ variant_attribute_values : ""
  attributes ||--o{ attribute_values : ""
  product_images ||--o| product_image_embeddings : ""

  product_variants ||--o{ inventory_levels : ""
  warehouses ||--o{ inventory_levels : ""
  product_variants ||--o{ stock_movements : ""
  suppliers ||--o{ purchase_orders : ""
  purchase_orders ||--o{ purchase_order_items : ""
  product_variants ||--o{ purchase_order_items : ""

  users ||--o{ carts : ""
  carts ||--o{ cart_items : ""
  product_variants ||--o{ cart_items : ""

  users ||--o{ orders : places
  orders ||--o{ order_items : ""
  product_variants ||--o{ order_items : ""
  orders ||--o{ order_status_history : ""
  orders ||--o{ payments : ""
  payments ||--o{ refunds : ""
  orders ||--o{ shipments : ""
  shipments ||--o{ shipment_events : ""
  orders ||--o{ return_requests : ""
  return_requests ||--o{ return_items : ""
  coupons ||--o{ coupon_redemptions : ""
  orders ||--o| coupon_redemptions : ""
  campaigns ||--o{ campaign_products : ""

  products ||--o{ reviews : ""
  users ||--o{ reviews : ""
  order_items ||--o| reviews : verifies
  products ||--o{ product_questions : ""
  users ||--o{ wishlist_items : ""
  products ||--o{ wishlist_items : ""
  users ||--o{ notifications : ""
  users ||--o{ device_tokens : ""
```

## 2. Tables

### 2.1 Identity & access
| Table | Key columns |
|---|---|
| `users` | id, public_id uuid UQ, kind (`customer`/`staff`), full_name, phone varchar(15) UQ (E.164), email citext UQ NULL, password_hash NULL, is_phone_verified bool, status (`active`/`blocked`/`deleted`), last_login_at, locale (`en`/`bn`), marketing_opt_in bool, totp_secret_enc NULL, risk_flags jsonb |
| `roles` | id, name UQ (`super_admin`, `admin`, `order_manager`, `inventory_manager`, `content_editor`, `support`, `accountant`), description |
| `permissions` | id, code UQ (e.g. `orders.update_status`) |
| `role_permissions` | role_id, permission_id (PK both) |
| `user_roles` | user_id, role_id (PK both) |
| `refresh_tokens` | id, user_id, token_hash UQ, family_id uuid, expires_at, revoked_at, user_agent, ip |
| `otp_requests` | id, phone, purpose (`login`/`checkout`/`reset`), code_hash, attempts, expires_at, consumed_at — *(Redis primary, table for audit)* |
| `addresses` | id, user_id, label, recipient_name, phone, division_id, district_id, area_id, address_line, landmark, is_default |
| `divisions` / `districts` / `areas` | id, name_en, name_bn, parent FK; `areas.shipping_zone_id`, courier area codes jsonb |

### 2.2 Catalog
| Table | Key columns |
|---|---|
| `categories` | id, parent_id NULL, slug UQ, name_en, name_bn, description, image_url, icon_url, sort_order, is_active, is_featured, size_chart_id NULL, seo_title, seo_description |
| `brands` | id, slug UQ, name, logo_url, is_active |
| `attributes` | id, code UQ (`size`, `color`, `cup`, `hook`), name_en, name_bn, display (`button`/`swatch`) |
| `attribute_values` | id, attribute_id, value, label_en, label_bn, color_hex NULL, sort_order — UQ(attribute_id, value) |
| `products` | id, public_id, slug UQ, name_en, name_bn, short_description, short_description_bn, description_html, description_html_bn, brand_id NULL, primary_category_id, unit (`pcs`/`set`/`pair`), status (`draft`/`active`/`archived`), is_featured, tags text[], search_vector tsvector (generated), avg_rating numeric(2,1), review_count, sold_count, seo_title, seo_description, published_at, deleted_at |
| `product_categories` | product_id, category_id (PK) |
| `product_images` | id, product_id, variant_color_value_id NULL, url, width, height, alt, sort_order, blurhash |
| `product_variants` | id, product_id, sku UQ, barcode NULL, price, compare_at_price NULL, cost_price, weight_grams, is_active |
| `variant_attribute_values` | variant_id, attribute_value_id (PK); UQ combo enforced in service |
| `size_charts` | id, name, content jsonb (tabs → columns → rows, note; for Bangla pages also `name_bn`, `title_bn`, `columns_bn`, `note_bn`, and in `words_bn` the cells that are words; numbers are in `rows` only) |
| `product_image_embeddings` | product_image_id PK, embedding vector(512), model_version |
| `product_questions` | id, product_id, user_id NULL, guest_name, question, answer, answered_by, status (`pending`/`published`/`rejected`) |

### 2.3 Inventory & purchasing
| Table | Key columns |
|---|---|
| `warehouses` | id, code UQ, name, address, is_default |
| `inventory_levels` | variant_id, warehouse_id (PK), on_hand int ≥0, reserved int ≥0, reorder_point, reorder_qty, bin_location — CHECK (reserved ≤ on_hand) |
| `stock_movements` | id, variant_id, warehouse_id, qty_delta int, type (`purchase_receipt`,`sale`,`return_restock`,`damage`,`adjustment`,`transfer_in`,`transfer_out`,`count_correction`), reason, ref_type, ref_id, unit_cost, created_by, created_at — **append-only** |
| `suppliers` | id, name, contact_person, phone, email, address, payment_terms, lead_time_days, rating, notes, is_active |
| `purchase_orders` | id, code UQ, supplier_id, status (`draft`,`ordered`,`partially_received`,`received`,`cancelled`), expected_at, subtotal, shipping_cost, other_costs, total, notes, created_by |
| `purchase_order_items` | id, purchase_order_id, variant_id, qty_ordered, qty_received, unit_cost, landed_unit_cost |
| `stock_alert_subscriptions` | id, variant_id, user_id NULL, phone/email, notified_at |

### 2.4 Cart, wishlist
| Table | Key columns |
|---|---|
| `carts` | id, public_id (guest token), user_id NULL UQ-when-active, coupon_code NULL, expires_at |
| `cart_items` | id, cart_id, variant_id, qty — UQ(cart_id, variant_id) |
| `wishlist_items` | user_id, product_id (PK), created_at |

### 2.5 Promotions & merchandising
| Table | Key columns |
|---|---|
| `coupons` | id, code citext UQ, type (`percent`,`fixed`,`free_shipping`), value, min_order_amount, max_discount_amount, starts_at, ends_at, usage_limit, per_customer_limit, first_order_only, scope (`all`,`categories`,`products`), scope_ids bigint[], is_active |
| `coupon_redemptions` | id, coupon_id, order_id UQ, user_id NULL, phone, discount_amount |
| `campaigns` | id, slug, name, name_bn, type (`flash_deal`,`collection`), banner_url, starts_at, ends_at, is_active |
| `campaign_products` | campaign_id, product_id, special_price NULL, discount_percent NULL, sort_order |
| `banners` | id, placement (`home_hero`,`home_mid`,`category_top`,`app_home`), image_desktop, image_mobile, link_url, starts_at, ends_at, sort_order, is_active |
| `home_sections` | id, type (`category_tiles`,`flash_deal`,`product_grid`,`product_carousel`,`banner`), title_en, title_bn, config jsonb (source: tag/collection/category/manual ids), sort_order, platform (`web`,`app`,`both`) |

### 2.6 Orders, payments, shipping, returns
| Table | Key columns |
|---|---|
| `orders` | id, public_id, code UQ (`SC` + sequence, e.g. SC100245), user_id NULL, customer_name, phone, email NULL, shipping address snapshot (division, district, area, address_line), shipping_zone_id, status, payment_status, payment_method, source (`web`,`app`,`admin_phone`,`whatsapp`), subtotal, discount_total, shipping_fee, cod_charge, grand_total, coupon_code, customer_note, admin_note, risk_score smallint, risk_reasons text[], confirmed_at, shipped_at, delivered_at, cancelled_at, cancel_reason, ip, user_agent, idempotency_key UQ NULL |
| `order_items` | id, order_id, variant_id, product_name, variant_label ("34 / Black"), sku, image_url, unit_price, qty, discount NULL (this line's share of `discount_total`, for exact refunds; NULL on orders from before it was recorded), line_total, unit_cost (for COGS) |
| `order_status_history` | id, order_id, from_status, to_status, note, is_note_public (false: only staff see the note), actor_type (`system`,`staff`,`customer`,`courier`), actor_id, created_at |
| `payments` | id, order_id, method (`cod`,`bkash`,`nagad`,`sslcommerz`), provider_ref (payment ID), provider_txn_id, amount, status (`initiated`,`pending`,`succeeded`,`failed`,`cancelled`), raw_response jsonb, paid_at — UQ(method, provider_txn_id) |
| `refunds` | id, payment_id, return_request_id NULL, amount, method, status, provider_ref, processed_by, processed_at, notes |
| `shipping_zones` | id, code (`inside_dhaka`,`sub_dhaka`,`outside_dhaka`), name, base_fee, per_kg_extra, free_shipping_threshold NULL, est_days_min, est_days_max |
| `shipments` | id, order_id, courier (`steadfast`,`pathao`,`redx`,`manual`), consignment_id, tracking_code, status (`pending`,`booked`,`picked_up`,`in_transit`,`delivered`,`partial_delivered`,`returned`,`cancelled`), cod_amount, delivery_charge, cod_fee, booked_at, delivered_at, remitted_at, remittance_ref |
| `shipment_events` | id, shipment_id, courier_status, mapped_status, message, occurred_at, raw jsonb |
| `return_requests` | id, code UQ, order_id, user_id NULL, type (`return`,`exchange`), reason (`damaged`,`wrong_item`,`wrong_size`,`other`), status (`requested`,`approved`,`rejected`,`pickup_scheduled`,`received`,`inspected`,`refunded`,`exchanged`,`closed`), evidence_urls text[], resolution_note |
| `return_items` | id, return_request_id, order_item_id, qty, condition (`resellable`,`damaged`), exchange_variant_id NULL |
| `customer_blocklist` | id, phone UQ, reason, created_by |

**Order status enum:** `pending → confirmed → processing → shipped → delivered`, with side exits `on_hold`, `cancelled`, `delivery_failed`, `returned`. Payment status: `unpaid`, `pending`, `partially_paid`, `paid`, `partially_refunded`, `refunded`.

### 2.7 Reviews, content, notifications, system
| Table | Key columns |
|---|---|
| `reviews` | id, product_id, user_id, order_item_id UQ NULL, rating 1–5, title, body, image_urls text[], status (`pending`,`published`,`rejected`), is_verified_purchase |
| `blog_categories` / `blog_posts` | posts: slug UQ, title, excerpt, content_html, title_bn, excerpt_bn, content_html_bn, cover_url, category_id, author_id, locale, status, published_at, seo fields |
| `pages` | slug UQ, title_en, title_bn, content_en, content_bn, seo fields, is_active |
| `faqs` | id, group, question_en/bn, answer_en/bn, sort_order |
| `settings` | key UQ, value jsonb, is_public (brand, contact, social, fees, feature flags) |
| `newsletter_subscribers` | email UQ, status, created_at |
| `notification_templates` | code UQ (`order_placed`,`order_shipped`…), channel (`sms`,`email`,`push`), locale, subject, body (Jinja-safe placeholders) |
| `notifications` | id, user_id, type, title, body, data jsonb, read_at |
| `device_tokens` | id, user_id NULL, token UQ, platform, locale, last_seen_at |
| `outbound_messages` | id, channel, to (masked + hashed), template_code, status, provider_ref, error, sent_at |
| `outbox_events` | id, event_type, payload jsonb, status, attempts, available_at |
| `audit_logs` | id, actor_id, action, entity_type, entity_id, before jsonb, after jsonb, ip, created_at |
| `affiliates` / `affiliate_referrals` / `affiliate_payouts` | Phase 4 |
| `expenses` | id, category (`ads`,`packaging`,`salary`,`rent`,`courier`,`other`), amount, spent_on, note — for P&L |

## 3. Indexing plan
| Index | Purpose |
|---|---|
| `products (status, published_at DESC)` | listing newest |
| `product_categories (category_id, product_id)` | category listing |
| `products USING GIN (search_vector)` + `USING GIN (name_en gin_trgm_ops)` + `(name_bn gin_trgm_ops)` | search & typeahead |
| `product_variants (product_id)`, `UQ (sku)` | |
| `variant_attribute_values (attribute_value_id, variant_id)` | facet filters |
| `inventory_levels (variant_id)` | availability |
| `product_image_embeddings USING hnsw (embedding vector_cosine_ops)` | image search |
| `orders (status, created_at DESC)`, `orders (phone)`, `orders (user_id, created_at DESC)`, `UQ (code)` | admin lists, track, history |
| `payments (order_id)`, `UQ (method, provider_txn_id)` | |
| `shipments (consignment_id)`, `(status)` | webhooks |
| `stock_movements (variant_id, created_at DESC)` | ledger |
| `reviews (product_id, status, created_at DESC)` | |
| `outbox_events (status, available_at)` partial `WHERE status='pending'` | dispatcher |
| `audit_logs (entity_type, entity_id)` | |

## 4. Reporting views (materialized, refreshed nightly)
- `mv_daily_sales` (date, orders, items, gross, discounts, shipping, net, cogs, gross_margin, by source/payment method)
- `mv_product_performance` (variant, units sold 7/30/90d, revenue, return rate, stock cover days)
- `mv_customer_ltv` (customer, first/last order, orders, revenue, refusals)
- `mv_courier_performance` (courier, zone, delivered %, avg days, returned %)

## 5. Migrations & data rules
- Alembic, one migration per PR, with review required. Destructive changes use the **expand → migrate → contract** pattern.
- Seed scripts: divisions/districts/areas of Bangladesh (64 districts, thanas), roles/permissions, default shipping zones, attributes (sizes, colors), size-chart templates.
- Backups: nightly `pg_dump` plus WAL archiving to S3 (point-in-time recovery for 7 days); monthly restore drill.
