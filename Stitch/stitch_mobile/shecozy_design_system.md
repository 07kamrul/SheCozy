---
name: "SheCozy Editorial Commerce"
description: "Warm, editorial, and discreet mobile commerce design system for SheCozy intimate apparel, nightwear, and everyday comfort essentials."
---

## Overview

SheCozy is a modern intimate apparel, loungewear, and comfort essentials storefront designed for women in Bangladesh. The interface balances editorial warmth with effortless, discreet shopping: soft rose-tinted cream surfaces, deep berry-burgundy calls to action, generous whitespace, and clear product hierarchy.

The design style blends **Minimalism** and **Corporate / Modern** mobile ergonomics—removing visual clutter, replacing flat vector-like chrome with tactile tonal layering, and making size, fabric, fit, and Cash-on-Delivery (COD) trust signals effortless to scan.

## Colors

The palette pairs a refined deep berry-burgundy primary (`#6F2437`) and rich rosewood container (`#8C3B4E`) with warm, skin-flattering cream and blush surfaces (`#FFF8F7`, `#FFF0F1`, `#FAEAEB`). A deep botanical green (`#18632F`) is reserved strictly for verified reviews, in-stock indicators, and delivery confirmation states.

- **Primary & Primary Container:** Drives main calls to action (`Add to cart`, `Buy now`, `Checkout`), active navigation pills, and discount badges.
- **Surface Hierarchy:** Steps gently from `surface` (`#FFF8F7`) to `surface-container-lowest` (`#FFFFFF`) for product cards and `surface-container-low` (`#FFF0F1`) for subtle grouped panels and bottom navigation.
- **Semantic Status:** `tertiary` (`#004A1D`) / `success` (`#18632F`) signals in-stock availability and verified buyers; `error` (`#BA1A1A`) is reserved for form errors and cart/alert count badges; `amber` (`#B45309`) is reserved for star ratings.

```yaml
colors:
  success: "#18632F"
  on-success: "#FFFFFF"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  light:
    primary: "#6F2437"
    on-primary: "#FFFFFF"
    primary-container: "#8C3B4E"
    on-primary-container: "#FFD9DE"
    secondary: "#7D535A"
    on-secondary: "#FFFFFF"
    secondary-container: "#FEC6CF"
    on-secondary-container: "#49262D"
    tertiary: "#004A1D"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#18632F"
    on-tertiary-container: "#C5FFC9"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FFF8F7"
    on-background: "#221A1B"
    surface: "#FFF8F7"
    surface-dim: "#E6D6D8"
    surface-bright: "#FFF8F7"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#FFF0F1"
    surface-container: "#FAEAEB"
    surface-container-high: "#F4E4E6"
    surface-container-highest: "#EFDFE0"
    on-surface: "#221A1B"
    surface-variant: "#F6DCDF"
    on-surface-variant: "#544245"
    outline: "#867275"
    outline-variant: "#D9C1C3"
    inverse-surface: "#372E2F"
    inverse-on-surface: "#FDEDEE"
    inverse-primary: "#FFB2BF"
    shadow: "#000000"
    scrim: "#000000"
  dark:
    primary: "#FFB2BF"
    on-primary: "#5C152A"
    primary-container: "#8C3B4E"
    on-primary-container: "#FFD9DE"
    secondary: "#EFB9C1"
    on-secondary: "#49262D"
    secondary-container: "#653E45"
    on-secondary-container: "#FFD9DE"
    tertiary: "#8DD797"
    on-tertiary: "#003915"
    tertiary-container: "#18632F"
    on-tertiary-container: "#C5FFC9"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#191113"
    on-background: "#EFDFE0"
    surface: "#191113"
    surface-dim: "#191113"
    surface-bright: "#403738"
    surface-container-lowest: "#130C0D"
    surface-container-low: "#221A1B"
    surface-container: "#261D1F"
    surface-container-high: "#312829"
    surface-container-highest: "#3C3234"
    on-surface: "#EFDFE0"
    surface-variant: "#544245"
    on-surface-variant: "#D9C1C3"
    outline: "#A18B8E"
    outline-variant: "#544245"
    inverse-surface: "#EFDFE0"
    inverse-on-surface: "#372E2F"
    inverse-primary: "#974356"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

SheCozy uses **Playfair** for editorial hero headlines and brand moments, paired with **Poppins** for clean, high-legibility product names, prices, navigation, and body copy. **Red Hat Mono** is used for order numbers, tracking IDs, and tabular SKU codes.

- **Numbers:** All currency values (`৳650`), discount percentages (`-20%`), ratings (`4.5`), and item counts use `tabular-nums` so prices and totals align cleanly.
- **Line Height & Rhythm:** Editorial headlines use tight `1.15`–`1.2` leading; body text uses `1.5` leading for comfortable mobile reading.

```yaml
typography:
  display-lg:
    fontFamily: "Playfair"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 42px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Playfair"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Playfair"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Poppins"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.1px
  title-lg:
    fontFamily: "Poppins"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Poppins"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Poppins"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 23px
    letterSpacing: 0px
  body-md:
    fontFamily: "Poppins"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Poppins"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 17px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Poppins"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Poppins"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Poppins"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Red Hat Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

Mobile screens use a **Fluid Grid** (`390px` base viewport) with `16px` horizontal page margins and `12px`–`16px` grid gutters. A strict `8px` spacing scale (with `4px` micro-step) keeps product grids, category strips, and checkout forms aligned.

- **Bottom Navigation Shell:** Top-level destinations (`Home`, `Categories`, `Cart`, `Alerts`, `Account`) share a fixed bottom navigation bar (`68px` height + safe area) and `pb-24` main scroll clearance.
- **Task Flows & Detail Screens:** `Product Detail` and `Checkout` use a clean top bar with a back button and replace the bottom tab bar with a single sticky action dock (`Add to cart` / `Buy now`, or `Place COD order`).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 28px
  page-margin: 16px
```

## Elevation & Depth

Hierarchy relies on **tonal surface stepping** and **low-contrast outlines** (`outline-variant` at subtle opacity) rather than heavy drop shadows. Product cards sit on `surface-container-lowest` (`#FFFFFF`) against the warm `surface` (`#FFF8F7`) canvas with a whisper-soft `1px` border and minimal ambient shadow (`0 2px 10px rgba(34, 26, 27, 0.04)`). Sticky headers and bottom action docks use clean solid or lightly tinted surfaces (`surface-container-low`) with a crisp top/bottom hairline divider—never heavy glassmorphism blurs.

## Shapes

Corners are soft, approachable, and organic—matching the comfort-first apparel domain. Interactive pills (buttons, search bar, size/color chips, active bottom-nav indicator) use `full` (`9999px`) or `md` (`12px`), while product cards and editorial banners use `lg` (`16px`) and `xl` (`20px`). Nested elements step their radius down (e.g., an `8px` discount badge inside a `16px` product card).

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Motion is gentle, tactile, and understated. Tap feedback on buttons, wishlist hearts, and size chips lands within `120ms`, while drawers and sheets enter smoothly over `240ms` with an ease-out deceleration curve. Only `transform`, `opacity`, and `color` animate.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Warm, reassuring, and discreet—never overly clinical or loud. Emphasize comfort, breathability, plain-box discreet delivery, and hassle-free Cash on Delivery (COD).
- **Capitalisation:** Sentence case for headings, navigation labels, and button copy (`Shop nightwear`, `Add to cart`, `Place COD order`).
- **Currency & Numbers:** Always format prices in Bangladeshi Taka with the symbol prefixed and no unnecessary decimals (`৳650`, `৳1,850`).
- **Action Labels:** Use clear, outcome-focused verb phrases (`Add to cart`, `Place COD order`, `Browse categories`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
