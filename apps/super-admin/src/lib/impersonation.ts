/**
 * Browser-side bookkeeping for an impersonation session started from the Super Admin.
 *
 * The tenant app lives on another origin, so when the Super Admin comes back from it these
 * flags are the only thing that tells this app an impersonation was ever started. They
 * must be cleared when it ends, otherwise the "impersonation active" banner outlives it.
 */
const TENANT_KEY = 'icms_impersonating_tenant';
const TENANT_ID_KEY = 'icms_impersonating_tenant_id';
const AUDIT_REF_KEY = 'icms_impersonating_audit_ref';
const STARTED_AT_KEY = 'icms_impersonating_started_at';

/** The tenant app signs an impersonation token for 30 minutes; the flags are stale after that. */
export const IMPERSONATION_MAX_AGE_MS = 30 * 60 * 1000;

export function markImpersonationStarted(tenantName: string, tenantId: number | string, auditRef?: string | null) {
  localStorage.setItem(TENANT_KEY, tenantName);
  localStorage.setItem(TENANT_ID_KEY, String(tenantId));
  localStorage.setItem(AUDIT_REF_KEY, auditRef || '');
  localStorage.setItem(STARTED_AT_KEY, String(Date.now()));
}

export function readImpersonation() {
  const tenant = localStorage.getItem(TENANT_KEY);
  if (!tenant) return null;
  return {
    tenant,
    tenantId: Number(localStorage.getItem(TENANT_ID_KEY) || 0),
    auditRef: localStorage.getItem(AUDIT_REF_KEY) || '',
    startedAt: Number(localStorage.getItem(STARTED_AT_KEY) || 0),
  };
}

export function isImpersonationStale(info: { startedAt: number } | null, now = Date.now()) {
  // Flags written before the start time was recorded cannot be trusted either.
  return !info || !info.startedAt || now - info.startedAt > IMPERSONATION_MAX_AGE_MS;
}

/** Remove only the impersonation flags — never the Super Admin's own session. */
export function clearImpersonation() {
  [TENANT_KEY, TENANT_ID_KEY, AUDIT_REF_KEY, STARTED_AT_KEY].forEach(k => localStorage.removeItem(k));
}

/** The tenant app sends the Super Admin back with this marker in the URL hash on exit. */
export const IMPERSONATION_EXIT_MARKER = 'imp_exit=1';
