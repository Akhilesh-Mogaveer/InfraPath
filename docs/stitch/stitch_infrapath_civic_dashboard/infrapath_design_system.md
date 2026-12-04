---
name: "InfraPath Civic System"
description: "Calm, minimal civic decision-support system for municipal infrastructure prioritisation in Mangaluru."
---

## Overview

InfraPath is a calm, high-trust civic decision-support tool designed for the Municipal Commissioner of Mangaluru, India. Inspired by the crisp functional clarity of Linear and Stripe Dashboard crossed with the editorial restraint of Financial Times data graphics, the interface eliminates visual noise so complex trade-offs between infrastructure risk, ward equity, and municipal budget remain immediately legible.

Every surface is quiet and deliberate: generous whitespace, one idea per area, tabular figures for every rupee and score, and strict progressive disclosure—list rows stay to a single scannable line, revealing engineering and budget details only when selected.

## Colors

The palette rests on a warm off-white paper ground (`#FAF8F4`) with near-black ink (`#1A1A17`) and muted stone secondary text (`#6B6860`). Structural separation relies on 1px hairline borders (`#E4E0D8`) rather than fills or shadows.

- **Primary (`#0F5E63`):** Deep civic teal, reserved exclusively for primary buttons, active controls, and text links.
- **Risk Spectrum:** Five semantic tiers used *only* to encode infrastructure risk—never decoratively: `risk-low` (`#EFE6D2`), `risk-moderate` (`#E8C77E`), `risk-elevated` (`#E09A4F`), `risk-high` (`#C9552E`), and `risk-severe` (`#8E1F1F`).

```yaml
colors:
  primary: "#0F5E63"
  on-primary: "#FFFFFF"
  primary-hover: "#004F54"
  surface: "#FAF8F4"
  surface-subtle: "#F2F0ED"
  surface-card: "#FEFCF8"
  on-surface: "#1A1A17"
  on-surface-muted: "#6B6860"
  outline: "#E4E0D8"
  outline-strong: "#C8C6C3"
  risk-low: "#EFE6D2"
  risk-moderate: "#E8C77E"
  risk-elevated: "#E09A4F"
  risk-high: "#C9552E"
  risk-severe: "#8E1F1F"
```

## Typography

**IBM Plex Sans** is used exclusively across the entire application for its authoritative, neutral geometry and crisp numeral legibility. All numeric values—rupee allocations, risk indices, ward counts, percentages, and dates—must use tabular figures (`tabular-nums`).

Icons are thin-line inline SVGs (`stroke-width: 1.5`), used rarely and only where they clarify an action or state. Do not load icon fonts, and never use emoji.

```yaml
typography:
  headline-lg:
    fontFamily: "IBM Plex Sans"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.3px
  headline-md:
    fontFamily: "IBM Plex Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "IBM Plex Sans"
    fontSize: 15px
    fontWeight: 500
    lineHeight: 22px
    letterSpacing: -0.1px
  body-md:
    fontFamily: "IBM Plex Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "IBM Plex Sans"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-md:
    fontFamily: "IBM Plex Sans"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  label-sm:
    fontFamily: "IBM Plex Sans"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.3px
```

## Layout & Spacing

Desktop-first fluid layout bounded to a comfortable editorial reading width (`max-w-7xl`, 1280px) with generous outer margins and a strict 4px/8px spacing rhythm. One idea per spatial area: summary metrics sit cleanly above the ranked work queue, and selecting any single-line job row opens a focused side inspection panel without crowding the list.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 48px
```

## Elevation & Depth

Zero shadows. No gradients, no glassmorphism, no backdrop blur. Depth and hierarchy are communicated purely through 1px hairline borders (`#E4E0D8`), generous negative space, and subtle tonal shifts between the `#FAF8F4` paper ground and `#FEFCF8` / `#F2F0ED` interactive states.

## Shapes

Restrained, uniform 6px corner radius (`rounded`) across buttons, segmented controls, cards, and inspection panels. Risk indicators use crisp 8px × 8px rounded-sm (`2px`) swatches or thin 3px vertical bars paired with clear text labels.

```yaml
rounded:
  sm: 2px
  DEFAULT: 6px
  full: 9999px
```

## Motion & Micro-interaction

Motion is near-instantaneous and strictly functional. Row hovers and tab switches respond in 100ms; the detail inspection panel enters cleanly in 180ms without bounce. Nothing loops or animates decoratively.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  panel-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone:** Matter-of-fact, concise, civic-editorial. No buzzwords, no "AI" badges, no conversational filler.
- **Capitalisation:** Sentence case for headings, tabs, buttons, and table headers (`Work package`, `Approve allocation`, `Ward 14 · Kadri`).
- **List Density:** Maximum 1 line of text per list row. Secondary context (engineer notes, ward population impact, contractor estimate, monsoon vulnerability) appears only on click.
- **Numbers & Currency:** Indian numbering system (`₹1.42 Cr`, `₹48.5 L`) in tabular figures. Dates in `DD MMM YYYY`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Drawer** → `@components/drawer.html` — `drawer-left`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
