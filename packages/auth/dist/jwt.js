/**
 * JWT utilities for UNiEx authentication
 *
 * To be implemented with actual token verification logic.
 * Currently a stub for monorepo structure.
 */
export function verifyToken(token) {
    // TODO: Implement JWT verification with backend public key
    console.warn('verifyToken not yet implemented in @uniex/auth');
    return false;
}
export function decodeToken(token) {
    // TODO: Implement JWT decoding
    console.warn('decodeToken not yet implemented in @uniex/auth');
    return null;
}
export function createToken(payload, expiresIn) {
    // TODO: Implement token creation (for backend-to-app communication)
    console.warn('createToken not yet implemented in @uniex/auth');
    return {
        access_token: '',
        token_type: 'bearer',
        expires_in: expiresIn,
    };
}
//# sourceMappingURL=jwt.js.map