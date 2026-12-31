---
name: "SheCozy Admin"
description: "Warm editorial commerce back-office system pairing deep plum navigation with crisp alabaster surfaces, rose-berry accents, and responsive operational density."
---

## Overview

SheCozy Admin is an operational commerce workspace built for store owners, merchandisers, and fulfillment staff managing daily orders, inventory, couriers, and customer care. The interface balances warm brand personality with high-clarity data scanning: a grounded deep-plum navigation rail frames a bright, warm-alabaster canvas where crisp white cards, tabular figures, and semantic status pills keep high-frequency workflows effortless across desktop and mobile viewports.

The design style is **Modern Editorial Operations**: structured grids, generous breathing room around key metrics, subtle hairline borders instead of heavy shadows, and progressive disclosure so busy operators can act on what matters without visual noise.

## Colors

The palette anchors on SheCozy's signature **Rose Berry** primary (`#7F1A39` / `#9E3350`) for primary calls to action and chart series, framed by a **Deep Plum** navigation rail (`#38212C`) and **Warm Alabaster** canvas (`#FDF9F6`) with pure white card surfaces (`#FFFFFF`).

- **Primary & Primary Container:** Drives primary CTAs (`+ New Order`, `Save`, `Record payment`), active filters, and revenue visualizations.
- **Sidebar Tokens:** Mode-agnostic deep plum rail (`sidebar`, `sidebar-active`, `on-sidebar`, `on-sidebar-muted`) that anchors navigation on desktop and slides out as a drawer on mobile.
- **Status Tokens:** Reserved strictly for order, payment, risk, and inventory states—never decorative.

```yaml
colors:
  sidebar: "#38212C"
  sidebar-active: "#4A303C"
  on-sidebar: "#F9F3F5"
  on-sidebar-muted: "#C4A8B4"
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#166534"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#92400E"
  info: "#1D4ED8"
  on-info: "#FFFFFF"
  info-container: "#DBEAFE"
  on-info-container: "#1E40AF"
  shipped: "#6D28D9"
  on-shipped: "#FFFFFF"
  shipped-container: "#EDE9FE"
  on-shipped-container: "#5B21B6"
  light:
    primary: "#7F1A39"
    on-primary: "#FFFFFF"
    primary-container: "#9E3350"
    on-primary-container: "#FFC2CC"
    secondary: "#735663"
    on-secondary: "#FFFFFF"
    secondary-container: "#FED8E7"
    on-secondary-container: "#795C69"
    tertiary: "#004E1F"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#00692C"
    on-tertiary-container: "#8DE69A"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FDF9F6"
    on-background: "#1C1B1A"
    surface: "#FDF9F6"
    surface-dim: "#DDD9D6"
    surface-bright: "#FDF9F6"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F7F3F0"
    surface-container: "#F1EDEA"
    surface-container-high: "#EBE7E5"
    surface-container-highest: "#E5E2DF"
    on-surface: "#1C1B1A"
    surface-variant: "#F9DBDF"
    on-surface-variant: "#564245"
    outline: "#897174"
    outline-variant: "#DCC0C3"
    inverse-surface: "#31302F"
    inverse-on-surface: "#F4F0ED"
    inverse-primary: "#FFB2BF"
    shadow: "#000000"
    scrim: "#000000"
  dark:
    primary: "#FFB2BF"
    on-primary: "#650228"
    primary-container: "#9E3350"
    on-primary-container: "#FFC2CC"
    secondary: "#E1BDCB"
    on-secondary: "#412935"
    secondary-container: "#5A3F4B"
    on-secondary-container: "#CFACBA"
    tertiary: "#81DA8F"
    on-tertiary: "#003915"
    tertiary-container: "#00692C"
    on-tertiary-container: "#8DE69A"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#141312"
    on-background: "#E5E2DF"
    surface: "#141312"
    surface-dim: "#141312"
    surface-bright: "#3A3937"
    surface-container-lowest: "#0E0E0D"
    surface-container-low: "#1C1B1A"
    surface-container: "#20201E"
    surface-container-high: "#2B2A28"
    surface-container-highest: "#353533"
    on-surface: "#E5E2DF"
    surface-variant: "#564245"
    on-surface-variant: "#DCC0C3"
    outline: "#A48A8E"
    outline-variant: "#564245"
    inverse-surface: "#E5E2DF"
    inverse-on-surface: "#31302F"
    inverse-primary: "#A43754"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

**Mulish** anchors headings and KPI figures with clean geometric clarity, paired with **Instrument Sans** for dense tables, forms, and navigation items, and **Source Code Pro** for order IDs, SKUs, phone numbers, and transaction codes. All currency, counts, percentages, and timestamps use `tabular-nums` so columns align vertically.

```yaml
typography:
  display-lg:
    fontFamily: "Mulish"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Mulish"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Mulish"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Mulish"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Mulish"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.5px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

The workspace uses a **Responsive App Shell**:
- **Desktop (`lg` / >= 1024px):** Fixed-width `248px` deep-plum left sidebar with collapsible/searchable navigation groups, paired with a fluid main column (`max-w-[1440px]`) and a sticky `64px` top bar for global jump-search and quick actions.
- **Tablet & Mobile (`< 1024px`):** The sidebar collapses behind a top-left menu button into a slide-over drawer with a backdrop scrim. Multi-column KPI strips (`6` / `4` / `3` cols) reflow cleanly to `2` columns on mobile and `3` columns on tablet; split detail/chart grids stack vertically; wide data tables adapt into clean horizontal-scroll containers or responsive card rows on small screens.

A strict `4px` / `8px` spacing scale governs all internal padding and grid gaps.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **tonal layering and hairline outlines** rather than heavy drop shadows. Cards sit on `surface-container-lowest` (`#FFFFFF`) over the warm `surface` (`#FDF9F6`) canvas, framed by subtle `1px` borders (`outline-variant`). Interactive cards and mobile drawers use a soft ambient shadow only when elevated above content.

## Shapes

Corners are approachable and crisp: `8px` (`DEFAULT`) for inputs, buttons, and sidebar items; `12px` (`md`) for metric and content cards; and `full` (`9999px`) for status pills and avatar badges.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and functional so rapid data entry and navigation never feel sluggish. Interactive hover/focus states land in `120ms`, while mobile navigation drawers and modals enter in `220ms` with a decelerating curve. Only `transform`, `opacity`, and colors animate.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, operational, and calm. No marketing fluff.
- **Capitalisation:** Sentence case for navigation items, headings, table headers (styled uppercase via CSS where appropriate), and button labels.
- **Button Labels:** Action-oriented verb phrases (`+ New Order (POS)`, `Save note`, `Record payment`, `Export CSV`).
- **Numbers & Currency:** Bangladeshi Taka formatted as `৳106,320` with `tabular-nums`. Dates formatted consistently as `31 Dec, 4:02 AM` or `2 Dec – 31 Dec`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
