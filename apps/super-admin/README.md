# Super Admin App

**Status:** Placeholder (Stage 4)  
**Current State:** Routes are in `/apps/unified-portal/src/app/super-admin/*`

## Purpose

The Super Admin app is the **SaaS control plane** for UNiEx. Unlike the Tenant Admin (which operates within a tenant), the Super Admin operates across all tenants.

### Responsibilities

- **Tenant Management** — Create, list, update, pause, suspend tenants
- **Onboarding** — Guide new tenants through setup (domain, branding, users)
- **Branding & Customization** — Configure logos, colors, contact info per tenant
- **Features & Licensing** — Enable/disable capabilities, manage subscription tiers
- **Tenant Configuration** — Manage integrations, pricing, policies per tenant
- **Tenant Health** — Monitor usage, storage, active users, API quotas
- **Platform Analytics** — Aggregate data across tenants (revenue, active tenants, growth)
- **Audit & Security** — View audit logs, login history, security events
- **Impersonation** — Securely log in as a tenant user for debugging/support
- **Platform Settings** — Global configurations (default pricing, carrier settings, system health)

## Architecture

```
apps/super-admin/
├── src/
│   ├── app/                    # Next.js app directory
│   │   ├── (auth)/            # Auth pages (login, forgot password)
│   │   ├── (layout)/          # Super Admin layout (sidebar, header)
│   │   ├── tenants/           # Tenant management pages
│   │   │   ├── page.tsx       # Tenant list
│   │   │   ├── [id]/          # Tenant detail
│   │   │   └── new/           # Create tenant
│   │   ├── onboarding/        # Onboarding wizard
│   │   ├── branding/          # Branding configuration
│   │   ├── features/          # Feature flags per tenant
│   │   ├── analytics/         # Platform analytics
│   │   ├── audit-logs/        # Audit trail
│   │   ├── impersonation/     # Session impersonation
│   │   └── settings/          # Platform settings
│   ├── components/             # Super Admin-specific components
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

Will run on a separate origin (e.g., `admin.uniex.com` or `https://uniex.com/super-admin`).

## Timeline

- **Stage 4** — Extract from unified-portal
- **Stage 7** — Integrate production auth (httpOnly cookies, MFA)
- **Stage 9** — Integrate backend APIs and integrations
- **Stage 10** — Add enterprise features (webhooks, API keys, advanced RBAC)

---

**Next Steps:** See `MONOREPO_SETUP.md` for current status and timeline.
