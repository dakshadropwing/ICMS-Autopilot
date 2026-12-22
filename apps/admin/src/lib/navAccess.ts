/**
 * Shared RBAC gate for admin-panel navigation surfaces (sidebar, command palette, route guard).
 * Ensures:
 * - Operations staff only access operations & hub modules
 * - Marketing / CRM staff only access online marketing and CRM modules
 * - Finance staff only access finance, invoices, vendor bills, pricing, and financial reports
 * - Admin & Superadmin have full platform control including staff credential management.
 */

export function canSeeNavItem(item: { roles?: string[], href?: string }, role: string | undefined): boolean {
  if (!role) return false;
  
  // Explicitly hide Field Operations and rider personal self-service pages from admins
  const RIDER_ONLY_ROUTES = ['/delivery', '/my-incentives', '/my-wallet', '/cash-handover'];
  if (item.href && RIDER_ONLY_ROUTES.includes(item.href) && (role === 'admin' || role === 'superadmin')) {
    return false;
  }
  
  if (role === 'admin' || role === 'superadmin') return true;
  return !!item.roles && item.roles.includes(role);
}

export function landingPathFor(role: string | undefined): string {
  switch (role) {
    case 'marketing':
    case 'crm':
      return '/crm';
    case 'finance':
      return '/finance';
    case 'hub_manager':
      return '/hubs';
    case 'pickup_executive':
    case 'driver':
      return '/delivery';
    case 'operations':
    case 'admin':
    case 'superadmin':
    default:
      return '/';
  }
}

/**
 * Route protection: Checks whether a user with a given role is authorized to view a specific pathname.
 */
export function canAccessRoute(pathname: string, role: string | undefined): boolean {
  if (!role) return false;
  if (role === 'admin' || role === 'superadmin') return true;

  const normalized = pathname.toLowerCase().replace(/\/$/, '') || '/';

  // Common public / auth callback routes inside admin portal
  if (normalized.startsWith('/auth') || normalized.startsWith('/login')) {
    return true;
  }

  if (role === 'operations') {
    const allowedPrefixes = [
      '/',
      '/shipments',
      '/package-categories',
      '/booking',
      '/manifest',
      '/reports/day-end',
      '/delivery',
      '/my-incentives',
      '/my-wallet',
      '/wallet',
      '/delivery-partners',
      '/pricing',
      '/hubs',
      '/hub-reports',
      '/hub-agent',
      '/invoices',
      '/vendor-bills',
      '/cash-reconciliation',
      '/reports',
      '/customers',
      '/kyc',
      '/support',
      '/live-support',
      '/claims',
      '/ai-assistant',
      '/ai-assistant-console',
      '/ops-agent',
    ];
    return allowedPrefixes.some(p => normalized === p || normalized.startsWith(p + '/'));
  }

  if (role === 'marketing' || role === 'crm') {
    const allowedPrefixes = [
      '/crm',
      '/customers',
      '/coupons',
      '/blog',
      '/support',
      '/live-support',
      '/analytics',
      '/ai-assistant',
      '/ai-assistant-console',
    ];
    return allowedPrefixes.some(p => normalized === p || normalized.startsWith(p + '/'));
  }

  if (role === 'finance') {
    const allowedPrefixes = [
      '/finance',
      '/invoices',
      '/payments',
      '/vendor-bills',
      '/reports',
      '/incentives',
      '/wallet',
      '/cash-reconciliation',
      '/pricing',
      '/delivery-partners',
      '/analytics',
      '/shipments',
      '/package-categories',
      '/manifest',
      '/claims',
      '/ai-assistant',
      '/ai-assistant-console',
    ];
    return allowedPrefixes.some(p => normalized === p || normalized.startsWith(p + '/'));
  }

  if (role === 'hub_manager') {
    const allowedPrefixes = [
      '/hubs',
      '/hub-reports',
      '/hub-agent',
      '/shipments',
      '/package-categories',
      '/delivery-partners',
      '/vendor-bills',
      '/cash-reconciliation',
      '/reports',
      '/manifest',
      '/finance',
      '/invoices',
      '/payments',
      '/incentives',
      '/wallet',
      '/my-incentives',
      '/my-wallet',
      '/pricing',
      '/claims',
      '/ai-assistant',
      '/ai-assistant-console',
      '/ops-agent',
    ];
    return allowedPrefixes.some(p => normalized === p || normalized.startsWith(p + '/'));
  }

  if (role === 'sorting_staff' || role === 'dispatch_staff') {
    const allowedPrefixes = [
      '/hubs',
      '/hub-agent',
    ];
    return allowedPrefixes.some(p => normalized === p || normalized.startsWith(p + '/'));
  }

  if (role === 'pickup_executive' || role === 'driver') {
    const allowedPrefixes = [
      '/delivery',
      '/manifest',
      '/my-incentives',
      '/my-wallet',
      '/cash-handover',
    ];
    return allowedPrefixes.some(p => normalized === p || normalized.startsWith(p + '/'));
  }

  return false;
}
