import re

with open("apps/admin/src/lib/navAccess.ts", "r") as f:
    c = f.read()

new_logic = """export function canSeeNavItem(item: { roles?: string[], href?: string }, role: string | undefined): boolean {
  if (!role) return false;
  
  // Explicitly hide Field Operations (delivery UI) from admins - it's a mobile interface for drivers
  if (item.href === '/delivery' && (role === 'admin' || role === 'superadmin')) {
    return false;
  }
  
  if (role === 'admin' || role === 'superadmin') return true;
  return !!item.roles && item.roles.includes(role);
}"""

c = re.sub(r"export function canSeeNavItem.*?return !!item\.roles && item\.roles\.includes\(role\);\n}", new_logic, c, flags=re.DOTALL)

with open("apps/admin/src/lib/navAccess.ts", "w") as f:
    f.write(c)
