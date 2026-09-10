/**
 * JWT utilities for UNiEx authentication
 *
 * To be implemented with actual token verification logic.
 * Currently a stub for monorepo structure.
 */
import type { AuthToken } from './types';
export declare function verifyToken(token: string): boolean;
export declare function decodeToken(token: string): Record<string, unknown> | null;
export declare function createToken(payload: Record<string, unknown>, expiresIn: number): AuthToken;
//# sourceMappingURL=jwt.d.ts.map