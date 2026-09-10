/**
 * Role-based permission checking for UNiEx platform
 */
import type { User, UserRole } from './types';
export declare const ROLE_PERMISSIONS: Record<UserRole, string[]>;
export declare function hasRole(user: User | null, role: UserRole): boolean;
export declare function hasAnyRole(user: User | null, roles: UserRole[]): boolean;
export declare function checkPermission(user: User | null, permission: string): boolean;
export declare function requirePermission(user: User | null, permission: string): void;
//# sourceMappingURL=permissions.d.ts.map