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
        'marketing:read',
        'marketing:write',
        'reports:read',
        'finance:read',
        'finance:write',
        'support:read',
        'support:write',
        'hubs:read',
        'hubs:write',
    ],
    finance: [
        'payments:read',
        'payments:write',
        'invoices:read',
        'reports:read',
        'wallet:read',
        'wallet:write',
        'pricing:read',
        'pricing:write',
    ],
    operations: [
        'shipments:read',
        'shipments:write',
        'pickup:read',
        'pickup:write',
        'delivery:read',
        'delivery:write',
        'tracking:read',
        'tracking:write',
        'hubs:read',
        'support:read',
        'support:write',
    ],
    marketing: [
        'crm:read',
        'crm:write',
        'coupons:read',
        'coupons:write',
        'cms:read',
        'cms:write',
        'reports:read',
        'support:read',
    ],
    crm: [
        'crm:read',
        'crm:write',
        'customers:read',
        'support:read',
        'support:write',
        'reports:read',
    ],
    hub_manager: [
        'hubs:read',
        'hubs:write',
        'shipments:read',
        'tracking:read',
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
    driver: [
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