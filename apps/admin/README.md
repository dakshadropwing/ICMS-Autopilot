# Tenant Admin App

**Status:** Placeholder (Stage 5)  
**Current State:** Routes are in `/apps/unified-portal/src/app/admin/*`

## Purpose

The Tenant Admin app is the **logistics operating system** for a single tenant. It's where a logistics company (tenant) operates and manages their entire business.

### Responsibilities

- **Shipment Management** — Create, track, update shipment status, assign to carriers
- **Customer Management** — List customers, manage contact info, KYC status, compliance
- **Pickup Operations** — Assign pickup executives, schedule pickups, track execution
- **Delivery Operations** — Assign delivery personnel, track deliveries, capture proof of delivery
- **Carrier Management** — Manage integrations with DHL, FedEx, UPS, Aramex, etc.
- **Pricing & Rates** — Configure pricing tiers, lane rates, surcharges, discounts
- **Finance** — Invoice customers, track payments, COD settlement, wallet management
- **COD Management** — Reconciliation, remittance, settlement tracking
- **Wallet Management** — Customer wallet balances, top-ups, transactions
- **KYC** — Onboard customers, collect KYC documents, manage compliance
- **CRM** — Manage leads, quotations, follow-ups, customer relationships
- **Reports & Analytics** — Daily reports, revenue analytics, performance metrics
- **Support** — Manage customer support tickets, assign to agents, track resolution
- **CMS** — Manage tenant's website (homepage, pages, media library)
- **Integrations** — Configure and manage third-party integrations
- **Settings** — Manage users, roles, permissions, notifications, policies

## Architecture

```
apps/admin/
├── src/
│   ├── app/                    # Next.js app directory
│   │   ├── (auth)/            # Auth pages
│   │   ├── (layout)/          # Admin layout (sidebar, header, navbar)
│   │   ├── dashboard/         # Overview dashboard
│   │   ├── shipments/         # Shipment CRUD + tracking
│   │   ├── customers/         # Customer management
│   │   ├── pickup/            # Pickup operations console
│   │   ├── delivery/          # Delivery tracking
│   │   ├── carriers/          # Carrier integrations
│   │   ├── pricing/           # Pricing configuration
│   │   ├── finance/           # Invoicing, payments, COD
│   │   ├── wallet/            # Wallet management
│   │   ├── kyc/               # Customer KYC
│   │   ├── crm/               # CRM dashboard
│   │   ├── reports/           # Analytics & reports
│   │   ├── support/           # Support tickets
│   │   ├── cms/               # Content management
│   │   ├── integrations/      # Integration settings
│   │   ├── users/             # User & role management
│   │   └── settings/          # Admin settings
│   ├── components/             # Admin-specific components
│   ├── lib/                    # Utilities
│   └── hooks/                  # Custom hooks
├── package.json
├── tsconfig.json
└── next.config.js
```

## Technology Stack

- **Framework:** Next.js 16+
- **Language:** TypeScript
- **Styling:** Tailwind CSS
- **Shared Packages:**
  - `@uniex/auth` — authentication
  - `@uniex/tenant-config` — tenant data
  - `@uniex/api-client` — backend API
  - `@uniex/shared-ui` — common components

## Deployment

Runs on a separate origin (e.g., `admin.uniex.com` or `https://uniex.com/admin`) but receives tenant from context (Host header, subdomain, or path parameter).

## Key Features

- **Real-Time Dashboard** — Live shipment counts, revenue, active operations
- **Bulk Operations** — Export reports, mass assign shipments, bulk uploads
- **Workflows** — Automation rules, scheduled jobs, notifications
- **Mobile-Friendly** — Responsive design for field operations
- **Offline Mode** — (Future) Offline access for low-connectivity areas
- **Multi-Language** — (Future) Localization for international tenants

## Timeline

- **Stage 5** — Extract from unified-portal
- **Stage 7** — Integrate production auth (httpOnly cookies)
- **Stage 9** — Integrate live carrier APIs and payment providers
- **Stage 10** — Add enterprise features (advanced RBAC, workflows, automation)

---

**Next Steps:** See `MONOREPO_SETUP.md` for current status and timeline.
