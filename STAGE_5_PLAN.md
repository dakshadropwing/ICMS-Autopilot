# Stage 5: Extract Tenant Admin App — COMPREHENSIVE PLAN

**Date Initiated:** 2026-09-02  
**Estimated Duration:** 3-4 weeks  
**Status:** ⏳ READY TO START

---

## Stage 5 Objective

Extract the **Tenant Admin App** (logistics operating system) from `unified-portal/src/app/admin` into a standalone Next.js application at `apps/admin`. This app is where logistics company admins operate their entire business.

**Success Criteria:**
- ✅ Admin app builds independently
- ✅ All API calls use shared packages (@uniex/api-client, @uniex/auth, @uniex/shared-ui)
- ✅ Tenant context properly injected (subdomain → tenant_id)
- ✅ No code duplication with unified-portal or super-admin
- ✅ Deployable to separate origin (e.g., admin.uniex.com or customer.uniex.com/admin)
- ✅ All 15+ admin routes functional

---

## What Tenant Admin Does

| Route | Purpose | API Used | Scope |
|-------|---------|----------|-------|
| `/` | Operations dashboard | adminApi.getStats() | Shipments, revenue, KPIs |
| `/shipments` | List/create shipments | shipmentsApi | CRUD, track, status updates |
| `/customers` | Customer management | adminApi.getUsers() | KYC, contact, profile |
| `/pickup` | Pickup operations | fieldApi | Assign pickups, track status |
| `/delivery` | Delivery tracking | fieldApi | Assign deliveries, capture POD |
| `/carriers` | Carrier integrations | carrierApi | Allocate, manage integrations |
| `/pricing` | Rate configuration | pricingAdminApi | Set rates, overrides, GST |
| `/finance` | Invoicing & payments | paymentsApi | Invoice, collect payment |
| `/cod` | Cash-on-delivery | shipmentsApi | COD reconciliation |
| `/wallet` | Customer wallet | walletApi | Balance, topup, transactions |
| `/kyc` | Customer KYC | kycApi | Collect docs, review, approve |
| `/crm` | Lead management | crmApi | Leads, quotes, follow-ups |
| `/reports` | Analytics | adminApi | Day-end, revenue, trends |
| `/support` | Support tickets | supportApi | Tickets, replies, assignment |
| `/cms` | Content management | (custom) | Website pages, media |
| `/settings` | Admin settings | (custom) | Users, roles, notifications |

---

## Implementation Phases

### Phase 1: Scaffold (Week 1)
**Goal:** Set up app structure with auth, tenant context, and layout

**Tasks:**
- [ ] Create `apps/admin/package.json` (same dependencies as super-admin)
- [ ] Create `apps/admin/tsconfig.json`
- [ ] Create `apps/admin/next.config.ts`
- [ ] Create `apps/admin/src/app/layout.tsx` (with AuthProvider + TenantProvider)
- [ ] Create `apps/admin/src/app/globals.css` (light theme for operations)
- [ ] Create `apps/admin/src/contexts/AuthContext.tsx` (uses @uniex/api-client)
- [ ] Create `apps/admin/src/contexts/TenantContext.tsx` (tenant from Host header)
- [ ] Create `apps/admin/src/app/login/page.tsx` (admin login)
- [ ] Create `apps/admin/src/app/page.tsx` (dashboard with KPIs)

**Output:** Scaffolded app with auth guard and tenant resolution

---

### Phase 2: Core Operations (Week 2-2.5)
**Goal:** Implement core shipment management features

**Pages to Create:**
- `/shipments` — List, search, filter shipments
- `/shipments/create` — Multi-step booking form
- `/shipments/[id]` — Shipment detail, track, update status
- `/customers` — Customer list, KYC status, contact management
- `/carriers` — Carrier registry, allocate shipments, test connections

**API Integration:**
```typescript
shipmentsApi.list()
shipmentsApi.create(data)
shipmentsApi.get(id)
shipmentsApi.updateStatus(id, data)
carrierApi.getRegistry()
carrierApi.allocate(shipmentId, data)
carrierApi.getLabel(shipmentId)
```

---

### Phase 3: Operations & Finance (Week 2.5-3)
**Goal:** Implement pickup, delivery, and payment operations

**Pages to Create:**
- `/pickup` — Assign pickups, view run sheet
- `/delivery` — Delivery tracking, POD capture
- `/pricing` — Rate config, lane rates, surcharges
- `/finance` — Invoicing, payment tracking
- `/cod` — COD reconciliation and settlement

**API Integration:**
```typescript
fieldApi.runSheet()
fieldApi.setStatus(id, data)
fieldApi.recordPod(id, data)
pricingAdminApi.getConfig()
pricingAdminApi.updateConfig(data)
paymentsApi.verify()
```

---

### Phase 4: Customer Services (Week 3-3.5)
**Goal:** Implement wallet, KYC, CRM, and support

**Pages to Create:**
- `/wallet` — Customer wallet management
- `/kyc` — KYC document collection and approval
- `/crm` — Lead management, quotations, activities
- `/support` — Support ticket management and replies
- `/reports` — Analytics and day-end reports

**API Integration:**
```typescript
walletApi.getBalance()
walletApi.getTransactions()
kycApi.adminAll()
kycApi.adminReview(id, data)
crmApi.listLeads()
crmApi.convertLead(id, data)
supportApi.adminAll()
adminApi.getReportsOverview()
adminApi.getDayEndReport(date)
```

---

### Phase 5: Admin Settings (Week 3.5-4)
**Goal:** Complete with settings and CMS

**Pages to Create:**
- `/settings` — User management, roles, permissions
- `/cms` — Website pages, media library
- `/integrations` — Tenant-specific integration config

**Testing & Polish:**
- Responsive design on all pages
- Error handling across all operations
- Loading states and skeletons
- Type safety verification
- Build and deployment testing

---

## Directory Structure (Target)

```
apps/admin/
├── src/
│   ├── app/
│   │   ├── layout.tsx              ← Root layout (Auth + Tenant)
│   │   ├── globals.css             ← Light theme
│   │   ├── page.tsx                ← Dashboard
│   │   ├── login/page.tsx          ← Auth
│   │   ├── shipments/
│   │   │   ├── page.tsx            ← List
│   │   │   ├── create/page.tsx     ← Create form
│   │   │   └── [id]/page.tsx       ← Detail
│   │   ├── customers/page.tsx      ← Management
│   │   ├── pickup/page.tsx         ← Operations
│   │   ├── delivery/page.tsx       ← Tracking
│   │   ├── carriers/page.tsx       ← Integration
│   │   ├── pricing/page.tsx        ← Rate config
│   │   ├── finance/page.tsx        ← Invoicing
│   │   ├── cod/page.tsx            ← COD mgmt
│   │   ├── wallet/page.tsx         ← Wallet
│   │   ├── kyc/page.tsx            ← KYC
│   │   ├── crm/page.tsx            ← Lead mgmt
│   │   ├── support/page.tsx        ← Support
│   │   ├── reports/page.tsx        ← Analytics
│   │   ├── cms/page.tsx            ← Content
│   │   ├── settings/page.tsx       ← Admin
│   │   └── error.tsx
│   ├── contexts/
│   │   ├── AuthContext.tsx
│   │   └── TenantContext.tsx       ← NEW: Tenant resolution
│   ├── components/
│   │   ├── AdminLayout.tsx         ← Sidebar + nav
│   │   └── ...
│   └── lib/
│       └── (import from @uniex/api-client directly)
├── package.json
├── tsconfig.json
├── next.config.ts
└── README.md
```

---

## Key Implementation Patterns

### 1. Tenant Context
```typescript
// apps/admin/src/contexts/TenantContext.tsx
const TenantContext = createContext<TenantContextValue | null>(null);

export function TenantProvider({ children }) {
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  
  useEffect(() => {
    // Resolve from Host header (handled by backend)
    // Extract from user.tenant_id via auth context
    const auth = useAuth();
    if (auth.user) {
      setTenant({ id: auth.user.tenant_id });
    }
  }, []);
  
  return (
    <TenantContext.Provider value={{ tenant }}>
      {children}
    </TenantContext.Provider>
  );
}
```

### 2. API Calls with Tenant Filter
```typescript
// All queries automatically filtered by tenant_id (set by backend)
// Frontend just calls the API; backend enforces tenant isolation
const shipments = await shipmentsApi.list();
// Backend: SELECT * FROM shipments WHERE tenant_id = :current_user_tenant_id
```

### 3. Auth Guard + Tenant Check
```typescript
useEffect(() => {
  if (!isLoggedIn) router.replace('/login');
  if (user?.role !== 'admin' && user?.role !== 'finance' && ...) {
    router.replace('/'); // Wrong role
  }
  if (!tenant) return; // Tenant not loaded yet
}, [isLoggedIn, user, tenant, router]);
```

---

## API Method Coverage

**Phase 2 (Shipments & Carriers):**
- shipmentsApi: create, list, get, updateStatus, addTracking, setAWB
- carrierApi: getRegistry, getEligibleOptions, allocate, createShipment, getLabel
- adminApi: getStats, getShipments, getUsers

**Phase 3 (Operations & Finance):**
- fieldApi: runSheet, summary, setStatus, recordPod, logNdr
- pricingAdminApi: getConfig, updateConfig, createOverride
- paymentsApi: createOrder, verify

**Phase 4 (Customer Services):**
- walletApi: getBalance, getTransactions, topup, payWithWallet
- kycApi: list, adminAll, adminReview
- crmApi: listLeads, convertLead, listFollowups, createFollowup
- supportApi: listTickets, adminAll, adminUpdateStatus

---

## Tenant Isolation Strategy

**All queries filtered by tenant_id at the backend:**
- Frontend calls: `await shipmentsApi.list()`
- Backend enforces: `WHERE tenant_id = current_user_tenant_id`
- Result: Data is naturally scoped to the logged-in tenant

**No tenant_id parameter needed in frontend calls** because:
1. User's JWT contains their tenant_id
2. Backend extracts it from the request context
3. All queries automatically filtered

---

## Key Differences from Super Admin

| Aspect | Super Admin | Tenant Admin |
|--------|-------------|------------|
| **Auth** | Superadmin role check | Admin/finance/operations role check |
| **Tenant** | Selectable via dropdown | Fixed to logged-in user's tenant |
| **Data** | Cross-tenant (all tenants) | Single-tenant (current tenant only) |
| **Operations** | Manage platform, plans, features | Manage shipments, customers, operations |
| **Theme** | Dark (amber branding) | Light (operations focused) |
| **Complexity** | Read-heavy (dashboards) | Write-heavy (form submissions) |

---

## Testing Checklist (Per Phase)

### Phase 1
- [ ] `pnpm install` succeeds
- [ ] `pnpm build` completes
- [ ] `pnpm dev` runs on localhost:3001
- [ ] `/login` loads
- [ ] Login redirects to dashboard
- [ ] Non-admin redirects to login

### Phase 2
- [ ] Dashboard loads and fetches stats
- [ ] Shipments list shows with pagination
- [ ] Create shipment form submits
- [ ] View shipment detail
- [ ] Carrier registry displays

### Phase 3
- [ ] Pickup run sheet loads
- [ ] Delivery operations work
- [ ] Pricing config loads
- [ ] Invoice creation works

### Phase 4
- [ ] Wallet balance displays
- [ ] KYC documents upload
- [ ] CRM leads list
- [ ] Support tickets show
- [ ] Reports generate

---

## Estimated Effort

| Phase | Week | Focus | Pages | Complexity |
|-------|------|-------|-------|------------|
| 1 | Week 1 | Scaffold | 2 | Low |
| 2 | Week 2 | Core ops | 5 | Medium |
| 3 | Week 2-3 | Finance | 5 | Medium-High |
| 4 | Week 3 | Services | 5 | Medium |
| 5 | Week 3-4 | Settings | 3 | Low |

**Total: 3-4 weeks** (parallel with Stage 6 if resources allow)

---

## Next Actions (When Ready)

1. **Run commands:**
   ```bash
   # Create app structure
   mkdir -p apps/admin/src/app/{shipments,customers,pickup,delivery,carriers,pricing,finance,cod,wallet,kyc,crm,support,reports,cms,settings}
   mkdir -p apps/admin/src/contexts
   mkdir -p apps/admin/src/components
   ```

2. **Create package.json** (copy from super-admin, just rename)

3. **Create base files:**
   - `layout.tsx` (root layout with auth + tenant)
   - `globals.css` (light theme)
   - `login/page.tsx`
   - `page.tsx` (dashboard)
   - `AuthContext.tsx`
   - `TenantContext.tsx`

4. **Scaffold all page directories** with placeholder `page.tsx` files

5. **Begin Phase 2:** Implement shipments list and detail pages

---

## Integration with Existing Code

**From unified-portal:**
- Routes: `/admin/**` (all routes are under this)
- Components: Many reusable in admin app
- Styles: Start with light theme globals.css, extend with admin-specific

**From @uniex/api-client:**
- All APIs already typed and exported
- No code duplication needed
- Tenant filtering handled server-side

**From @uniex/shared-ui:**
- Use animation utilities (fadeUp, stagger, etc.)
- Use cn() for class merging
- Branding is tenant-specific (applied server-side)

---

## Success Metrics (End of Stage 5)

✅ Admin app compiles with zero errors  
✅ All 15+ routes accessible  
✅ Dashboard displays KPIs correctly  
✅ Can create and track shipments end-to-end  
✅ Finance operations (invoicing, payments) work  
✅ Type safety: zero `any` types  
✅ All data properly filtered by tenant  
✅ No console errors  
✅ Ready for Stage 6 (Customer Portal extraction)

---

## After Stage 5

**Stage 6:** Extract Customer Portal (white-label public experience)
- Public routes (homepage, pricing, tracking)
- Protected routes (dashboard, book, shipments, wallet, support)
- White-label branding per tenant
- Payment integration

**Stage 7:** Production Auth Hardening (httpOnly cookies, MFA)

---

## Summary

Stage 5 extracts the **logistics operating system** for tenant admins. It's the most feature-rich app: shipment management, operations tracking, finance, and customer services. The pattern established in Stages 1-4 (shared packages, type safety, auth guards) scales directly to this larger scope.

**Key insight:** Tenant data is naturally isolated at the database level, so the frontend just needs proper auth guards. No custom tenant filtering code needed.

**Ready to start when you give the go-ahead.** 🚀

