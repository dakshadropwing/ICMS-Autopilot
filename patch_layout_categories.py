import re

with open("apps/admin/src/app/(portal)/layout.tsx", "r") as f:
    c = f.read()

new_item = "      { href: '/package-categories', label: 'Package Categories', icon: Package, roles: ['operations', 'admin', 'superadmin'] },\n      { href: '/booking',"
c = c.replace("{ href: '/booking',", new_item)

with open("apps/admin/src/app/(portal)/layout.tsx", "w") as f:
    f.write(c)

with open("apps/admin/src/lib/navAccess.ts", "r") as f:
    n = f.read()

n = n.replace("'/shipments',", "'/shipments',\n      '/package-categories',")

with open("apps/admin/src/lib/navAccess.ts", "w") as f:
    f.write(n)
