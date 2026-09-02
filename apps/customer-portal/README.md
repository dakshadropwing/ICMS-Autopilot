# Customer Portal App

**Status:** Placeholder (Stage 6)  
**Current State:** Routes are in `/apps/unified-portal/src/app/dashboard/*`, `/app/book/*`, `/app/track/*`, `/app/pay/*`, `/app/profile/*`, `/app/login/*`

## Purpose

The Customer Portal is the **white-label customer experience**. Every tenant gets a branded version of this portal running on their custom domain.

### Responsibilities (Public)

- **Homepage** — Company info, value proposition, call-to-action
- **Pricing Page** — Display available services and rates
- **Public Tracking** — Track shipments without logging in (no auth needed)
- **Rate Calculator** — Calculate shipping rates before booking
- **FAQ & Support** — Knowledge base, common questions
- **About & Contact** — Tenant company information

### Responsibilities (Authenticated Customer)

- **Dashboard** — Overview of recent shipments, pending actions
- **Book Shipment** — Multi-step booking flow with address validation, weight verification, rate selection
- **My Shipments** — List, search, filter, and track personal shipments
- **Shipment Detail** — Full tracking, proof of delivery, invoice, receipt
- **Support** — Create and manage support tickets, chat with support team
- **Wallet** — View balance, transaction history, top-up wallet via payment gateway
- **Profile** — Account settings, KYC status, contact info, payment methods
- **Invoices** — Download invoices, view billing history

## Architecture

```
apps/customer-portal/
├── src/
│   ├── app/
│   │   ├── (public)/          # Public routes (no auth required)
│   │   │   ├── page.tsx       # Homepage
│   │   │   ├── pricing/
│   │   │   ├── about/
│   │   │   ├── contact/
│   │   │   ├── faq/
│   │   │   ├── track/         # Public tracking
│   │   │   └── calculator/
│   │   │
│   │   ├── (auth)/            # Auth pages
│   │   │   ├── login/
│   │   │   ├── register/
│   │   │   └── forgot-password/
│   │   │
│   │   ├── (protected)/       # Protected routes (auth required)
│   │   │   ├── dashboard/
│   │   │   ├── book/
│   │   │   ├── shipments/     # My shipments
│   │   │   ├── track/         # Private tracking (auth)
│   │   │   ├── support/
│   │   │   ├── wallet/
│   │   │   ├── profile/
│   │   │   └── invoices/
│   │   │
│   │   ├── (layout)/          # Shared layout (header, footer)
│   │   └── error.tsx
│   │
│   ├── components/             # Customer portal components
│   ├── lib/                    # Utilities
│   └── hooks/                  # Custom hooks
│
├── package.json
├── tsconfig.json
└── next.config.js
```

## White-Label Features

Every tenant's customer portal is **completely branded with their identity**:

```
Tenant A (FastTrack Express):
- Logo: fasttrack_logo.png
- Colors: #FF6B6B (primary), #4ECDC4 (secondary)
- Domain: app.fasttrakexpress.com
- Company Name: FastTrack Express
- Contact Email: support@fasttrakexpress.com

Tenant B (Global Logistics):
- Logo: global_logo.svg
- Colors: #1E90FF (primary), #32CD32 (secondary)
- Domain: customer.globallogistics.io
- Company Name: Global Logistics Inc.
- Contact Email: help@globallogistics.io

Tenant C (Regional Courier):
- Logo: regional_logo.png
- Colors: #FFD700 (primary), #000000 (secondary)
- Domain: track.regionalcourier.in
- Company Name: Regional Courier Service
- Contact Email: service@regionalcourier.in
```

All three run the **same code** deployed once, but each appears completely different.

## Technology Stack

- **Framework:** Next.js 16+
- **Language:** TypeScript
- **Styling:** Tailwind CSS
- **Shared Packages:**
  - `@uniex/auth` — authentication
  - `@uniex/tenant-config` — tenant branding, features
  - `@uniex/api-client` — backend API
  - `@uniex/shared-ui` — common components (themed per tenant)

## Key Features

- **Responsive Design** — Works on desktop, tablet, mobile
- **Real-Time Tracking** — Live shipment status updates
- **Multi-Step Booking** — Intuitive shipment creation flow
- **Payment Integration** — Razorpay, Stripe, UPI
- **Wallet System** — Prepaid balance, top-up, spend
- **Support Chat** — Integrated ticket system
- **Proof of Delivery** — Download signed POD, photos, documents
- **Invoicing** — Generate and download invoices
- **Dark Mode** — (Future) User preference
- **Internationalization** — (Future) Multi-language, multi-currency

## Deployment

Each tenant's customer portal runs on their custom domain:
- `https://app.tenant-name.com`
- `https://customer.tenant-name.io`
- `https://track.tenant-name.in`

Single deployment, multiple origins, different branding per origin.

## Timeline

- **Stage 6** — Extract from unified-portal, implement white-label
- **Stage 7** — Integrate production auth
- **Stage 9** — Integrate live payment gateways
- **Stage 10** — Add analytics, customer support features

---

**Next Steps:** See `MONOREPO_SETUP.md` for current status and timeline.
