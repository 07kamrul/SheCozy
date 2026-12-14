# 01 — SheCozy Business Plan & Business Model

> Figures marked *(est.)* are planning assumptions for Bangladesh as of late 2026. Check them against real supplier, courier and gateway quotes before you commit.

## 1. Concept

**SheCozy** is a direct-to-consumer (D2C) online store that sells women's intimate apparel, nightwear, shapewear and related accessories across Bangladesh. What it sells:
- comfort and correct fit, backed by size consulting
- a big, affordable range
- complete privacy: discreet packaging, neutral SMS and courier labels
- easy ordering: COD everywhere, ordering by WhatsApp or phone, and a mobile app.

**Positioning:** "Comfort that fits, delivered privately." The store sits between cheap marketplace sellers (no fit help, low trust) and imported premium brands (৳3,000+).

## 2. Business model & revenue

| Stream | Description | Phase |
|---|---|---|
| Product margin (core) | Buy wholesale or import, sell retail. Target gross margin 45–60% *(est.)* | Launch |
| Bundles & sets | Bra + panty sets, multi-packs; raise average order value (AOV) | Launch |
| Delivery fee recovery | Charge customers ৳70 inside Dhaka / ৳130 outside *(est., configurable)* | Launch |
| Private label "SheCozy Basics" | Own-brand basics from manufacturers; margin 60%+ | 6–12 months |
| Affiliate / influencer program | Commission per referred sale; drives growth rather than revenue | Phase 4 |
| Wholesale / B2B | Bulk orders for boutiques outside Dhaka | Year 2 |

**Unit economics (example order, est.):**

| Item | ৳ |
|---|---|
| Average order value (1.6 items) | 1,100 |
| Cost of goods sold (COGS, ~45%) | −495 |
| Courier cost (blended) + 1% COD fee | −100 |
| Delivery fee collected | +90 |
| Packaging (discreet poly + box) | −25 |
| Payment gateway (only on prepaid orders, ~25% of orders) | −7 |
| Marketing cost per order (CAC) | −180 |
| **Contribution per delivered order** | **≈ 383** |

Watch the **return/failed-delivery rate**. In Bangladesh, COD refusal rates of 10–25% are common. Every refused parcel costs both legs of courier fees. Cutting this rate is a core feature (see §6).

## 3. Target customers (Bangladesh)

| Segment | Profile | Needs | Channel |
|---|---|---|---|
| Urban young women (18–30) | Students and early-career, Dhaka/Chattogram | Trendy, affordable, push-up/seamless, privacy | Instagram, TikTok, Facebook |
| Married women (25–40) | Household buyers, nationwide | Comfort, nursing bras, nightwear, value sets | Facebook, WhatsApp |
| New mothers | Postpartum | Nursing bras, belly belts, shapewear | Facebook groups, blog/SEO |
| Teen (via parents) | First bra | Gentle sizing guidance, soft cotton | Blog content, mothers |
| Gift buyers | Partners (honeymoon, anniversaries) | Discreet gift sets, nighties | Facebook ads, COD |

Market drivers: buyers are embarrassed to shop for lingerie in physical stores, Facebook and mobile shopping are very common, and COD is the trusted default.

## 4. Product organization

Two levels: parent category → leaf category. Products may belong to several categories. Variants are size × color, each with its own SKU.

| Parent | Leaf categories |
|---|---|
| Bra | Padded, Strapless, Push-Up, Silicone/Adhesive, Minimizer, Sports, Nursing, Cotton, Teen/First Bra, Plus Size |
| Bra & Panty Sets | Everyday Sets, Lace Sets, Teen Sets |
| Panty | Briefs, Thongs, Boyshorts, Seamless, Shaping Panties |
| Tops | Camisoles, Crop Tops, Bralettes |
| Nightwear | Nighties, Babydolls, Robes & Sets, Long Gowns |
| Lingerie Sets | Bodysuits, Stocking Sets, Bridal/Honeymoon |
| Shapewear | Body Shapers, Belly Belts (postpartum), Posture Correctors |
| Swimwear | Bikini Sets |
| Accessories | Bra Pads, Nipple Covers, Boob Tape, Extenders, Laundry Bags |

**Size systems** (each category gets a size-chart template): Band size (30–46), Cup (A–E), Alpha (S–3XL), Free Size/One Size, and Hook count for extenders.

**Collections** (tags, used for merchandising): New Arrival, Top Selling, More to Love, Flash Deal, Eid Collection, Bridal, Under ৳500.

## 5. Sourcing, suppliers & inventory

**Sourcing mix (target):**
1. **Local wholesale** (Dhaka New Market, Gausia, Chawkbazar importers). Fast restock, low minimum order (MOQ). Start here.
2. **Direct import** (China: 1688/Alibaba suppliers, through an import agent or LC/TT). 30–45% cheaper, but needs 4–8 weeks lead time and a customs plan.
3. **Local manufacturers** (Gazipur/Narayanganj garment units) for the private label later on.

**Supplier management (built into the admin):**
- supplier profiles (contact, payment terms, lead time, rating)
- purchase orders → goods received note → stock in, with landed cost
- supplier performance: defect rate, on-time rate.

**Inventory rules:**
- Stock is tracked per **variant SKU**, starting with one warehouse (home office / small store room).
- Placing an order **reserves** stock. Shipping it deducts stock. Cancelling releases the reservation.
- Each SKU has a reorder point. The system raises low-stock alerts and builds a weekly reorder report.
- Every change is recorded as a stock movement (purchase, sale, return, damage, adjustment, transfer). Nothing is ever overwritten silently.
- Do a monthly cycle count. Record shrinkage as adjustments with a reason.
- **ABC analysis:** A-items (top 20% by revenue) never go out of stock.

## 6. Pricing, discounts & promotions

- **Price bands** seen on the reference: ৳150 (accessories) → ৳350–850 (core bras/panties) → ৳950–1,850 (sets/nightwear) → ৳2,550 (posture correctors). SheCozy should match the market with **charm prices** (৳349, ৳549, ৳849).
- **Pricing formula:** retail = landed cost × 2.0–2.4, then check against competitor prices.
- **Compare-at price** shows a crossed-out price with a "-20%" badge.
- **Promotion tools:**
  - Coupon codes: percent, fixed amount, or free shipping; with minimum order, maximum discount, usage limits, first-order only, or category-specific.
  - Flash deals: timed campaign prices with a countdown, like the reference's "12:00 AM" timer block.
  - Bundle pricing ("Any 3 panties ৳999").
  - Free delivery above a threshold (e.g. ৳1,500).
  - Seasonal campaigns: Eid-ul-Fitr, Eid-ul-Adha, Pohela Boishakh, 11.11, Valentine's, wedding season (Nov–Feb).
- **Guardrails:** discounts never go below cost + delivery. Campaign margins are reported by the system.

## 7. Order processing, payments, delivery & returns

**Payments:** COD (default, nationwide), bKash, Nagad, cards and other mobile wallets through SSLCommerz. Option: require a ৳100–150 advance by bKash for high-risk COD orders (outside Dhaka, first-time buyers, high value).

**Order handling (SLA):**
1. New orders are confirmed **by phone or WhatsApp within 2 working hours**. This confirmation call is the biggest lever against fake orders.
2. Pack the same day if confirmed by 5 PM.
3. Hand over to the courier (Steadfast / Pathao / RedX) through the API, which returns a tracking ID.
4. Delivery: inside Dhaka 1–2 days, outside Dhaka 2–4 days.

**Fake-order / refusal reduction:**
- phone OTP at checkout for COD (configurable)
- courier success-ratio check on the customer's phone number (courier APIs and third-party "fraud checker" services provide this)
- blocklist for repeat refusers
- order-velocity limits per phone and IP.

**Returns policy (business rules — rewrite in SheCozy's own words):**
- Panties and other bottoms cannot be returned (hygiene).
- Damaged, defective or wrong items: report within 72 hours with photo or video proof. SheCozy pays both shipping legs and replaces or refunds.
- Wrong size ordered by the customer (bras/nightwear only, unused, tags on): exchange subject to stock; customer pays shipping.
- Refund within 7 working days to bKash, Nagad or the original card.
- Offer "open-box check in front of the rider" only for defects. Normal policy is closed-box delivery.

## 8. Customer acquisition & retention

**Acquisition:**
- **Facebook & Instagram ads.** This is the main channel in Bangladesh. **Meta restricts sexualized lingerie images**, so use flat-lays, mannequins and modest model shots, and lead with comfort and fit messaging. Also run catalog ads synced from the product feed.
- **TikTok** short videos: fit tips, "how to measure your size", unboxing that shows the discreet packaging.
- **SEO and a Bangla blog**: size guides, care tips, first-bra guides for mothers (the reference ranks with Bangla content).
- **Influencers** through the affiliate program (tracked links and coupon codes).
- **WhatsApp and Messenger** as order channels, with admin "phone order" entry.

**Retention:**
- order-status SMS and push notifications (neutral wording)
- post-delivery review request → reward coupon
- "Back in stock" and "Price drop" alerts
- replenishment reminders (basics every 60–90 days)
- loyalty: points per ৳100 spent (Phase 4), plus a birthday coupon
- app-only offers to grow app installs.

**KPIs:** conversion rate, AOV, customer acquisition cost (CAC), return on ad spend (ROAS), delivery success rate, refusal rate, repeat-purchase rate (90-day), net margin per order, stock-out rate.

## 9. Privacy, discreet packaging & secure shopping

- **Packaging:** plain opaque mailer with no logo and no product hints. The courier label item description reads "Apparel" or "Garments". The sender name is configurable (e.g. "SC Store").
- **Communications:** SMS and push messages never name products ("Your SheCozy order #SC10234 has been shipped").
- **Data:**
  - collect only the minimum PII
  - HTTPS everywhere
  - Argon2 password hashing
  - phone numbers masked in admin lists for roles without permission
  - audit logs for staff access
  - customers can delete their account and data.
- **Payments:** card data never touches our servers; it stays on the gateway's hosted page.
- **Trust badges on site:** "100% Discreet Packaging", "COD All Over Bangladesh", "Size Help on WhatsApp", "Easy Exchange".

## 10. Legal & compliance checklist *(check with a local advisor)*

- trade license (city corporation) and e-TIN; BIN/VAT registration once you pass the threshold
- Digital Business Identity (DBID) registration with the Ministry of Commerce, per the Digital Commerce Operation Guidelines (2021): delivery timelines, refund timelines, and rules for advance payments
- merchant accounts: bKash Merchant/PGW, Nagad Merchant, SSLCommerz
- courier merchant accounts: Steadfast, Pathao, RedX
- Privacy policy, Terms, and Return policy written for SheCozy
- Import: IRC (Import Registration Certificate) if you import directly.

## 11. Launch budget (est.)

| Item | ৳ |
|---|---|
| Opening inventory (~400 SKUs × 8 units avg × ৳300 landed) | 9,60,000 |
| Product photography (studio days, editing) | 60,000 |
| Branding (logo, packaging design) | 30,000 |
| Packaging stock (3 months) | 25,000 |
| Licenses, registrations, merchant onboarding | 25,000 |
| Launch marketing (first 2 months) | 2,00,000 |
| Infrastructure (first year — see doc 13) | 1,20,000 |
| Working capital buffer | 2,00,000 |
| **Total** | **≈ ৳16,20,000** |

A leaner start is possible: about 150 SKUs and about ৳5–6 lakh total.

## 12. Growth & expansion

1. Private-label "SheCozy Basics" line, for higher margin and brand moat.
2. Maternity & postpartum vertical (nursing wear, belly belts, maternity nightwear).
3. Menswear basics under a separate sub-brand (keeps the brand focused).
4. Subscription boxes (monthly panty pack).
5. B2B wholesale portal for district boutiques.
6. Pickup points and a small experience studio for in-person fitting (Dhaka).
7. Marketplace presence (Daraz) as an extra channel, using the same inventory.
8. Cross-border: Bangladeshi diaspora gifting (Middle East, Malaysia), later on.
