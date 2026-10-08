import re

with open("apps/admin/src/app/(portal)/layout.tsx", "r") as f:
    c = f.read()

# Remove Pickup Executives
c = re.sub(r"\{ href: '/pickup-executives'.*?\n", "", c)

# Remove Tracking
c = re.sub(r"\{ href: '/tracking'.*?\n", "", c)

# Remove Master Data category
c = re.sub(r"\{\s*name: 'Master Data',\s*items: \[\s*\{ href: '/master/senders'.*?\n\s*\{ href: '/master/receivers'.*?\n\s*\],\s*\},", "", c)

# Add operations role to /staff
c = re.sub(r"\{ href: '/staff',\s*label: 'Staff Management',\s*icon: UserCheck,\s*roles: \[\] \},",
           r"{ href: '/staff',     label: 'Staff Management', icon: UserCheck,  roles: ['operations'] },", c)

with open("apps/admin/src/app/(portal)/layout.tsx", "w") as f:
    f.write(c)

with open("apps/admin/src/lib/navAccess.ts", "r") as f:
    n = f.read()

n = n.replace("'/pickup-executives',", "")
n = n.replace("'/tracking',", "")
n = n.replace("'/master',", "")

with open("apps/admin/src/lib/navAccess.ts", "w") as f:
    f.write(n)
