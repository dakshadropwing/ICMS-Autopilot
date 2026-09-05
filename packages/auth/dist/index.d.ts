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
 * - Cookie management (once migrated to httpOnly)
 */
export type { AuthToken, AuthSession, User, UserRole } from './types';
export { verifyToken, decodeToken, createToken } from './jwt';
export { getAuthHeader, setAuthCookie, clearAuthCookie } from './storage';
export { checkPermission, hasRole, hasAnyRole } from './permissions';
//# sourceMappingURL=index.d.ts.map