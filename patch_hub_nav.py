import re

with open("apps/admin/src/app/(portal)/layout.tsx", "r") as f:
    c = f.read()

old_hub_section = """  {
    name: 'Hub Management',
    items: [
      { href: '/hubs', label: 'Hubs', icon: Building2, roles: ['operations', 'hub_manager'] },
    ],
  },"""

new_hub_section = """  {
    name: 'Hub Management & Operations',
    items: [
      { href: '/hubs', label: 'Hub Workspaces', icon: Building2, roles: ['operations', 'hub_manager'] },
      { href: '/manifest', label: 'Inward & Dispatch', icon: FileSpreadsheet, roles: ['operations', 'hub_manager'] },
      { href: '/cash-reconciliation', label: 'Cash Reconciliation', icon: Banknote, roles: ['operations', 'hub_manager'] },
      { href: '/vendor-bills', label: 'Vendor / Linehaul Bills', icon: Landmark, roles: ['operations', 'hub_manager'] },
      { href: '/reports', label: 'Hub Reports', icon: BarChart3, roles: ['operations', 'hub_manager'] },
    ],
  },"""

c = c.replace(old_hub_section, new_hub_section)

# Ensure roles are updated in the route guard just in case Operations doesn't have access to /vendor-bills
with open("apps/admin/src/app/(portal)/layout.tsx", "w") as f:
    f.write(c)

