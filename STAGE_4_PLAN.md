# Stage 4: Extract Super Admin App — EXECUTION PLAN

**Date Started:** 2026-09-02  
**Estimated Duration:** 2-3 weeks  
**Status:** IN PROGRESS

---

## Stage 4 Objective

Extract the Super Admin app from unified-portal into a standalone Next.js application (`apps/super-admin`) that runs on a separate origin and uses the shared packages (@uniex/api-client, @uniex/shared-ui, @uniex/auth) for all functionality.

**Success Criteria:**
- ✅ Super admin app builds independently
- ✅ All API calls use superadminApi from @uniex/api-client
- ✅ Auth uses @uniex/auth for RBAC (superadmin role check)
- ✅ No code duplication with unified-portal
- ✅ Deployable to separate origin (e.g., admin.uniex.com vs customer.uniex.com)
- ✅ Impersonation works (exchange codes to tenant context)
- ✅ All 8 super admin routes functional

---

## What Super Admin Does

| Route | Purpose | API Used | Scope |
|-------|---------|----------|-------|
| `/` | Platform dashboard | superadminApi.getDashboard() | Aggregated metrics across all tenants |
| `/tenants` | List/search tenants | superadminApi.listTenants() | Create, update, suspend tenants |
| `/tenants/[id]` | Tenant detail/edit | superadminApi.getTenant() | Branding, subscription, features |
| `/plans` | SaaS pricing plans | superadminApi.listPlans() | Create/update plans (tiers) |
| `/features` | Feature flag toggles | superadminApi.listFeatures() | Enable/disable features per tenant |
| `/integrations` | Global integrations | superadminApi.listIntegrations() | Payment, carrier, email/SMS credentials |
| `/master-data` | System master data | superadminApi.listMasterData() | Countries, states, service types |
| `/audit-logs` | Platform audit trail | superadminApi.listAuditLogs() | Who did what and when (with tenant filter) |
| `/system-health` | Infrastructure health | superadminApi.getSystemHealth() | DB, API, integrations, memory status |

---

## Implementation Phases

### Phase 1: Scaffold & Routing (This session)

**Created:**
- ✅ `apps/super-admin/package.json` — Dependencies pointing to workspace packages
- ✅ `apps/super-admin/tsconfig.json` — Extends @uniex/tsconfig/nextjs.json
- ✅ `apps/super-admin/next.config.ts` — Standalone output, unoptimized images
- ✅ `apps/super-admin/src/app/layout.tsx` — Root layout (no navbar, dark theme)
- ✅ `apps/super-admin/src/contexts/AuthContext.tsx` — Auth context using @uniex/api-client

**TODO (Phase 2-3):**
- [ ] Create `/` dashboard page (with superadminApi.getDashboard())
- [ ] Create `/login` page (with authApi.login())
- [ ] Create `/tenants` page (with superadminApi.listTenants())
- [ ] Create `/tenants/[id]` dynamic page
- [ ] Create `/plans` page
- [ ] Create `/features` page (per-tenant feature toggles)
- [ ] Create `/integrations` page
- [ ] Create `/master-data` page
- [ ] Create `/audit-logs` page
- [ ] Create `/system-health` page
- [ ] Copy CSS (globals.css) from unified-portal
- [ ] Test build: `pnpm build`
- [ ] Test dev: `pnpm dev`

---

## Directory Structure (Target)

```
apps/super-admin/
├── src/
│   ├── app/
│   │   ├── layout.tsx              ← Root layout (AuthProvider)
│   │   ├── globals.css             ← Tailwind styles
│   │   ├── page.tsx                ← Dashboard (/)
│   │   ├── login/
│   │   │   └── page.tsx            ← Auth page
│   │   ├── tenants/
│   │   │   ├── page.tsx            ← List tenants
│   │   │   └── [id]/
│   │   │       └── page.tsx        ← Tenant detail
│   │   ├── plans/
│   │   │   └── page.tsx
│   │   ├── features/
│   │   │   └── page.tsx
│   │   ├── integrations/
│   │   │   └── page.tsx
│   │   ├── master-data/
│   │   │   └── page.tsx
│   │   ├── audit-logs/
│   │   │   └── page.tsx
│   │   ├── system-health/
│   │   │   └── page.tsx
│   │   └── error.tsx               ← Error boundary
│   ├── contexts/
│   │   └── AuthContext.tsx         ← Auth provider (uses @uniex/api-client)
│   ├── components/
│   │   ├── SuperAdminLayout.tsx    ← Sidebar + nav layout
│   │   ├── StatCard.tsx            ← KPI card component
│   │   └── ...                     ← Page-specific components
│   └── lib/
│       └── (no lib/api.ts needed — import from @uniex/api-client directly)
├── package.json
├── tsconfig.json
├── next.config.ts
└── README.md
```

---

## Key Imports (Pattern)

**OLD (unified-portal):**
```typescript
import { superadminApi, TenantInfo } from '@/lib/api';
```

**NEW (super-admin app):**
```typescript
import { superadminApi, type TenantInfo } from '@uniex/api-client';
```

**For Auth:**
```typescript
import { authApi, type UserOut } from '@uniex/api-client';
```

**For UI Utilities:**
```typescript
import { cn, fadeUp, staggerContainer } from '@uniex/shared-ui';
```

---

## Critical Integration Points

### 1. Authentication

Super admin routes require `user.role === 'superadmin'`:
```typescript
useEffect(() => {
  if (!isLoggedIn) router.replace('/login');
  if (user?.role !== 'superadmin') router.replace('/');
}, [user, isLoggedIn, router]);
```

### 2. Tenant Impersonation

When super admin clicks "Impersonate Tenant":
1. Call `superadminApi.impersonateTenant(tenantId)` → get `exchange_code`
2. Redirect to tenant's customer portal with `?imp={code}`
3. Portal's admin layout redeems code: `authApi.redeem_impersonation(code)` → JWT
4. JWT includes `tenant_id` → all requests filtered to tenant

**Note:** Exchange codes are single-use, 5-minute TTL, secure handoff

### 3. Feature Flags

Per-tenant features controlled by super admin:
```typescript
// Fetch flags for a tenant
const flags = await superadminApi.listFeatures(tenantId);

// Enable a feature
await superadminApi.updateFeature(tenantId, {
  feature_key: 'ai_recommendations',
  is_enabled: true,
  config: JSON.stringify({ model: 'gpt-4' })
});
```

### 4. Master Data Management

System-wide master data (not tenant-specific):
```typescript
// List countries
const countries = await superadminApi.listMasterData('countries');

// Create new service type
await superadminApi.createMasterData({
  category: 'service_types',
  code: 'OVERNIGHT',
  name: 'Overnight Delivery'
});
```

---

## Testing Checklist (Phase 4)

### Build Tests
- [ ] `pnpm install` succeeds
- [ ] `pnpm build` completes without errors
- [ ] `pnpm dev` starts on http://localhost:3000

### Runtime Tests
- [ ] Login page loads
- [ ] Auth context hydrates from localStorage token
- [ ] Non-superadmin redirects to 403 page
- [ ] Dashboard loads and fetches superadminApi.getDashboard()
- [ ] KPI cards display correctly
- [ ] Tenants page lists all tenants
- [ ] Tenant detail page loads tenant info
- [ ] Feature toggle switch works
- [ ] Impersonation exchange code modal works

### Integration Tests
- [ ] All superadminApi methods callable
- [ ] Auth context login/logout works
- [ ] RBAC check prevents non-superadmin access
- [ ] Types are correct (TenantInfo, SuperAdminDashboardData, etc.)
- [ ] No console errors

---

## What Super Admin CAN Do

✅ Create new tenants (onboarding SaaS customers)  
✅ Update tenant branding (logos, colors, custom domain)  
✅ Manage subscription plans (pricing tiers)  
✅ Toggle features per tenant (A/B testing, phased rollout)  
✅ Configure global integrations (payment gateways, carrier APIs)  
✅ View platform-wide metrics (revenue, user growth, shipment volume)  
✅ Impersonate tenant as superadmin (debugging, support)  
✅ Audit all actions across platform (compliance, security)  
✅ Check system health (uptime, performance)  

---

## What Super Admin CANNOT Do

❌ Access tenant data (no shipment details, customer info, etc.)  
❌ Modify tenant data (tenant edits only via tenant admin)  
❌ Process payments (super admin != billing system)  
❌ Create carriers or integrations (use integrations page, not APIs directly)  
❌ View user passwords or auth tokens  

**Principle:** Super Admin is the *platform operator*, not a tenant. Strict read-only access to tenant details except for approved updates (status, features, plan).

---

## Deployment Strategy

### Development
```bash
pnpm dev
# http://localhost:3000 (super-admin app)
# http://localhost:3001 (admin app, when created)
# http://localhost:3002 (customer-portal, when created)
```

### Staging
```
super-admin.staging.uniex.com
admin.staging.uniex.com
customer.staging.uniex.com
```

### Production
```
admin.uniex.com                    ← Super admin console
tenant-name.uniex.com/admin        ← Tenant admin panel (subdomain routing)
customer.tenant-name.uniex.com     ← Customer portal (white-label domain)
```

---

## Known Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|-----------|
| Tenant impersonation session leaks | Low | High | Exchange codes are single-use, 5-min TTL, secure handoff |
| Super admin can see all master data | High | Low | Master data is public (countries, service types), not sensitive |
| Performance of /tenants page with 10k+ tenants | Medium | Medium | Implement pagination, search, filters. Phase 2 optimization. |
| CSS not loading (forgot globals.css) | Low | High | Copy globals.css from unified-portal. Add to Phase 1 TODO. |
| Types not exported from @uniex/api-client | Low | High | Already exported in Stage 3. Verify in build. |

---

## Success Metrics (End of Stage 4)

- [ ] `apps/super-admin` compiles with zero errors
- [ ] All 8 routes accessible (routing works)
- [ ] Dashboard page displays KPIs correctly
- [ ] Tenants page shows list with pagination
- [ ] Feature toggle page works end-to-end
- [ ] Impersonation flow works (exchange code → tenant context)
- [ ] Type safety: no `any` types in page components
- [ ] No console errors in browser
- [ ] Ready for Stage 5 (extract admin app)

---

## Next Steps (After Stage 4)

**Stage 5:** Extract Tenant Admin App (logistics operating system)
- Shipment management (create, track, update)
- Pickup operations
- Delivery tracking  
- Carrier management
- Pricing configuration  
- Finance & payments
- CRM

**Stage 6:** Extract Customer Portal (white-label customer experience)
- Public booking experience
- My shipments
- Tracking
- Wallet
- Support tickets

---

## Files Modified This Session

**Created:**
```
✅ apps/super-admin/package.json
✅ apps/super-admin/tsconfig.json
✅ apps/super-admin/next.config.ts
✅ apps/super-admin/src/app/layout.tsx
✅ apps/super-admin/src/contexts/AuthContext.tsx
```

**TODO (Phase 2-3):**
```
- [ ] Copy globals.css from unified-portal
- [ ] Create all page.tsx files
- [ ] Create SuperAdminLayout component
- [ ] Create page-specific components
- [ ] Test build and routing
```

---

## Implementation Notes

1. **No lib/api.ts** — Import directly from @uniex/api-client. The backward compatibility shim is only for unified-portal.

2. **AuthContext** — Already created with imports from @uniex/api-client. Just use it in layout.tsx.

3. **CSS** — Copy globals.css from unified-portal. Tailwind v4 is already in package.json.

4. **Components** — Create page-by-page. Each page needs a wrapper for the layout + auth check.

5. **Error Handling** — Use error.tsx for error boundary. Layout fallback for auth check.

6. **Impersonation** — Store in localStorage ('icms_impersonating_tenant'). Show amber banner. Exit clears token.

---

## Execution Roadmap

```
[DONE] Phase 1: Scaffold (package.json, tsconfig, layout, AuthContext)
  ↓
[TODO] Phase 2: Core Pages (login, dashboard, tenants, plans)
  ↓
[TODO] Phase 3: Feature Pages (features, integrations, master-data, audit-logs, system-health)
  ↓
[TODO] Phase 4: Testing & Polish (CSS, responsive, error handling, types)
  ↓
[READY] Stage 5: Extract Admin App
```

---

**Status: Phase 1 scaffold complete. Ready for Phase 2 implementation.**

