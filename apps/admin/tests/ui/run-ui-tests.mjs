// Runs the component tests in this folder: each *.test.tsx is bundled with esbuild,
// its app-level imports (Next.js, @/lib/api, @/contexts, @uniex/*) are replaced by
// small stubs, and the bundle is executed against a jsdom window.
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ADMIN = path.resolve(here, '..', '..');
const SRC = path.join(ADMIN, 'src');
const outDir = fs.mkdtempSync(path.join(here, '.build-'));

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []);

// Names imported from stubbed modules anywhere in the app, so each stub exports every one of them.
const needed = new Map();
for (const file of walk(SRC)) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/(?:import|export)\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"](next(?:\/[^'"]*)?|@uniex\/[^'"]*|@\/lib\/api|@\/contexts\/[^'"]*)['"]/g)) {
    const set = needed.get(m[2]) ?? new Set();
    m[1].split(',').map((s) => s.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]).filter(Boolean).forEach((n) => set.add(n));
    needed.set(m[2], set);
  }
  for (const m of text.matchAll(/import\s+(\w+)\s+from\s+['"](next(?:\/[^'"]*)?|@uniex\/[^'"]*|@\/lib\/api|@\/contexts\/[^'"]*)['"]/g)) {
    const set = needed.get(m[2]) ?? new Set();
    set.add('default');
    needed.set(m[2], set);
  }
}

const _stubReq = (path, options = {}) =>
  typeof globalThis.fetch === 'function'
    ? globalThis.fetch(path, options).then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d?.detail || r.statusText);
        return d;
      })
    : Promise.resolve({});

const implementations = {
  Button: "(props) => React.createElement('button', { type: props.type ?? 'button', disabled: props.disabled, onClick: props.onClick, className: props.className }, props.children)",
  cn: "(...a) => a.filter(Boolean).join(' ')",
  getApiBaseUrl: "() => 'http://test.local'",
  request: _stubReq.toString(),
  sendOpsLogisticsMessage: `((_req) => (payload) => _req('/api/ai/ops-logistics/message', { method: 'POST', body: JSON.stringify(payload) }))(${_stubReq.toString()})`,
  confirmOpsLogisticsAction: `((_req) => (payload) => _req('/api/ai/ops-logistics/confirm', { method: 'POST', headers: payload?.idempotency_key ? { 'Idempotency-Key': payload.idempotency_key } : {}, body: JSON.stringify(payload) }))(${_stubReq.toString()})`,
  getOpsLogisticsOverview: `((_req) => () => _req('/api/ai/ops-logistics/overview'))(${_stubReq.toString()})`,
  getOpsLogisticsCapabilities: `((_req) => () => _req('/api/ai/ops-logistics/capabilities'))(${_stubReq.toString()})`,
  getOpsLogisticsHistory: `((_req) => (limit = 20) => _req('/api/ai/ops-logistics/history?limit=' + limit))(${_stubReq.toString()})`,
  getOpsLogisticsConversation: `((_req) => (sid) => _req('/api/ai/ops-logistics/conversations/' + encodeURIComponent(sid)))(${_stubReq.toString()})`,
  opsLogisticsApi: `((_req) => ({ sendMessage: (p) => _req('/api/ai/ops-logistics/message', { method: 'POST', body: JSON.stringify(p) }), confirmAction: (p) => _req('/api/ai/ops-logistics/confirm', { method: 'POST', headers: p?.idempotency_key ? { 'Idempotency-Key': p.idempotency_key } : {}, body: JSON.stringify(p) }), getOverview: () => _req('/api/ai/ops-logistics/overview'), getCapabilities: () => _req('/api/ai/ops-logistics/capabilities'), getHistory: (l = 20) => _req('/api/ai/ops-logistics/history?limit=' + l), getConversation: (s) => _req('/api/ai/ops-logistics/conversations/' + encodeURIComponent(s)) }))(${_stubReq.toString()})`,
  sendHubAgentMessage: `((_req) => (payload) => _req('/api/ai/hub/message', { method: 'POST', body: JSON.stringify(payload) }))(${_stubReq.toString()})`,
  confirmHubAgentAction: `((_req) => (payload) => _req('/api/ai/hub/confirm', { method: 'POST', headers: payload?.idempotency_key ? { 'Idempotency-Key': payload.idempotency_key } : {}, body: JSON.stringify(payload) }))(${_stubReq.toString()})`,
  getHubAgentOverview: `((_req) => () => _req('/api/ai/hub/overview'))(${_stubReq.toString()})`,
  getHubAgentCapabilities: `((_req) => () => _req('/api/ai/hub/capabilities'))(${_stubReq.toString()})`,
  getHubAgentContext: `((_req) => (hubId) => _req('/api/ai/hub/' + hubId + '/context'))(${_stubReq.toString()})`,
  hubAgentApi: `((_req) => ({ sendMessage: (p) => _req('/api/ai/hub/message', { method: 'POST', body: JSON.stringify(p) }), confirmAction: (p) => _req('/api/ai/hub/confirm', { method: 'POST', headers: p?.idempotency_key ? { 'Idempotency-Key': p.idempotency_key } : {}, body: JSON.stringify(p) }), getOverview: () => _req('/api/ai/hub/overview'), getCapabilities: () => _req('/api/ai/hub/capabilities'), getContext: (id) => _req('/api/ai/hub/' + id + '/context') }))(${_stubReq.toString()})`,
  hubsApi: `((_req) => new Proxy({}, { get: (_t, key) => {
    const k = String(key);
    if (k === 'list') return () => _req('/api/hubs');
    if (k === 'get') return (id) => _req('/api/hubs/' + id);
    if (k === 'create') return (d) => _req('/api/hubs', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'update') return (id, d) => _req('/api/hubs/' + id, { method: 'PATCH', body: JSON.stringify(d) });
    if (k === 'changeStatus') return (id, d) => _req('/api/hubs/' + id + '/status', { method: 'PATCH', body: JSON.stringify(d) });
    if (k === 'getOperationalSummary') return (id) => _req('/api/hubs/' + id + '/operational-summary');
    if (k === 'previewMerge') return (id, d) => _req('/api/hubs/' + id + '/merge/preview', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'merge') return (id, d) => _req('/api/hubs/' + id + '/merge', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'mergeHistory') return (id) => _req('/api/hubs/' + id + '/merge/history');
    if (k === 'listInventory') return (id) => _req('/api/hubs/' + id + '/inventory');
    if (k === 'scanInventory') return (id, d) => _req('/api/hubs/' + id + '/inventory/scan', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'reconcileInventory') return (id, d) => _req('/api/hubs/' + id + '/inventory/reconcile', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'listHandovers') return (id, dir) => _req('/api/hubs/' + id + '/handovers?direction=' + (dir || 'all'));
    if (k === 'getHandoverHistory') return (id) => _req('/api/hubs/' + id + '/handovers/history');
    if (k === 'acknowledgeHandover') return (id, hoId, d) => _req('/api/hubs/' + id + '/handovers/' + hoId + '/acknowledge', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'rejectHandover') return (id, hoId, r) => _req('/api/hubs/' + id + '/handovers/' + hoId + '/reject', { method: 'POST', body: JSON.stringify({ reason: r }) });
    if (k === 'recordHandoverDiscrepancy') return (id, hoId, d) => _req('/api/hubs/' + id + '/handovers/' + hoId + '/discrepancy', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'getDispatchFloor') return (id) => _req('/api/hubs/' + id + '/dispatch-floor');
    if (k === 'createDispatchHall') return (id, d) => _req('/api/hubs/' + id + '/dispatch-halls', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'createDispatchLane') return (id, d) => _req('/api/hubs/' + id + '/dispatch-lanes', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'stageLane') return (id, lId, sIds) => _req('/api/hubs/' + id + '/dispatch-lanes/' + lId + '/stage', { method: 'POST', body: JSON.stringify({ shipment_ids: sIds }) });
    if (k === 'prepareDispatchManifest') return (id, lId) => _req('/api/hubs/' + id + '/dispatch-lanes/' + lId + '/prepare-manifest', { method: 'POST' });
    if (k === 'confirmLaneDispatch') return (id, lId, n) => _req('/api/hubs/' + id + '/dispatch-lanes/' + lId + '/dispatch', { method: 'POST', body: JSON.stringify({ dispatch_notes: n }) });
    if (k === 'listShifts') return (id) => _req('/api/hubs/' + id + '/shifts');
    if (k === 'createShift') return (id, d) => _req('/api/hubs/' + id + '/shifts', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'transferStaff') return (id, uId, d) => _req('/api/hubs/' + id + '/staff/' + uId + '/transfer', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'networkReports') return (days = 7) => _req('/api/hubs/reports/network?days=' + days);
    if (k === 'hubReport') return (id, days = 7) => _req('/api/hubs/' + id + '/reports?days=' + days);
    if (k === 'hubReportSection') return (id, sec, days = 7) => _req('/api/hubs/' + id + '/reports/' + sec + '?days=' + days);
    return () => Promise.resolve([]);
  } }))(${_stubReq.toString()})`,
  crmApi: `((_req) => new Proxy({}, { get: (_t, key) => {
    const k = String(key);
    if (k === 'getDashboard') return () => _req('/api/crm/dashboard');
    if (k === 'listStaff') return () => _req('/api/crm/staff');
    if (k === 'listLeads') return () => _req('/api/crm/leads');
    if (k === 'checkLeadDuplicates') return (d) => _req('/api/crm/leads/check-duplicates', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'createLead') return (d) => _req('/api/crm/leads', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'assignLead') return (id, d) => _req('/api/crm/leads/' + id + '/assign', { method: 'PATCH', body: JSON.stringify(d) });
    if (k === 'listActivities') return () => Promise.resolve([]);
    if (k === 'listFollowups') return () => _req('/api/crm/followups');
    if (k === 'updateFollowup') return (id, d) => _req('/api/crm/followups/' + id, { method: 'PATCH', body: JSON.stringify(d) });
    if (k === 'getPipelineHealth') return (days = 7) => _req('/api/crm/pipeline/health?stuck_days=' + days);
    if (k === 'listQuotes') return () => _req('/api/crm/quotes');
    if (k === 'getQuoteBreakdown') return (id) => _req('/api/crm/quotes/' + id + '/breakdown');
    if (k === 'getQuoteVersions') return (id) => _req('/api/crm/quotes/' + id + '/versions');
    if (k === 'verifyQuoteMargin') return (id, d = {}) => _req('/api/crm/quotes/' + id + '/verify-margin', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'approveQuote') return (id, d = {}) => _req('/api/crm/quotes/' + id + '/approve', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'reviseQuote') return (id, d = {}) => _req('/api/crm/quotes/' + id + '/revise', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'getQuotePdfUrl') return (id) => '/api/crm/quotes/' + id + '/pdf';
    if (k === 'listCustomers') return (p = {}) => _req('/api/crm/customers?limit=' + (p.limit ?? 500));
    if (k === 'getCustomersSummary') return () => _req('/api/crm/customers/summary');
    if (k === 'checkCustomerDuplicates') return (d = {}) => _req('/api/crm/customers/check-duplicates', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'createCustomer') return (d = {}) => _req('/api/crm/customers', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'updateCustomer') return (id, d = {}) => _req('/api/crm/customers/' + id, { method: 'PATCH', body: JSON.stringify(d) });
    if (k === 'updateCustomerStatus') return (id, s, r) => _req('/api/crm/customers/' + id + '/status', { method: 'PATCH', body: JSON.stringify({ customer_status: s, reason: r }) });
    if (k === 'getCustomer360') return (id) => _req('/api/crm/customers/' + id + '/360');
    if (k === 'createActivity') return (d = {}) => _req('/api/crm/activities', { method: 'POST', body: JSON.stringify(d) });
    if (k === 'getCustomersExportUrl') return () => '/api/crm/customers/export';
    if (k === 'getAnalyticsSummary') return (period = '30d', f = {}) => _req('/api/crm/analytics/summary?period=' + encodeURIComponent(period) + (f && f.employee_id ? '&employee_id=' + f.employee_id : '') + (f && f.service ? '&service=' + encodeURIComponent(f.service) : '') + (f && f.customer_id ? '&customer_id=' + f.customer_id : ''));
    return () => Promise.resolve([]);
  } }))(${_stubReq.toString()})`,
  financeApi: `((_req) => ({
    getDashboard: (f = {}) => {
      const sp = new URLSearchParams();
      if (f.from_date) sp.set('from_date', f.from_date);
      if (f.to_date) sp.set('to_date', f.to_date);
      if (f.payment_status && f.payment_status !== 'all') sp.set('payment_status', f.payment_status);
      if (f.vendor_code && f.vendor_code !== 'ALL') sp.set('vendor_code', f.vendor_code);
      if (f.category && f.category !== 'all') sp.set('category', f.category);
      const qs = sp.toString();
      return _req('/api/finance/dashboard' + (qs ? '?' + qs : ''));
    },
    getBudgets: () => _req('/api/finance/budgets'),
    upsertBudget: (p) => _req('/api/finance/budgets', { method: 'POST', body: JSON.stringify(p) }),
  }))(${_stubReq.toString()})`,
  paymentsApi: `((_req) => ({
    getLedger: (p = {}) => {
      const sp = new URLSearchParams();
      if (p.q) sp.set('q', p.q);
      if (p.direction && p.direction !== 'all') sp.set('direction', p.direction);
      if (p.status && p.status !== 'all') sp.set('status', p.status);
      if (p.method && p.method !== 'all') sp.set('method', p.method);
      const qs = sp.toString();
      return _req('/api/payments/ledger' + (qs ? '?' + qs : ''));
    },
    recordPayment: (d, k) => _req('/api/payments/record', { method: 'POST', headers: k ? { 'Idempotency-Key': k } : {}, body: JSON.stringify(d) }),
    updatePayment: (id, d) => _req('/api/payments/' + id, { method: 'PATCH', body: JSON.stringify(d) }),
    getHistory: (id) => _req('/api/payments/' + id + '/history'),
    reconcilePayment: (id, ref) => _req('/api/payments/' + id + '/reconcile', { method: 'POST', body: JSON.stringify(ref ? { expected_reference: ref } : {}) }),
    markShipmentPaid: (id, d) => _req('/api/payments/' + id + '/mark-paid', { method: 'POST', body: JSON.stringify(d) }),
    exportLedgerCsv: async () => new Blob(['id,amount'], { type: 'text/csv' }),
  }))(${_stubReq.toString()})`,
  adminInvoiceApi: `((_req) => ({
    list: () => _req('/api/admin/invoices'),
    get: (id) => _req('/api/admin/invoices/' + id),
    getManagement: (p = {}) => {
      const sp = new URLSearchParams();
      if (p.search) sp.set('search', p.search);
      if (p.workflow_status && p.workflow_status !== 'all') sp.set('workflow_status', p.workflow_status);
      if (p.payment_status && p.payment_status !== 'all') sp.set('payment_status', p.payment_status);
      const qs = sp.toString();
      return _req('/api/admin/invoices/management' + (qs ? '?' + qs : ''));
    },
    getReferences: () => _req('/api/admin/invoices/references'),
    pricingLookup: (d) => _req('/api/admin/invoices/pricing-lookup', { method: 'POST', body: JSON.stringify(d) }),
    createCommercial: (d) => _req('/api/admin/invoices', { method: 'POST', body: JSON.stringify(d) }),
    updateCommercial: (id, d) => _req('/api/admin/invoices/' + id + '/commercial', { method: 'PATCH', body: JSON.stringify(d) }),
    validate: (id) => _req('/api/admin/invoices/' + id + '/validate', { method: 'POST' }),
    transitionWorkflow: (id, action, reason) => _req('/api/admin/invoices/' + id + '/workflow', { method: 'POST', body: JSON.stringify({ action, reason }) }),
    getHistory: (id) => _req('/api/admin/invoices/' + id + '/history'),
    exportCsv: async () => new Blob(['id,total'], { type: 'text/csv' }),
    downloadCommercialPdf: async () => undefined,
    downloadPdf: async () => undefined,
  }))(${_stubReq.toString()})`,
  vendorBillsApi: `((_req) => ({
    list: () => _req('/api/vendor-bills'),
    getSummary: () => _req('/api/vendor-bills/summary'),
    get: (id) => _req('/api/vendor-bills/' + id),
    create: (d) => _req('/api/vendor-bills', { method: 'POST', body: JSON.stringify(d) }),
    update: (id, d) => _req('/api/vendor-bills/' + id, { method: 'PATCH', body: JSON.stringify(d) }),
    recordPayment: (id, d) => _req('/api/vendor-bills/' + id + '/payments', { method: 'POST', body: JSON.stringify(d) }),
    verify: (id) => _req('/api/vendor-bills/' + id + '/verify', { method: 'POST' }),
    transitionWorkflow: (id, action, reason, scheduled_payment_date) => _req('/api/vendor-bills/' + id + '/workflow', { method: 'POST', body: JSON.stringify({ action, reason, scheduled_payment_date }) }),
    getAuditHistory: (id) => _req('/api/vendor-bills/' + id + '/audit-history'),
    listCarriers: () => _req('/api/vendor-bills/carriers'),
    createCarrier: (d) => _req('/api/vendor-bills/carriers', { method: 'POST', body: JSON.stringify(d) }),
    getCarrier: (id) => _req('/api/vendor-bills/carriers/' + id),
    addCarrierDocument: (id, d) => _req('/api/vendor-bills/carriers/' + id + '/documents', { method: 'POST', body: JSON.stringify(d) }),
    advanceCarrierOnboarding: (id, step, reason) => _req('/api/vendor-bills/carriers/' + id + '/onboarding', { method: 'POST', body: JSON.stringify({ step, reason }) }),
    getAutomationAlerts: () => _req('/api/vendor-bills/automation/alerts'),
    runAutomation: () => _req('/api/vendor-bills/automation/run', { method: 'POST' }),
    parseDocument: async () => ({ parser_method: 'pdf', file_url: '/u/x.pdf', file_name: 'x.pdf', extracted: { bill_number: 'X-1' }, warnings: [] }),
    uploadDocument: async () => ({ file_url: '/u/doc.pdf', file_name: 'doc.pdf', size_bytes: 100, mime_type: 'application/pdf' }),
    getBillAwbs: () => Promise.resolve([]),
  }))(${_stubReq.toString()})`,
  adminApi: `((_req) => new Proxy({}, { get: (_t, key) => key === 'getUsers' ? () => _req('/api/admin/users') : () => Promise.resolve([]) }))(${_stubReq.toString()})`,
  pricingConsoleApi: `((_req) => ({
    getOverview: () => _req('/api/pricing/console/overview'),
    listRates: (p = {}) => _req('/api/pricing/console/rates'),
    createRate: (d) => _req('/api/pricing/console/rates', { method: 'POST', body: JSON.stringify(d) }),
    updateRate: (id, d) => _req('/api/pricing/console/rates/' + id, { method: 'PATCH', body: JSON.stringify(d) }),
    decideRate: (id, a, r) => _req('/api/pricing/console/rates/' + id + '/decision', { method: 'POST', body: JSON.stringify({ action: a, reason: r }) }),
    deleteRate: (id) => _req('/api/pricing/console/rates/' + id, { method: 'DELETE' }),
    calculate: (d) => _req('/api/pricing/console/calculate', { method: 'POST', body: JSON.stringify(d) }),
    previewRateSheet: (code, f) => _req('/api/pricing/console/rate-sheets/preview', { method: 'POST' }),
    commitRateSheet: (d) => _req('/api/pricing/console/rate-sheets/commit', { method: 'POST', body: JSON.stringify(d) }),
    listRateSheets: () => _req('/api/pricing/console/rate-sheets'),
    decideRateSheet: (id, a, r) => _req('/api/pricing/console/rate-sheets/' + id + '/decision', { method: 'POST', body: JSON.stringify({ action: a, reason: r }) }),
    downloadErrorReport: async () => 'row_number,destination,zone,error',
    getAutomationPolicy: () => _req('/api/pricing/console/automation/policy'),
    updateAutomationPolicy: (d) => _req('/api/pricing/console/automation/policy', { method: 'PATCH', body: JSON.stringify(d) }),
    runAutomationScan: () => _req('/api/pricing/console/automation/scan', { method: 'POST' }),
    listAlerts: () => _req('/api/pricing/console/automation/alerts'),
    resolveAlert: (id) => _req('/api/pricing/console/automation/alerts/' + id + '/resolve', { method: 'POST' }),
    getAuditTrail: () => _req('/api/pricing/console/audit-trail'),
  }))(${_stubReq.toString()})`,
  incentivesApi: `((_req) => ({
    getMyIncentives: () => _req('/api/incentives/my-incentives'),
    getAdminSummary: () => _req('/api/incentives/admin/summary'),
    listPolicies: () => _req('/api/incentives/admin/policies'),
    createPolicy: (d) => _req('/api/incentives/admin/policies', { method: 'POST', body: JSON.stringify(d) }),
    calculatePeriod: (m, dry) => _req('/api/incentives/admin/calculate', { method: 'POST', body: JSON.stringify({ period_month: m, dry_run: dry }) }),
    queryAgent: (msg, m) => _req('/api/incentives/admin/agent/query', { method: 'POST', body: JSON.stringify({ message: msg, period_month: m }) }),
    transitionWorkflow: (id, a, r) => _req('/api/incentives/admin/' + id + '/workflow', { method: 'POST', body: JSON.stringify({ action: a, reason: r }) }),
    adjustIncentive: (id, d, r) => _req('/api/incentives/admin/' + id + '/adjust', { method: 'POST', body: JSON.stringify({ deduction_amount: d, reason: r }) }),
    settleIncentive: (id) => _req('/api/incentives/admin/' + id + '/settle', { method: 'POST' }),
  }))(${_stubReq.toString()})`,
  walletApi: `((_req) => ({
    getBalance: () => _req('/api/wallet/balance'),
    adminLookup: (q) => _req('/api/wallet/admin/lookup?q=' + encodeURIComponent(q)),
    listWallets: () => _req('/api/wallet/admin/wallets'),
    exportTransactionsCsv: async () => 'tx_id,wallet_id',
    listBudgets: () => _req('/api/wallet/admin/budgets'),
    upsertBudget: (d) => _req('/api/wallet/admin/budgets', { method: 'POST', body: JSON.stringify(d) }),
    recordBudgetSpend: (id, d) => _req('/api/wallet/admin/budgets/' + id + '/spend', { method: 'POST', body: JSON.stringify(d) }),
    listBudgetRequests: () => _req('/api/wallet/admin/budgets/requests'),
    requestBudgetChange: (d) => _req('/api/wallet/admin/budgets/requests', { method: 'POST', body: JSON.stringify(d) }),
    decideBudgetRequest: (id, a, r) => _req('/api/wallet/admin/budgets/requests/' + id + '/decision', { method: 'POST', body: JSON.stringify({ action: a, review_notes: r }) }),
    scanBudgetControls: () => _req('/api/wallet/admin/budgets/scan', { method: 'POST' }),
    listBudgetAlerts: () => _req('/api/wallet/admin/budgets/alerts'),
    resolveBudgetAlert: (id) => _req('/api/wallet/admin/budgets/alerts/' + id + '/resolve', { method: 'POST' }),
  }))(${_stubReq.toString()})`,
  formatLabel: "(s) => (s || '').split('_').map(w => w ? w.charAt(0).toUpperCase() + w.slice(1) : '').join(' ')",
  rbacApi: `((_req) => ({
    listRoles: () => _req('/api/rbac/roles'),
    listPermissions: () => _req('/api/rbac/permissions'),
    assignRole: (uId, role) => _req('/api/rbac/assign', { method: 'POST', body: JSON.stringify({ user_id: uId, role }) }),
    updateRole: (id, d) => _req('/api/rbac/roles/' + id, { method: 'PATCH', body: JSON.stringify(d) }),
  }))(${_stubReq.toString()})`,
  staffAdminApi: `((_req) => ({
    getOverview: () => _req('/api/admin/staff/overview'),
    listStaff: () => _req('/api/admin/staff'),
    exportCsvUrl: () => '/api/admin/staff/export',
    getProfile: (id) => _req('/api/admin/staff/' + id + '/profile'),
    createStaff: (d) => _req('/api/admin/staff', { method: 'POST', body: JSON.stringify(d) }),
    updateStaff: (id, d) => _req('/api/admin/staff/' + id, { method: 'PATCH', body: JSON.stringify(d) }),
    applyLifecycle: (id, d) => _req('/api/admin/staff/' + id + '/lifecycle', { method: 'POST', body: JSON.stringify(d) }),
    deleteStaff: (id) => _req('/api/admin/staff/' + id, { method: 'DELETE' }),
    runAutomationScan: () => _req('/api/admin/staff/automation/scan', { method: 'POST', body: '{}' }),
    sendAgentMessage: (message, session_id) => _req('/api/admin/staff/agent/message', { method: 'POST', body: JSON.stringify({ message, session_id }) }),
    confirmAgentAction: (confirmation_token, opts = {}) => _req('/api/admin/staff/agent/confirm', { method: 'POST', body: JSON.stringify({ confirmation_token, ...opts }) }),
    listRoles: () => _req('/api/rbac/roles'),
    listPermissions: () => _req('/api/rbac/permissions'),
  }))(${_stubReq.toString()})`,
  kycAdminApi: `((_req) => ({
    getOverview: () => _req('/api/kyc/admin/overview'),
    listSubmissions: () => _req('/api/kyc/admin/submissions'),
    exportCsvUrl: () => '/api/kyc/admin/submissions/export',
    uploadSubmissionDoc: (fd) => _req('/api/kyc/admin/submissions/upload', { method: 'POST', body: fd }),
    getSubmission: (id) => _req('/api/kyc/admin/submissions/' + id),
    assignReviewer: (id, reviewer_id, notes) => _req('/api/kyc/admin/submissions/' + id + '/assign', { method: 'POST', body: JSON.stringify({ reviewer_id, notes }) }),
    verifyDocument: (docId, is_valid, reviewer_notes) => _req('/api/kyc/admin/documents/' + docId + '/verify', { method: 'PATCH', body: JSON.stringify({ is_valid, reviewer_notes }) }),
    transitionLifecycle: (id, status, reason, reviewer_notes) => _req('/api/kyc/admin/submissions/' + id + '/lifecycle', { method: 'POST', body: JSON.stringify({ status, reason, reviewer_notes }) }),
    runAutomationScan: () => _req('/api/kyc/admin/automation/scan', { method: 'POST', body: '{}' }),
    queryAgent: (message, submission_id) => _req('/api/kyc/admin/agent/query', { method: 'POST', body: JSON.stringify({ message, submission_id }) }),
  }))(${_stubReq.toString()})`,
  promoAdminApi: `((_req) => ({
    getOverview: () => _req('/api/coupons/admin/overview'),
    listDirectory: () => _req('/api/coupons/admin/directory'),
    exportCsvUrl: () => '/api/coupons/admin/export',
    createCampaign: (d) => _req('/api/coupons/admin/campaigns', { method: 'POST', body: JSON.stringify(d) }),
    getDetail: (id) => _req('/api/coupons/admin/campaigns/' + id),
    transitionLifecycle: (id, d) => _req('/api/coupons/admin/campaigns/' + id + '/lifecycle', { method: 'POST', body: JSON.stringify(d) }),
    validateRedemption: (d) => _req('/api/coupons/admin/validate-redemption', { method: 'POST', body: JSON.stringify(d) }),
    getAnalytics: () => _req('/api/coupons/admin/analytics'),
    sendAgentMessage: (message, session_id) => _req('/api/coupons/admin/agent/message', { method: 'POST', body: JSON.stringify({ message, session_id }) }),
    confirmAgentAction: (confirmation_token) => _req('/api/coupons/admin/agent/confirm', { method: 'POST', body: JSON.stringify({ confirmation_token }) }),
  }))(${_stubReq.toString()})`,
  helpdeskAdminApi: `((_req) => ({
    getOverview: () => _req('/api/support/admin/overview'),
    listTickets: () => _req('/api/support/admin/tickets'),
    createTicket: (d) => _req('/api/support/admin/tickets', { method: 'POST', body: JSON.stringify(d) }),
    getTicketDetail: (id) => _req('/api/support/admin/tickets/' + id),
    updateTicket: (id, d) => _req('/api/support/admin/tickets/' + id, { method: 'PATCH', body: JSON.stringify(d) }),
    addReplyOrNote: (id, d) => _req('/api/support/admin/tickets/' + id + '/reply', { method: 'POST', body: JSON.stringify(d) }),
    uploadAttachment: (id, d) => _req('/api/support/admin/tickets/' + id + '/attachment', { method: 'POST', body: new FormData() }),
    assignTicket: (id, d) => _req('/api/support/admin/tickets/' + id + '/assign', { method: 'POST', body: JSON.stringify(d) }),
    escalateTicket: (id, d) => _req('/api/support/admin/tickets/' + id + '/escalate', { method: 'POST', body: JSON.stringify(d) }),
    transitionStatus: (id, d) => _req('/api/support/admin/tickets/' + id + '/transition', { method: 'POST', body: JSON.stringify(d) }),
    listSlaPolicies: () => _req('/api/support/admin/sla-policies'),
    upsertSlaPolicy: (d) => _req('/api/support/admin/sla-policies', { method: 'POST', body: JSON.stringify(d) }),
    getAnalytics: () => _req('/api/support/admin/analytics'),
    runSlaScan: () => _req('/api/support/admin/automation/sla-scan', { method: 'POST', body: '{}' }),
    agentMessage: (d) => _req('/api/support/admin/agent/message', { method: 'POST', body: JSON.stringify(d) }),
    agentConfirm: (confirmation_token) => _req('/api/support/admin/agent/confirm', { method: 'POST', body: JSON.stringify({ confirmation_token }) }),
  }))(${_stubReq.toString()})`,
  getApiBaseUrl: "() => 'http://127.0.0.1:8000'",
  Button: "((props) => React.createElement('button', { type: props.type || 'button', onClick: props.onClick, disabled: props.disabled, className: props.className, 'aria-label': props['aria-label'] }, props.children))",
  useAuth: "() => ({ user: { role: 'admin', email: 'admin@test.local' }, loading: false, isLoggedIn: true })",
  useTenantConfig: "() => ({ config: { company_name: 'UniEx', tenant_id: 1, branding: {} }, loading: false })",
  useFeatureFlags: "() => { const ov = globalThis.__TEST_FEATURE_FLAGS__; const flags = ov || { ai_agent: true, ai_ops_copilot: true, ai_growth_crm: true }; return { flags, loading: false, loaded: true, hasFeature: (k) => Boolean(flags[k]), refresh: async () => {} }; }",
  useRouter: "() => ({ push() {}, replace() {}, back() {} })",
  usePathname: "() => '/'",
  useSearchParams: "() => new URLSearchParams()",
  useAppTheme: "() => 'light'",
  default: 'function Stub() { return null; }',
};

const stubs = {
  name: 'app-stubs',
  setup(b) {
    b.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (a) => ({ path: a.path, external: true }));
    b.onResolve({ filter: /^(next(\/.*)?|@uniex\/.*|@\/lib\/api|@\/contexts\/.*)$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => {
      const names = needed.get(a.path) ?? new Set();
      const lines = [...names].map((n) => (n === 'default'
        ? (a.path === 'next/link'
            ? "export default (props) => React.createElement('a', { href: props.href, 'aria-label': props['aria-label'], title: props.title, className: props.className, onClick: props.onClick }, props.children);"
            : `export default ${implementations.default};`)
        : `export const ${n} = ${implementations[n] ?? (n.endsWith('Api') ? "new Proxy({}, { get: (target, key) => (key in target ? target[key] : () => Promise.resolve([])) })" : '(...args) => undefined')};`));
      return { contents: `import React from 'react';\n${lines.join('\n') || 'export {};'}`, loader: 'js' };
    });
    b.onResolve({ filter: /^@\// }, (a) => b.resolve(path.join(SRC, a.path.slice(2)), { kind: a.kind, resolveDir: ADMIN }));
  },
};

const testFiles = fs.readdirSync(here).filter((f) => f.endsWith('.test.tsx')).map((f) => path.join(here, f));
const jsdom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'HTMLElement', 'Node', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (jsdom.window[key] !== undefined) Object.defineProperty(globalThis, key, { value: jsdom.window[key], configurable: true, writable: true });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { cleanup } = await import('@testing-library/react');

let total = 0;
let failed = 0;
for (const file of testFiles) {
  const tests = [];
  globalThis.test = (name, fn) => tests.push({ name, fn });
  globalThis.expect = (actual) => ({
    toBe(expected) { if (actual !== expected) throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); },
    toEqual(expected) { if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); },
    toBeTruthy() { if (!actual) throw new Error(`expected a truthy value, got ${actual}`); },
    toBeFalsy() { if (actual) throw new Error(`expected a falsy value, got ${JSON.stringify(actual)}`); },
    toContain(part) { if (!String(actual).includes(part)) throw new Error(`expected ${JSON.stringify(actual)} to contain ${JSON.stringify(part)}`); },
  });
  const outfile = path.join(outDir, `${path.basename(file, '.tsx')}.cjs`);
  await build({
    entryPoints: [file], bundle: true, outfile, platform: 'node', format: 'cjs', jsx: 'automatic',
    loader: { '.tsx': 'tsx', '.ts': 'ts' }, logLevel: 'error',
    nodePaths: [path.join(ADMIN, 'node_modules')], plugins: [stubs],
    external: ['react', 'react-dom', 'react/*', 'jsdom', '@testing-library/*'],
  });
  await import(pathToFileURL(outfile).href);
  for (const t of tests) {
    total += 1;
    try {
      await t.fn();
      console.log(`PASS ${path.basename(file)} :: ${t.name}`);
    } catch (err) {
      failed += 1;
      console.log(`FAIL ${path.basename(file)} :: ${t.name} -- ${err.message}`);
    } finally {
      cleanup();
    }
  }
}
fs.rmSync(outDir, { recursive: true, force: true });
console.log(`${total - failed} passed, ${failed} failed (${total} total)`);
process.exit(failed ? 1 : 0);
