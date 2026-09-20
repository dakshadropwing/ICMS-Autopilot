/**
 * Shared RBAC gate for admin-panel navigation surfaces (sidebar, command
 * palette). `roles` lists which non-admin roles may see an item —
 * admin/superadmin always pass. Keep this in sync with what each role
 * actually holds server-side in backend/app/core/rbac.py's
 * DEFAULT_ROLE_PERMISSIONS: a link a role can't act on shouldn't be offered.
 */
export function canSeeNavItem(item: { roles?: string[] }, role: string | undefined): boolean {
  if (role === 'admin' || role === 'superadmin') return true;
  return !!item.roles && item.roles.includes(role ?? '');
}
