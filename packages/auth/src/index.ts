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

export type { AuthToken, AuthSession, User, UserRole, AuthContext } from './types';
export { verifyToken, decodeToken, createToken } from './jwt';
export {
  getAuthHeader,
  setAuthCookie,
  clearAuthCookie,
  getStoredToken,
  setStoredToken,
  getStoredRefreshToken,
  setStoredRefreshToken,
  getStoredTenantId,
  setStoredTenantId,
  clearStoredTokens,
} from './storage';
export { checkPermission, hasRole, hasAnyRole } from './permissions';

