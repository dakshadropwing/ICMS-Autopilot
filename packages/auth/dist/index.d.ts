/**
 * @uniex/auth
 *
 * Shared authentication utilities for UNiEx platform.
 *
 * Includes:
 * - JWT utilities (decode, validate, refresh)
 * - Session management
 * - Role/permission checking
 * - Impersonation helpers
 * - Tenant selection storage (tokens are httpOnly cookies handled by the backend and @uniex/api-client)
 */
export type { AuthToken, AuthSession, User, UserRole, AuthContext } from './types';
export { verifyToken, decodeToken, createToken } from './jwt';
export { getStoredTenantId, setStoredTenantId, clearLegacyStoredTokens } from './storage';
export { checkPermission, hasRole, hasAnyRole } from './permissions';
//# sourceMappingURL=index.d.ts.map