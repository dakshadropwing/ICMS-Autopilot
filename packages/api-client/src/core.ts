/**
 * Core API utilities: request configuration, URL resolution, token management
 */

declare const process: {
  env: Record<string, string | undefined>;
};

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location) {
    const host = (window.location.hostname || '').toLowerCase();
    const protocol = window.location.protocol || 'http:';
    if (process.env['NEXT_PUBLIC_API_URL']) {
      return process.env['NEXT_PUBLIC_API_URL'];
    }
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      host.startsWith('100.') ||
      host.endsWith('.local') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host)
    ) {
      return `${protocol}//${window.location.hostname}:8000`;
    }
    const parts = host.split('.');
    if (parts.length >= 2) {
      const rootDomain = parts.slice(-2).join('.');
      if (rootDomain === 'santhoshv.xyz') {
        return `${protocol}//apiuniex.${rootDomain}`;
      }
      const apiSub = process.env['NEXT_PUBLIC_API_SUBDOMAIN'] || 'apiuniex';
      return `${protocol}//${apiSub}.${rootDomain}`;
    }
  }
  if (process.env['NEXT_PUBLIC_API_URL']) {
    return process.env['NEXT_PUBLIC_API_URL'];
  }
  if (process.env['API_URL']) {
    return process.env['API_URL'];
  }
  return 'http://127.0.0.1:8000';
}

/**
 * Returns the base URL for the superadmin-backend service.
 * Reads NEXT_PUBLIC_SUPERADMIN_API_URL first (most explicit),
 * then falls back to NEXT_PUBLIC_API_URL, then 127.0.0.1:8100.
 */
export function getSuperadminApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    const protocol = window.location.protocol;
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      host.startsWith('100.') ||
      host.endsWith('.local') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host)
    ) {
      return `${protocol}//${window.location.hostname}:8100`;
    }
    if (process.env['NEXT_PUBLIC_SUPERADMIN_API_URL']) {
      return process.env['NEXT_PUBLIC_SUPERADMIN_API_URL'];
    }
  }
  if (process.env['NEXT_PUBLIC_SUPERADMIN_API_URL']) {
    return process.env['NEXT_PUBLIC_SUPERADMIN_API_URL'];
  }
  if (process.env['NEXT_PUBLIC_API_URL']) {
    return process.env['NEXT_PUBLIC_API_URL'];
  }
  return 'http://127.0.0.1:8100';
}

export const BASE_URL = getApiBaseUrl();
export const SUPERADMIN_BASE_URL = getSuperadminApiBaseUrl();

// ─── Tenant Context Management ───────────────────────────────────────────────

let activeTenantId: string | null = null;
let activeTenantSlug: string | null = null;

export function setTenantId(id: number | string | null): void {
  activeTenantId = id !== null && id !== undefined ? String(id) : null;
  if (typeof window !== 'undefined') {
    if (activeTenantId) {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('icms_tenant_id', activeTenantId);
      if (typeof localStorage !== 'undefined') localStorage.setItem('icms_tenant_id', activeTenantId);
    } else {
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('icms_tenant_id');
      if (typeof localStorage !== 'undefined') localStorage.removeItem('icms_tenant_id');
    }
  }
}

export function getTenantId(): string | null {
  if (activeTenantId) return activeTenantId;
  if (typeof window !== 'undefined') {
    if (typeof sessionStorage !== 'undefined') {
      const fromSession = sessionStorage.getItem('icms_tenant_id');
      if (fromSession) {
        activeTenantId = fromSession;
        return activeTenantId;
      }
    }
    if (typeof localStorage !== 'undefined') {
      const fromLocal = localStorage.getItem('icms_tenant_id');
      if (fromLocal) {
        activeTenantId = fromLocal;
        return activeTenantId;
      }
    }
  }
  if (process.env['NEXT_PUBLIC_TENANT_ID']) {
    activeTenantId = String(process.env['NEXT_PUBLIC_TENANT_ID']);
    return activeTenantId;
  }
  return null;
}

export function setTenantSlug(slug: string | null): void {
  activeTenantSlug = slug;
  if (typeof window !== 'undefined') {
    if (slug) {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('icms_tenant_slug', slug);
      if (typeof localStorage !== 'undefined') localStorage.setItem('icms_tenant_slug', slug);
    } else {
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('icms_tenant_slug');
      if (typeof localStorage !== 'undefined') localStorage.removeItem('icms_tenant_slug');
    }
  }
}

export function getTenantSlug(): string | null {
  if (activeTenantSlug) return activeTenantSlug;
  if (typeof window !== 'undefined') {
    if (typeof sessionStorage !== 'undefined') {
      const fromSession = sessionStorage.getItem('icms_tenant_slug');
      if (fromSession) {
        activeTenantSlug = fromSession;
        return activeTenantSlug;
      }
    }
    if (typeof localStorage !== 'undefined') {
      const fromLocal = localStorage.getItem('icms_tenant_slug');
      if (fromLocal) {
        activeTenantSlug = fromLocal;
        return activeTenantSlug;
      }
    }
  }
  return process.env['NEXT_PUBLIC_TENANT_SLUG'] || null;
}

export function initApiClient(options?: {
  tenantId?: number | string;
  tenantSlug?: string;
}): void {
  if (options?.tenantId !== undefined && options?.tenantId !== null) {
    setTenantId(options.tenantId);
  }
  if (options?.tenantSlug !== undefined && options?.tenantSlug !== null) {
    setTenantSlug(options.tenantSlug);
  }
}

// ─── Cookie session ──────────────────────────────────────────────────────────
//
// The access and refresh tokens live only in httpOnly cookies set by the backend; JavaScript never reads,
// stores or sends them. Every call to the API carries `credentials: 'include'`, the app id (so each app has
// its own cookies) and, for state-changing methods, the CSRF token the backend issues with the session.

export type AppId = 'portal' | 'admin' | 'super-admin';

let appId: AppId | null = null;
let csrfToken: string | null = null;
let csrfPromise: Promise<string | null> | null = null;
let fetchInstalled = false;

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Declare which app this is (call once at start-up). Also routes the app's raw `fetch` calls to the API through the cookie rules. */
export function setAppId(id: AppId): void {
  appId = id;
  purgeLegacyTokens();
  installApiFetch();
}

/** Tokens used to live in localStorage; remove any a previous release left in this browser. */
function purgeLegacyTokens(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem('icms_token');
    localStorage.removeItem('icms_refresh_token');
    localStorage.removeItem('token');
  } catch {
    /* storage unavailable */
  }
}

export function getAppId(): AppId | null {
  return appId;
}

// A non-secret "this browser probably has a session" marker (not a token): it lets the page skip the
// session-restore calls for anonymous visitors. The httpOnly cookies remain the only credential.
const SESSION_HINT_KEY = 'uniex_session_hint';

function writeSessionHint(on: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (on) localStorage.setItem(SESSION_HINT_KEY, '1');
    else localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** True when this browser has signed in (cookie session marker); the httpOnly cookies themselves are not readable. */
export function hasSession(): boolean {
  return hasSessionHint();
}

function hasSessionHint(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
  if (token) writeSessionHint(true);
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

/** Forget the in-memory CSRF token (sign-out / auth failure). The cookies themselves are cleared by the backend. */
export function clearSession(): void {
  csrfToken = null;
  writeSessionHint(false);
  purgeLegacyTokens();
}

function isApiUrl(url: string): boolean {
  const bases = [getApiBaseUrl(), getSuperadminApiBaseUrl()];
  return bases.some((b) => !!b && url.startsWith(b));
}

/** The CSRF token for the signed-in session, fetched from the backend when this page does not have one yet. */
export async function ensureCsrfToken(): Promise<string | null> {
  if (csrfToken) return csrfToken;
  if (csrfPromise) return csrfPromise;
  csrfPromise = (async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/session`, {
        credentials: 'include',
        headers: appId ? { 'X-UniEx-App': appId } : {},
      });
      if (!res.ok) return null;
      const data = await res.json();
      setCsrfToken(typeof data?.csrf_token === 'string' ? data.csrf_token : null);
      return csrfToken;
    } catch {
      return null;
    } finally {
      csrfPromise = null;
    }
  })();
  return csrfPromise;
}

/** Apply the cookie-auth rules to a request: credentials, app id, CSRF token; never an Authorization header. */
export async function withCookieAuth(init: RequestInit = {}, options: { csrf?: boolean } = {}): Promise<RequestInit> {
  const headers = new Headers(init.headers as HeadersInit | undefined);
  headers.delete('Authorization');
  if (appId) headers.set('X-UniEx-App', appId);
  if (options.csrf !== false && UNSAFE_METHODS.has((init.method || 'GET').toUpperCase())) {
    const token = await ensureCsrfToken();
    if (token) headers.set('X-CSRF-Token', token);
  }
  return { ...init, headers, credentials: 'include' };
}

function installApiFetch(): void {
  if (fetchInstalled || typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  fetchInstalled = true;
  const original = window.fetch.bind(window);
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
    if (input instanceof Request || !isApiUrl(url)) return original(input, init);
    return original(input, await withCookieAuth(init));
  }) as typeof window.fetch;
}

// In-flight refresh promise to prevent multiple concurrent token rotation calls
let refreshPromise: Promise<boolean> | null = null;

/** Rotate the session cookies using the refresh cookie. True when the backend issued a fresh session. */
async function attemptTokenRefresh(): Promise<boolean> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const refreshHeaders: Record<string, string> = {};
      const currentTenantId = getTenantId();
      const currentTenantSlug = getTenantSlug();
      if (currentTenantId) {
        refreshHeaders['X-Tenant-ID'] = currentTenantId;
      }
      if (currentTenantSlug) {
        refreshHeaders['x-tenant-slug'] = currentTenantSlug;
      }

      const res = await fetch(`${getApiBaseUrl()}/api/auth/refresh`, {
        method: 'POST',
        // Refresh is not CSRF-token protected (the page may have none after a reload); the backend checks Origin instead.
        ...(await withCookieAuth({ method: 'POST', headers: refreshHeaders }, { csrf: false })),
      });
      if (!res.ok) {
        if (res.status === 503) {
          // Maintenance, not a bad session: keep the user signed in and tell the app.
          refreshBlockedByMaintenance = true;
          try {
            const body = await res.json();
            raiseMaintenance(typeof body?.detail === 'string' ? body.detail : 'The platform is under maintenance.');
          } catch { raiseMaintenance('The platform is under maintenance.'); }
        }
        return false;
      }
      const data = await res.json();
      setCsrfToken(typeof data?.csrf_token === 'string' ? data.csrf_token : null);
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/**
 * Restore the signed-in user after a page load. Never redirects: anonymous visitors simply get null.
 * Skips the network entirely when this browser has no session marker.
 */
export async function restoreSession<T = unknown>(): Promise<{ user: T; csrf_token: string | null } | null> {
  if (!hasSessionHint()) return null;
  try {
    const call = async () =>
      fetch(`${getApiBaseUrl()}/api/auth/session`, await withCookieAuth({ method: 'GET' }));
    let res = await call();
    if (res.status === 401 && (await attemptTokenRefresh())) res = await call();
    if (!res.ok) {
      if (res.status === 401) clearSession();
      return null;
    }
    const data = await res.json();
    setCsrfToken(typeof data?.csrf_token === 'string' ? data.csrf_token : null);
    return data;
  } catch {
    return null;
  }
}

function handleAuthFailure(): void {
  clearSession();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('uniex:unauthorized'));

    const pathname = window.location.pathname;
    if (!pathname.includes('/login') && !pathname.includes('/register')) {
      const search = window.location.search;
      const redirectTarget = pathname + search;
      const loginUrl = `/login?redirect=${encodeURIComponent(redirectTarget)}`;
      window.location.href = loginUrl;
    }
  }
}

// ─── Maintenance (HTTP 503 with `maintenance: true`) ─────────────────────────

export interface MaintenanceInfo {
  message: string;
  scope: 'global' | 'tenant';
  /** ISO-8601 UTC time the maintenance is expected to end, when the server knows it. */
  expiresAt: string | null;
  retryAfterSeconds: number;
}

export class MaintenanceError extends Error {
  readonly maintenance = true;
  readonly info: MaintenanceInfo;
  constructor(info: MaintenanceInfo) {
    super(info.message);
    this.name = 'MaintenanceError';
    this.info = info;
  }
}

export const MAINTENANCE_EVENT = 'uniex:maintenance';
export const MAINTENANCE_CLEARED_EVENT = 'uniex:maintenance-cleared';
/** Fired when the API rejects a request because a tenant module is switched off. */
export const FEATURE_DISABLED_EVENT = 'uniex:feature-disabled';
const FEATURE_DISABLED_PREFIX = 'FEATURE_DISABLED:';

let maintenanceActive = false;

function publishMaintenance(info: MaintenanceInfo): void {
  maintenanceActive = true;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MAINTENANCE_EVENT, { detail: info }));
  }
}

function clearMaintenanceIfActive(): void {
  if (!maintenanceActive) return;
  maintenanceActive = false;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MAINTENANCE_CLEARED_EVENT));
  }
}

export function isMaintenanceError(err: unknown): err is MaintenanceError {
  return err instanceof MaintenanceError || (err as any)?.maintenance === true;
}

export function isDevelopmentEnvironment(): boolean {
  if (process.env['NODE_ENV'] === 'development') return true;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      host.startsWith('100.') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host)
    ) {
      return true;
    }
  }
  return false;
}

let refreshBlockedByMaintenance = false;

// ── Platform maintenance notices ─────────────────────────────────────────────

export interface MaintenanceNotice {
  active: boolean;
  message: string;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  note?: string | null;
}

const maintenanceListeners = new Set<(notice: MaintenanceNotice) => void>();

/** Subscribe to "the platform is in maintenance" signals raised by any API call that gets a maintenance 503. */
export function onMaintenance(listener: (notice: MaintenanceNotice) => void): () => void {
  maintenanceListeners.add(listener);
  return () => { maintenanceListeners.delete(listener); };
}

export interface TenantLock {
  /** suspended | expired | cancelled */
  status: string;
  message: string;
}

const lockListeners = new Set<(lock: TenantLock) => void>();

/** Subscribe to "this organisation has been locked" (suspended / expired / cancelled) signals. */
export function onTenantLocked(listener: (lock: TenantLock) => void): () => void {
  lockListeners.add(listener);
  return () => { lockListeners.delete(listener); };
}

function raiseLocked(lock: TenantLock): void {
  lockListeners.forEach(l => { try { l(lock); } catch { /* listener errors must not break requests */ } });
}

function raiseMaintenance(message: string): void {
  maintenanceListeners.forEach(l => { try { l({ active: true, message }); } catch { /* listener errors must not break requests */ } });
}

/** Current maintenance status (public, always reachable). Returns null when it cannot be read. */
export async function fetchMaintenanceStatus(): Promise<MaintenanceNotice | null> {
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/public/tenant/maintenance`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as MaintenanceNotice;
  } catch {
    return null;
  }
}

export async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const tenantId = getTenantId();
  const tenantSlug = getTenantSlug();

  const headers: Record<string, string> = {
    ...(tenantSlug ? { 'x-tenant-slug': tenantSlug } : {}),
    ...(tenantId ? { 'X-Tenant-ID': tenantId } : {}),
    ...(options.headers as Record<string, string>),
  };

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
  }

  const primaryBaseUrl = getApiBaseUrl();

  const send = async (base: string): Promise<Response> =>
    fetch(`${base}${path}`, await withCookieAuth({ ...options, headers }));

  let res: Response;
  try {
    res = await send(primaryBaseUrl);
  } catch (primaryErr: any) {
    if (isDevelopmentEnvironment()) {
      const altBaseUrl = primaryBaseUrl.includes('localhost')
        ? primaryBaseUrl.replace('localhost', '127.0.0.1')
        : primaryBaseUrl.includes('127.0.0.1')
        ? primaryBaseUrl.replace('127.0.0.1', 'localhost')
        : null;

      if (altBaseUrl) {
        try {
          res = await send(altBaseUrl);
        } catch {
          throw new Error(
            'Unable to connect to server. Please check your network connection or try again.'
          );
        }
      } else {
        throw new Error(
          'Unable to connect to server. Please check your network connection or try again.'
        );
      }
    } else {
      if (primaryErr instanceof TypeError || primaryErr?.name === 'TypeError') {
        throw new Error(
          'Unable to connect to server. Please check your network connection or try again.'
        );
      }
      throw primaryErr;
    }
  }

  // A stale or missing CSRF token (expired, or the session was re-issued elsewhere): fetch a new one and retry once.
  if (res.status === 403 && UNSAFE_METHODS.has((options.method || 'GET').toUpperCase())) {
    const detail = await res.clone().text().catch(() => '');
    if (detail.includes('CSRF')) {
      csrfToken = null;
      res = await send(primaryBaseUrl);
    }
  }

  // Handle 401 Unauthorized with cookie refresh and redirect
  if (res.status === 401) {
    const isAuthEndpoint =
      path.includes('/api/auth/login') ||
      path.includes('/api/auth/refresh') ||
      path.includes('/api/auth/phone/otp/verify') ||
      path.includes('/api/auth/register');

    if (!isAuthEndpoint) {
      refreshBlockedByMaintenance = false;
      const refreshed = await attemptTokenRefresh();
      if (!refreshed && refreshBlockedByMaintenance) {
        throw new Error('The platform is under maintenance. Please try again shortly.');
      }
      if (refreshed) {
        const retryRes = await send(primaryBaseUrl);
        if (retryRes.ok) {
          if (retryRes.status === 204) return undefined as T;
          return retryRes.json() as Promise<T>;
        }
        res = retryRes;
      } else {
        handleAuthFailure();
      }
    } else {
      handleAuthFailure();
    }
  }

  if (res.status === 403) {
    const locked = res.headers.get('x-tenant-locked');
    if (locked) {
      let message = 'Access to this organisation is currently blocked.';
      try { const body = await res.clone().json(); if (typeof body?.detail === 'string') message = body.detail; } catch { /* keep default */ }
      raiseLocked({ status: locked, message });
    }
  }

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const text = await res.text();
      try {
        const err = JSON.parse(text);
        if (res.status === 503 && err && err.maintenance === true) {
          raiseMaintenance(typeof err.detail === 'string' ? err.detail : 'The platform is under maintenance.');
          const info: MaintenanceInfo = {
            message: typeof err.detail === 'string' ? err.detail : 'The system is under maintenance.',
            scope: err.scope === 'tenant' ? 'tenant' : 'global',
            expiresAt: typeof err.expires_at === 'string' ? err.expires_at : null,
            retryAfterSeconds: Number(err.retry_after_seconds) || Number(res.headers.get('Retry-After')) || 300,
          };
          publishMaintenance(info);
          throw new MaintenanceError(info);
        }
        if (typeof err.detail === 'string') {
          detail = err.detail;
        } else if (Array.isArray(err.detail)) {
          detail = err.detail.map((e: any) => e.msg || JSON.stringify(e)).join(', ');
        } else if (typeof err.detail === 'object' && err.detail !== null) {
          detail = JSON.stringify(err.detail);
        } else if (err.message) {
          detail = err.message;
        }
      } catch (parseErr) {
        if (isMaintenanceError(parseErr)) throw parseErr;
        if (text && !text.includes('<!DOCTYPE') && !text.includes('<html')) {
          detail = text.slice(0, 150);
        }
      }
    } catch (e) {
      if (isMaintenanceError(e)) throw e;
    }
    if (res.status === 403 && detail.startsWith(FEATURE_DISABLED_PREFIX)) {
      detail = detail.slice(FEATURE_DISABLED_PREFIX.length).trim();
      if (typeof window !== 'undefined') {
        // The app's cached feature flags are stale (e.g. a module was switched
        // off in another tab); listeners refetch them so the UI can lock the
        // section instead of showing this error inside the page.
        window.dispatchEvent(new CustomEvent(FEATURE_DISABLED_EVENT, { detail: { message: detail } }));
      }
    }
    throw new Error(detail);
  }

  clearMaintenanceIfActive();

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  try {
    const data = JSON.parse(text);
    // Login, refresh, session, SSO verify and impersonation redeem all return the session's CSRF token.
    if (data && typeof data === 'object' && typeof (data as { csrf_token?: unknown }).csrf_token === 'string') {
      setCsrfToken((data as { csrf_token: string }).csrf_token);
    }
    return data as T;
  } catch {
    throw new Error(`Invalid response format from server (${res.status})`);
  }
}

// ─── Browser error reporting (sanitized, rate-limited; POST /api/client-errors) ─────────────
//
// Uncaught errors, unhandled rejections and React render errors (each app's error.tsx) are reported without tokens, cookies,
// headers, form values, a tenant id or the query string: only app, kind, release, message, stack and the route. The server adds
// service/environment, the correlation id and, from a valid session only, the tenant id.

export type ClientErrorKind = 'error' | 'unhandledrejection' | 'render';

export interface ClientErrorReport {
  app: AppId;
  kind: ClientErrorKind;
  release: string;
  message: string;
  stack: string;
  route: string;
}

const MAX_MESSAGE = 500;
const MAX_STACK = 3000;
const MAX_PER_PAGE_SESSION = 10;
const DEDUP_WINDOW_MS = 60_000;

const REDACTIONS: Array<[RegExp, string]> = [
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, 'Bearer [redacted]'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, '[jwt]'],
  [/\buniex_[a-z-]+_(?:at|rt|csrf)=[^\s;,]+/gi, '[session-cookie]'],
  [/(["']?(?:authorization|cookie|x-csrf-token|api[_-]?key|secret|password|passwd|token|access[_-]?token|refresh[_-]?token|session|otp|code|signature)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&"'}\]]+)/gi, '$1[redacted]'],
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]'],
  [/(?<![\w.])\+?\d[\d\s().-]{8,}\d(?![\w.])/g, '[number]'],
  [/\b[A-Fa-f0-9]{32,}\b/g, '[hex]'],
  [/\?[^\s)'"]*/g, '?[query-removed]'],
  [/#[^\s)'"]+/g, '#[fragment-removed]'],
];

/** Remove credentials, personal data and URL query strings from text and cap its length. */
export function sanitizeClientText(value: unknown, limit: number): string {
  let text = value === null || value === undefined ? '' : String(value);
  for (const [pattern, replacement] of REDACTIONS) text = text.replace(pattern, replacement);
  return text.slice(0, limit);
}

const IGNORED = [/ResizeObserver loop/i, /^Script error\.?$/i, /chrome-extension:\/\//i, /moz-extension:\/\//i, /Non-Error promise rejection/i];

let installed = false;
let sentThisPage = 0;
let reporting = false;
const recent = new Map<string, number>();

function currentRoute(): string {
  if (typeof window === 'undefined' || !window.location) return '';
  return window.location.pathname.slice(0, 200); // never the query string or fragment
}

/** Send one report. Never throws, never recurses, drops duplicates and anything over the per-page budget. */
export async function reportClientError(kind: ClientErrorKind, error: unknown, release?: string): Promise<boolean> {
  try {
    const app = getAppId();
    if (!app || reporting || sentThisPage >= MAX_PER_PAGE_SESSION) return false;
    const err = error as { message?: unknown; stack?: unknown } | string | null;
    const message = sanitizeClientText(typeof err === 'string' ? err : err?.message ?? 'unknown error', MAX_MESSAGE);
    if (!message || IGNORED.some((re) => re.test(message))) return false;
    const stack = sanitizeClientText(typeof err === 'object' && err ? err.stack ?? '' : '', MAX_STACK);
    const key = `${kind}|${message}`;
    const now = Date.now();
    const last = recent.get(key);
    if (last !== undefined && now - last < DEDUP_WINDOW_MS) return false;
    recent.set(key, now);
    sentThisPage += 1;
    reporting = true;
    const report: ClientErrorReport = {
      app, kind, release: sanitizeClientText(release ?? process.env['NEXT_PUBLIC_RELEASE'] ?? 'unknown', 40),
      message, stack, route: sanitizeClientText(currentRoute(), 200),
    };
    const res = await fetch(`${getApiBaseUrl()}/api/client-errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      keepalive: true,
    });
    return res.status === 204;
  } catch {
    return false; // reporting must never raise
  } finally {
    reporting = false;
  }
}

/** Install window-level handlers once per page. Call after setAppId(). */
export function installErrorReporting(options: { release?: string } = {}): void {
  if (installed || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  installed = true;
  window.addEventListener('error', (event: ErrorEvent) => {
    void reportClientError('error', event.error ?? event.message, options.release);
  });
  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    void reportClientError('unhandledrejection', event.reason, options.release);
  });
}

/** Test hook. */
export function _resetErrorReportingForTests(): void {
  installed = false;
  sentThisPage = 0;
  reporting = false;
  recent.clear();
}
