# Session 8 — Framer Motion + Visual Enhancement Changelog
Date: 2026-08-25
Author: AI Assistant (Claude Sonnet 4.6)

---

## Overview

Session 8 added **Framer Motion animations** and **professional logistics imagery** to the frontend. Zero backend changes, zero API contract changes, zero broken functionality. The goal was: *polished, not over-animated*.

---

## Dependencies

### Installed
- **`framer-motion`** — via `npm install framer-motion --legacy-peer-deps`

### next.config.ts updated
- Added `remotePatterns` for `images.unsplash.com` and `images.pexels.com`
- Allows `next/image` to serve external courier/logistics photos

---

## New Shared Files

### `src/lib/motion.ts` _(new)_
Central animation variant library. Defines:

| Variant | Use case |
|---|---|
| `fadeUp` | Default section entrance (y:18 → 0, opacity 0 → 1, 0.48s) |
| `fadeIn` | Pure opacity fade, no Y movement |
| `slideLeft` | Panel slides in from left (x:-24 → 0) |
| `slideRight` | Panel slides in from right (x:24 → 0) |
| `scaleIn` | Image/visual scale (0.96 → 1) |
| `staggerContainer` | Parent wrapper that staggers 8 children |
| `fastStagger` | Tighter grid stagger (6ms per child) |
| `staggerItem` | Child item for stagger (y:14 → 0, 0.42s) |
| `VIEW_ONCE` | Shared `viewport` prop: `{once: true, margin: '-60px 0px'}` |

All durations are 0.4–0.55s, easing `[0.25, 0.1, 0.25, 1]` (standard cubic ease).

### `src/components/AnimatedSection.tsx` _(new)_
Drop-in `<AnimatedSection>` wrapper with `whileInView` for simple one-liner use.
- Props: `variant` (fadeUp/fadeIn/slideLeft/slideRight), `delay`, `className`

---

## Home Page (`/`) — Major Upgrade

### New hero layout
Split into **left text + right image** layout for desktop:
- Left: headline, subtext, two CTAs (Get Quote + Track Shipment)
- Right: Unsplash photo of a courier delivery professional
  - URL: `https://images.unsplash.com/photo-1566576912321-d58ddd7a6088`
  - Floating stat badge: "50,000+ Shipments delivered"
  - Floating country badge: "220+ Countries" (green pill)
- Mobile: text only (image hidden below `lg:`)

### New sections added
1. **"How It Works"** — 4-step process (Get Rates → Book → Pickup → Track)
   - Left: Unsplash warehouse/handling photo (`photo-1601581875039-e899893d520c`)
   - Right: numbered steps with description
   - Image badge: "3 min — Average booking time"

2. **"Logistics Flow"** — Animated flow diagram
   - 5 nodes: Pickup → Origin Hub → In Transit → Customs → Delivered
   - Dashed connector lines with ArrowRight between each node
   - Each node: icon in coloured square + label + sub-label

3. **"University Express"** — Feature section
   - Left: bullet point list of University Express benefits
   - Right: Unsplash image (`photo-1554224155-6726b3ff858f`)

### Features section expanded
- Increased from 4 features to 8:
  Added: Shipment Management, Dedicated Support, Bulk & B2B, Analytics

### Removed
- Old `🇮🇳` flag emoji — replaced with plain "IN" text

### Framer Motion on home page
| Element | Animation |
|---|---|
| Hero left copy | `staggerContainer` → children `staggerItem`, on mount |
| Hero right image | `slideRight`, on mount |
| Hero floating badges | `initial/animate` with delay 0.7s / 0.9s |
| Rate calculator | `fadeUp`, on mount |
| Trust stats row | `staggerContainer` → `staggerItem`, whileInView |
| Plan result cards | `fastStagger` → `staggerItem`, on mount; `whileHover: y:-4` |
| Features grid | `fastStagger` → `staggerItem`, whileInView; `whileHover: y:-4 + shadow` |
| How It Works left | `slideLeft`, whileInView |
| How It Works steps | `staggerContainer` → `staggerItem`, whileInView |
| Logistics flow | `staggerContainer` → `staggerItem`, whileInView |
| University section left | `staggerContainer` → `staggerItem`, whileInView |
| University section right | `slideRight`, whileInView |
| CTA banner | `fadeIn`, whileInView; headline+buttons staggered |
| Get Rates button | `whileHover: scale:1.02`, `whileTap: scale:0.97` |

---

## About Page (`/about`) — Upgrade

### New hero layout
Split into **left text + right image**:
- Left: badge, headline, body text (staggered in)
- Right: Unsplash logistics photo (`photo-1578575437130-527eed3abbec`)

### Framer Motion
- Hero: `staggerContainer` → `staggerItem` on mount
- Stats: `fastStagger` → `staggerItem` whileInView
- Values grid: `fastStagger` → `staggerItem` whileInView; `whileHover: y:-4 + shadow`
- Partners, Teams, Certifications: structural, no heavy animation (whileInView fadeUp on the section heading)

---

## Dashboard (`/dashboard`) — Upgrade

### Framer Motion
| Element | Animation |
|---|---|
| Stat cards | `fastStagger` → `staggerItem`, on mount; `whileHover: y:-3 + shadow` |
| Shipments table | `fadeUp`, on mount |
| Quick Actions | `fastStagger` → `staggerItem` whileInView; `whileHover: y:-3` |

---

## Track Page (`/track`) — Upgrade

### Framer Motion
- Tracking timeline events: `fastStagger` → `staggerItem` (each event fades up in sequence when results load)

---

## Services Page (`/services`) — Upgrade

### Framer Motion
- Each service block: `fadeUp` whileInView
- How It Works steps: `fastStagger` → `staggerItem` whileInView

---

## Contact Page (`/contact`) — Upgrade

### Framer Motion
- Contact info cards: `fastStagger` → `staggerItem` whileInView

---

## Professional Imagery

| Page | Image | URL |
|---|---|---|
| Home hero | Courier delivery professional | `unsplash/photo-1566576912321` |
| Home: How It Works | Warehouse package handling | `unsplash/photo-1601581875039` |
| Home: University Express | Student with documents | `unsplash/photo-1554224155-6726b3ff858f` |
| About hero | Logistics operations | `unsplash/photo-1578575437130` |

All images use:
- `next/image` with explicit `width`/`height`
- `loading="lazy"` (except hero images, which use `priority`)
- Optimal quality: `q=75–80`
- Mobile-friendly: `h-[360px] object-cover` in a rounded container
- No images on mobile hero (hidden below `lg:`)

---

## Animation Design Principles Applied

| Principle | Implementation |
|---|---|
| Fast | All durations ≤ 0.55s |
| Subtle | Y shift max 20px, scale max 0.96 |
| Purposeful | Only entrance + hover, no looping |
| Staggered | Children stagger 6–8ms apart |
| Once only | `viewport: { once: true }` everywhere |
| No horizontal scroll | All X shifts contained; images use `overflow-hidden` |
| Respects motion prefs | Framer Motion honours `prefers-reduced-motion` by default |

---

## Build Status

```
npm run build → ✓ Compiled successfully
TypeScript → ✓ No errors
Static pages → 20/20 generated
Routes → All 20 routes compiled cleanly
```
