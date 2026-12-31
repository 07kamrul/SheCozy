---
name: "She Cozy — Intimate Apparel & Nightwear Design System"
description: "Warm, trustworthy, editorial light-mode design system for She Cozy, a women's lingerie, nightwear, and shapewear store in Bangladesh."
---

## Overview

She Cozy is designed to feel calm, respectful, and effortlessly trustworthy for women shopping for intimate apparel, nightwear, and shapewear in Bangladesh. The visual language pairs editorial warmth with clear, unhurried e-commerce usability: generous breathing room, soft blush section framing, deep plum authority, and crisp 3:4 product presentation without visual clutter or aggressive urgency tactics.

- **Brand Personality:** Warm, dignified, reassuring, and modern.
- **Design Style:** Soft Editorial Minimalism — light surfaces (`#FFFFFF`), blush section bands (`#FCEEF1`), deep plum typography (`#3F1D38`), and refined berry-rose actions (`#9D2F5C`).
- **Accessibility & Trust:** All text and interactive pairs meet WCAG AA contrast (4.5:1 body text, 3:1 large text and UI controls). Tap targets are at least 44px on mobile and desktop.

## Colors

The palette preserves She Cozy's core brand colors verbatim and pairs them with tonal companions for hover states, borders, and semantic feedback. Every `on-<role>` token is verified for WCAG AA contrast against its paired surface.

- **Primary (`#9D2F5C`):** Primary buttons, active links, and key conversion actions with crisp white (`#FFFFFF`) text.
- **Deep Plum (`#3F1D38`):** Editorial headings, footer background, and high-trust anchor elements.
- **Blush (`#FCEEF1`):** Soft section backgrounds, category highlights, and subtle promotional bands.
- **Surface (`#FFFFFF`) & Body (`#2B2028`) / Muted (`#6B5A65`):** Clean, legible product cards and long-form reading surfaces.

```yaml
colors:
  primary: "#9D2F5C"
  on-primary: "#FFFFFF"
  primary-hover: "#7E1F46"
  primary-soft: "#FFECF0"
  deep-plum: "#3F1D38"
  on-deep-plum: "#FFFFFF"
  blush: "#FCEEF1"
  on-blush: "#2B2028"
  surface: "#FFFFFF"
  on-surface: "#2B2028"
  surface-warm: "#FFF9FA"
  surface-container: "#F9E0E7"
  on-surface-muted: "#5C4B56"
  outline: "#887177"
  outline-variant: "#DBC0C6"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
  error-container: "#FFDAD6"
  on-error-container: "#410002"
  success: "#1B6B46"
  on-success: "#FFFFFF"
  success-container: "#E6F4EC"
  on-success-container: "#0F3D28"
  warning: "#8A5300"
  on-warning: "#FFFFFF"
  warning-container: "#FFF3DC"
  on-warning-container: "#4A2B00"
```

## Typography

She Cozy pairs **Playfair Display** (an editorial luxury serif) for display and section headings with **Plus Jakarta Sans** (a crisp, modern humanist sans-serif) for UI labels, navigation, pricing, and body copy. **Noto Sans Bengali** is included for native বাংলা (`lang="bn"`) copy and bilingual UI parity.

- **Headings:** Use `font-headline` (`Playfair Display`) with `text-balance` for multi-line titles.
- **Body & UI:** Use `font-body` (`Plus Jakarta Sans`) with `tabular-nums` on all prices (`৳`), discounts, and order figures.
- **Bangla (`বাংলা`):** Use `font-body-bn` (`Noto Sans Bengali`) whenever rendering Bengali script.
- **Mobile Counterparts:** Always use `-mobile` tokens on mobile viewports for display and headline levels above `32px`.

```yaml
typography:
  display-lg:
    fontFamily: "Playfair Display"
    fontSize: 44px
    fontWeight: 600
    lineHeight: 52px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Playfair Display"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Playfair Display"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 40px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Playfair Display"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: 0px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-bn:
    fontFamily: "Noto Sans Bengali"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 700
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 14px
    letterSpacing: 0.3px
```

## Layout & Spacing

She Cozy uses a **Mobile-First Fluid Grid** that scales cleanly from `360px` and `390px` phones through `768px` tablets to a `1280px`–`1440px` max-width desktop container (`1320px` max content width). All spacing follows an **8px base scale** (with `4px` half-step for tight icon/label gaps).

- **Product Grids:** 2 columns on mobile (`360px`–`390px`), 3 columns on tablet (`768px`), and 4–5 columns on desktop (`1024px`–`1440px`).
- **Tap Targets:** All interactive buttons, chips, wishlist toggles, and nav links maintain a minimum `44px × 44px` hit area.
- **No Horizontal Overflow:** Never allow horizontal page scroll at any breakpoint.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  section-lg: 64px
  page-margin: 16px
  page-margin-desktop: 32px
```

## Elevation & Depth

Hierarchy is established primarily through surface contrast (`surface` `#FFFFFF` vs. `blush` `#FCEEF1`) and subtle `outline-variant` (`#DBC0C6`) hairline borders, complemented by soft, low-opacity plum-tinted shadows on elevated cards, sticky headers, and drawers. Avoid heavy drop shadows or frosted-glass blurs.

## Shapes

Corners are softly rounded to feel approachable and refined. Product cards and content containers use `12px` (`md`) to `16px` (`lg`) radius, while pills, discount badges, and primary action chips use full rounding (`9999px`). Nested inner elements (such as 3:4 product images inside padded cards) step down one radius size.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are gentle, responsive, and understated (`150ms`–`250ms`), animating only `transform`, `opacity`, and color. Always wrap transitions to respect `prefers-reduced-motion: reduce`.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Warm, respectful, clear, and reassuring—never pushy, clinical, or sensationalized.
- **Capitalisation:** Sentence case for headings, buttons, and navigation labels (`Shop now`, `Add to bag`, `Track order`).
- **Terminology:** Use `bag` or `cart` consistently (prefer `Add to bag` on product actions), `wishlist` for saved items, and `৳` (Bangladeshi Taka) with `tabular-nums`.
- **Category Naming:** Always label the two distinct apparel categories explicitly as **Panty** and **Tops** (never "See More").
- **Trust & Honesty:** Never use fake reviews, artificial countdown timers, or fabricated stock scarcity. Highlight real store guarantees: discreet plain-box packaging, cash on delivery, bKash support, and 3-day exchange.
- **State Copy:** Empty states offer a clear next step (`Explore categories`); error states explain what happened and how to fix it inline (`Enter a valid 11-digit Bangladesh mobile number, e.g. 017XXXXXXXX`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
