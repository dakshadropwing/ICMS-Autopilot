# UNiEx Turborepo Monorepo Setup

**Date:** 2026-09-02  
**Stage:** Stage 2 (Turborepo + Monorepo Foundation)  
**Status:** ✅ Foundation established, non-breaking

---

## Directory Structure

```
uniex-platform/
├── apps/                      # Frontend applications
│   ├── unified-portal/        # Current monolith (all routes)
│   │   ├── src/
│   │   │   ├── app/          # Next.js app directory
│   │   │   │   ├── super-admin/    # /super-admin/* routes
│   │   │   │   ├── admin/          # /admin/* routes
│   │   │   │   ├── dashboard/      # /dashboard (customer)
│   │   │   │   ├── book/           # /book (customer)
│   │   │   │   ├── track/          # /track (public + auth)
│   │   │   │   ├── delivery/       # /delivery (delivery exec)
│   │   │   │   ├── login/          # /login (shared)
│   │   │   │   └── ...
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── next.config.js
│   │
│   ├── super-admin/          # (Placeholder) Extracted Super Admin App (Stage 4)
│   ├── admin/                # (Placeholder) Extracted Tenant Admin App (Stage 5)
│   └── customer-portal/      # (Placeholder) Extracted Customer Portal App (Stage 6)
│
├── packages/                  # Shared libraries
│   ├── tsconfig/             # Shared TypeScript config
│   │   ├── base.json         # Base config (strict, ES2020)
│   │   └── nextjs.json       # Next.js-specific config
│   │
│   ├── auth/                 # Authentication utilities
│   │   ├── src/
│   │   │   ├── types.ts      # User, AuthToken, AuthSession, UserRole
│   │   │   ├── jwt.ts        # JWT utilities (verify, decode, create)
│   │   │   ├── storage.ts    # Token storage (localStorage → httpOnly cookies)
│   │   │   └── permissions.ts # RBAC checking
│   │   └── package.json
│   │
│   ├── tenant-config/        # Tenant metadata & configuration
│   │   ├── src/
│   │   │   ├── types.ts      # TenantConfig, TenantBranding, TenantFeatureFlags
│   │   │   └── utils.ts      # getTenantConfig, resolveTenant, caching
│   │   └── package.json
│   │
│   ├── api-client/           # Generated API client
│   │   ├── src/index.ts      # (Placeholder) To be generated from OpenAPI
│   │   └── package.json
│   │
│   └── shared-ui/            # Reusable UI components
│       ├── src/
│       │   ├── components/   # (Future) Button, Input, Table, Modal, etc.
│       │   └── utils/
│       │       ├── cn.ts     # Class name merging
│       │       └── theme.ts  # Tenant branding application
│       └── package.json
│
├── backend/                   # FastAPI monolith (Python)
│   ├── app/
│   ├── alembic/
│   ├── tests/
│   └── requirements.txt
│
├── package.json              # Root workspace config
├── pnpm-workspace.yaml       # pnpm workspace definition
├── turbo.json               # Turbo build pipeline config
└── README.md                # Main project README

```

---

## Getting Started

### Prerequisites

- **pnpm 9.0.0+** (package manager for monorepo)
- **Node.js 18+** (for Next.js apps)
- **Python 3.11+** (for FastAPI backend)

### Installation

```bash
# Install workspace dependencies
pnpm install

# Build all apps and packages
pnpm build

# Start development servers (all apps in parallel)
pnpm dev
```

### Development Workflow

```bash
# Start dev server for all apps + packages
pnpm dev
# Opens:
# - http://localhost:3000 (unified-portal)

# Run tests
pnpm test

# Lint all code
pnpm lint

# Format code
pnpm format
```

---

## Build Pipeline (Turbo)

The monorepo uses **Turborepo** for smart incremental builds and caching.

### Build Order

```
packages/tsconfig        (no dependencies)
    ↓
packages/auth           (depends on tsconfig)
packages/tenant-config  (depends on tsconfig, auth)
packages/api-client     (depends on auth)
packages/shared-ui      (depends on tenant-config, shared-ui)
    ↓
apps/unified-portal     (depends on all packages)
```

### Turbo Commands

```bash
# Build only packages that changed
pnpm build

# Build with logging
pnpm build -- --verbose

# Build a specific app
pnpm build -- --filter=unified-portal

# View dependency graph
turbo build -- --dry=true

# Clean cache
pnpm clean
```

---

## Dependency Boundaries

### What Each App/Package Can Import

| App/Package | Can Import From | Purpose |
|-------------|-----------------|---------|
| unified-portal | auth, tenant-config, api-client, shared-ui | Current monolith |
| super-admin | auth, tenant-config, api-client, shared-ui | (Future) SaaS control plane |
| admin | auth, tenant-config, api-client, shared-ui | (Future) Logistics operating system |
| customer-portal | auth, tenant-config, api-client, shared-ui | (Future) White-label customer experience |
| auth | nothing (foundation) | Base authentication |
| tenant-config | nothing (foundation) | Base tenant metadata |
| api-client | auth | API client |
| shared-ui | tenant-config, auth | UI components |
| tsconfig | nothing (foundation) | TypeScript config |

### What Should NOT Happen

❌ Apps should NOT import from other apps  
❌ Packages should NOT import from apps  
❌ Circular imports (checked by Turbo)  
❌ Direct backend imports (use api-client instead)

---

## Environment Variables

### Root Level (.env)

```env
# API endpoint (used by all frontend apps)
NEXT_PUBLIC_API_URL=http://localhost:8000/api

# Auth configuration
AUTH_SECRET=your-secret-key-here

# Tenant resolution
NEXT_PUBLIC_TENANT_DOMAIN=localhost
```

### Per-App (.env.local or .env.development)

```env
# unified-portal/.env.local
NEXT_PUBLIC_APP_NAME=UNiEx ICMS
NEXT_PUBLIC_API_URL=http://localhost:8000/api
```

---

## Migration Plan: Future Stages

### Stage 3: Extract Shared Infrastructure
- Move common utilities into packages
- Verify all apps can import from packages
- Establish shared API client

### Stage 4: Extract Super Admin
- Extract `/super-admin/*` routes → `apps/super-admin/`
- Move super-admin logic (tenant mgmt, branding, features)
- Verify builds and tests pass

### Stage 5: Extract Tenant Admin
- Extract `/admin/*` routes → `apps/admin/`
- Move admin logic (shipments, users, operations, CRM)
- Verify isolation from customer portal

### Stage 6: Extract Customer Portal
- Extract customer routes → `apps/customer-portal/`
- Separate public and authenticated experiences
- Implement white-label branding per route

### Stage 7: Production Auth
- Migrate from localStorage → httpOnly cookies
- Implement refresh token rotation
- Set up cross-origin session management

---

## Debugging & Troubleshooting

### Clear Turbo Cache

```bash
turbo prune --scope=apps/unified-portal
rm -rf .turbo
pnpm build
```

### Check Dependency Tree

```bash
turbo build -- --dry=true --graph=graph.svg
open graph.svg
```

### Rebuild Specific App

```bash
pnpm build -- --filter=unified-portal --force
```

### View Package Links

```bash
pnpm list --depth=0
```

---

## Security & Compliance

### Cross-App Isolation

- Each app runs independently with its own origin (in future stages)
- Shared packages are read-only
- Backend remains the single source of truth

### Secrets Management

- API keys go in `.env.local` (not committed)
- Auth tokens use httpOnly cookies (Phase 7)
- Tenant data is fetched from backend, never hardcoded

### Multi-Tenancy

- All apps share the same tenant resolution logic
- Tenant branding is applied per-app
- No cross-tenant data visible in any app

---

## Monitoring & Observability

### Build Metrics

```bash
# Show build time
turbo build -- --verbose

# Profile a specific task
turbo build -- --filter=unified-portal --profile=profile.json
```

### Dependency Analysis

```bash
# List all packages and their dependencies
pnpm list

# Check for circular dependencies
turbo build -- --graph=graph.svg
```

---

## Next Steps (Stage 3: Extract Shared Infrastructure)

1. ✅ Monorepo foundation established
2. ⏳ Extract shared packages (auth, tenant-config, api-client)
3. ⏳ Extract super-admin app
4. ⏳ Extract admin app
5. ⏳ Extract customer-portal app
6. ⏳ Harden authentication (httpOnly cookies)
7. ⏳ Build mobile apps
8. ⏳ Integrate third-party services
9. ⏳ Enterprise features

---

## References

- **Turbo Docs:** https://turbo.build/
- **pnpm Workspaces:** https://pnpm.io/workspaces
- **Next.js:** https://nextjs.org/
- **FastAPI:** https://fastapi.tiangolo.com/

---

**Status:** ✅ Non-breaking. Everything still works. Ready for Stage 3.
