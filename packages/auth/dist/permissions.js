/**
 * Role-based permission checking for UNiEx platform
 */
export const ROLE_PERMISSIONS = {
    superadmin: ['*'], // All permissions
    admin: [
        'shipments:read',
        'shipments:write',
        'users:read',
        'users:write',
        'crm:read',
        'crm:write',
        'reports:read',
        'support:read',
        'support:write',
    ],
    finance: [
        'payments:read',
        'payments:write',
        'invoices:read',
        'reports:read',
        'wallet:read',
        'wallet:write',
    ],
    operations: [
        'shipments:read',
        'shipments:write',
        'pickup:read',
        'pickup:write',
        'delivery:read',
        'delivery:write',
    ],
    pickup_executive: [
        'shipments:read',
        'pickup:read',
        'pickup:write',
    ],
    delivery_executive: [
        'shipments:read',
        'delivery:read',
        'delivery:write',
    ],
    customer: [
        'shipments:read',
        'shipments:write',
        'profile:read',
        'profile:write',
        'support:read',
        'support:write',
    ],
    viewer: [
        'reports:read',
        'profile:read',
    ],
};
export function hasRole(user, role) {
    if (!user)
        return false;
    if (user.role === 'superadmin')
        return true;
    return user.role === role;
}
export function hasAnyRole(user, roles) {
    if (!user)
        return false;
    if (user.role === 'superadmin')
        return true;
    return roles.includes(user.role);
}
export function checkPermission(user, permission) {
    if (!user)
        return false;
    if (user.role === 'superadmin')
        return true;
    const userPermissions = ROLE_PERMISSIONS[user.role] || [];
    if (userPermissions.includes('*'))
        return true;
    return userPermissions.includes(permission);
}
export function requirePermission(user, permission) {
    if (!checkPermission(user, permission)) {
        throw new Error(`User does not have permission: ${permission}`);
    }
}
//# sourceMappingURL=permissions.js.map