# 11 — Admin Dashboard Specification

App: `https://shecozybd.com/admin` (Angular SPA, served by the storefront's server). The layout has a collapsible left sidebar, a top bar (global search for order code, phone or SKU; notifications bell; profile) and responsive tables. Every list has server-side search, filters, sorting, pagination, column chooser and CSV export.

## 1. Roles & permission matrix (defaults; editable)

| Module | Super Admin | Admin | Order Mgr | Inventory Mgr | Content Editor | Support | Accountant |
|---|---|---|---|---|---|---|---|
| Dashboard | ✔ | ✔ | ✔ (ops) | ✔ (stock) | – | ✔ (ops) | ✔ (finance) |
| Products/Catalog | ✔ | ✔ | read | ✔ | read | read | read |
| Inventory/Purchasing | ✔ | ✔ | read | ✔ | – | – | read |
| Orders/Shipments | ✔ | ✔ | ✔ | read | – | ✔ (no price edits) | read |
| Returns/Refunds | ✔ | ✔ | ✔ (approve) | receive | – | create | refund |
| Customers (full phone) | ✔ | ✔ | ✔ | – | – | ✔ | masked |
| Marketing/Coupons | ✔ | ✔ | – | – | ✔ | – | read |
| Content/Blog/Pages | ✔ | ✔ | – | – | ✔ | – | – |
| Reports – finance | ✔ | ✔ | – | – | – | – | ✔ |
| Settings / Users & Roles | ✔ | settings | – | – | – | – | – |
| Audit log | ✔ | ✔ | – | – | – | – | – |

## 2. Modules

### 2.1 Dashboard overview
- **KPI cards** (today / 7d / 30d with % change): Revenue, Orders, AOV, New customers, Delivered %, Refusal %, Pending confirmation count.
- **Charts:** sales over time (line), orders by status (stacked bar), revenue by category (bar), payment method split, top 10 products, courier performance.
- **Action queues:** orders awaiting confirmation (> 2h highlighted), high-risk orders, low-stock SKUs, pending returns, unanswered questions, reviews to moderate.

### 2.2 Products & catalog
- **Product list:** thumbnail, name, SKU count, price range, total stock, status, category. Bulk actions: publish/unpublish, change category, set discount %, delete.
- **Product editor** (tabs):
  1. **Basic:** name EN/BN, slug (auto, editable), brand, categories (multi), tags, unit, short description, rich description.
  2. **Media:** drag-drop multi-upload, reorder, set main image, tie images to a color, alt text.
  3. **Variants:** pick attributes (Size: 32–40; Color: Black, Skin…) → **generate matrix** → per-variant SKU (auto pattern `SC-{CAT}-{ID}-{SIZE}-{COLOR}`), price, compare price, cost, barcode, weight, active toggle, opening stock.
  4. **Size chart:** pick a template or override.
  5. **SEO:** meta title/description, OG image, live Google preview.
  6. **Related:** manual related products.
- Category tree editor (drag to reorder or nest), brand CRUD, attribute/value CRUD with color swatches, size-chart template builder (table editor with bilingual notes).
- **CSV import/export:** products and variants, with a validation report before commit.

### 2.3 Inventory & stock
- Stock grid per variant: on hand, reserved, available, reorder point, cover days (from 30-day sales).
- **Adjustments:** type + reason required (damage, found, count correction); bulk adjust from CSV.
- Movement ledger (filter by SKU, type, date), with a link to the source document (order, PO, return).
- Low-stock list → **"Create PO"** pre-filled with suggested quantity (`reorder_qty` or 30-day velocity × lead time).
- Cycle count: generate a count sheet → enter counted quantities → variance report → post corrections.
- Barcode label printing (SKU QR or Code128) for shelves and packing.

### 2.4 Suppliers & purchasing
- Supplier profiles: contact details, terms, lead time, rating, PO history, spend.
- Purchase order lifecycle: draft → ordered (PDF/WhatsApp-share) → receive (partial/full, enter landed costs) → closed. Receiving posts stock movements and updates weighted-average cost.
- Supplier payables summary (paid vs due), recorded manually in Phase 1.

### 2.5 Orders
- **Order list tabs:** All · Pending · Confirmed · Processing · Shipped · Delivered · Cancelled · Returned · On Hold · High Risk.
- Each row shows: code, date, customer, phone (masked by role), items count, total, payment method/status, source, risk badge, courier, age.
- **Order detail:**
  - items (with stock per item)
  - customer panel: order count, delivered/refused history, **courier success ratio**, notes
  - address (editable before shipping)
  - payment panel
  - status timeline
  - internal notes
  - **actions:** Confirm · Hold · Cancel (reason) · Edit items · Apply discount · Book courier · Print invoice and label · Send SMS (template) · WhatsApp click-to-chat.
- **Phone/WhatsApp order entry:** search customer by phone → add products → address → payment → place (source=`admin_phone`).
- **Bulk:** confirm, book courier, print invoices and labels (A4 / 4×6 thermal), export.
- **Packing view:** a pick list grouped by SKU for all confirmed orders, plus a scan-to-pack check.

### 2.6 Shipping & delivery
- Shipping zones and fees editor; mapping of district/area to zone; per-courier area codes.
- Courier settings (API keys, default pickup store, default courier per zone).
- Shipment board: booked / picked / in transit / delivered / returned; overdue highlights (beyond the zone's estimated days).
- **COD remittance reconciliation:** import a courier payout CSV or pull it through the API → match to shipments → mark paid → list mismatches.
- Returned-to-sender intake: receive the parcel, restock or mark damaged.

### 2.7 Payments
- Payments list: method, gateway ref, amount, status, order link. Manual "Verify with gateway" button.
- Prepaid failures and pending list. Daily reconciliation report from gateway settlements.

### 2.8 Returns, refunds, cancellations
- **RMA queue:** request details, evidence photos, policy check (panty = not eligible, within 72h).
- **Actions:** approve → schedule pickup (courier reverse) → receive → inspect (resellable/damaged) → resolve (refund amount / exchange variant / reject).
- **Refunds:** amount (full or partial, incl. shipping), method (bKash payout, gateway refund API, cash). Requires the `returns.refund` permission and is logged in the audit trail.
- Cancellation reasons report.

### 2.9 Customers
- List: name, phone, orders, total spent, last order, delivered %, tags (VIP, refuser), blocked flag.
- Profile: orders, addresses, returns, reviews, notes, marketing consent. Actions: **block / blocklist phone**, reset access.

### 2.10 Marketing
- **Coupons:** all rules from the schema; usage stats; auto-generated unique codes for influencers.
- **Campaigns/flash deals:** schedule, product picker with special prices, countdown banner.
- **Banners:** desktop/mobile images, placement, schedule, link, preview.
- **Home page builder:** drag-sort sections, configure each (source = collection/category/tag/manual), separately for web and app, with live preview.
- Newsletter export; push/SMS broadcast (opt-in segments: all, bn, en, buyers in last 90d), with estimated cost shown before sending.
- Affiliates (Phase 4): applications, approval, commission rates, payouts.

### 2.11 Content
- Blog posts (rich editor, cover, category, locale, SEO, schedule publish), blog categories.
- CMS pages (About, Policies, Size Guide…) in EN/BN; FAQ manager (groups, ordering); footer and menu links.

### 2.12 Reviews & Q&A
- Moderation queue (approve/reject/reply), filter by rating, verified flag; reply to questions (shown publicly).

### 2.13 Reports & analytics (date range, compare period, CSV/XLSX)
| Report | Contents |
|---|---|
| Sales | Revenue, orders, AOV, discounts, shipping by day/week/month; by source, payment method, zone |
| Products | Units/revenue per product/variant, sell-through, return rate, slow movers, dead stock |
| Inventory | Stock value at cost, cover days, stock-outs, adjustment/shrinkage |
| Customers | New vs returning, repeat rate, top customers, cohort retention |
| Delivery | Courier delivered %, avg delivery time, refusal % by zone/courier |
| Marketing | Coupon usage & cost, campaign revenue, affiliate sales |
| **Finance (P&L)** | Net sales − COGS − courier costs − gateway fees − packaging − expenses = operating profit; COD receivable outstanding |

### 2.14 Settings
General (store name, logo, colors/tokens, contact, social, hotline/WhatsApp), localization, checkout (guest checkout on/off, OTP rules, COD max amount, advance-payment rules), payments (credentials per gateway, sandbox toggle), couriers, SMS gateway and sender ID, email, SEO defaults and analytics IDs (GA4, Pixel, CAPI token), discreet-shipping label text, maintenance mode, app min version.

### 2.15 Admin users, roles, audit
Invite staff, assign roles, force 2FA for admin roles, deactivate users. Role editor (permission checkboxes). Searchable audit log with before/after diff.
