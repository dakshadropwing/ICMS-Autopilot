import re

with open('apps/admin/src/app/(portal)/page.tsx', 'r') as f:
    content = f.read()

old_select = 'className="w-full text-xs px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded text-[var(--text-primary)] focus:outline-none"'
new_select = 'className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] text-[var(--text-primary)] transition-all"'

content = content.replace(old_select, new_select)

with open('apps/admin/src/app/(portal)/page.tsx', 'w') as f:
    f.write(content)

print("Patched all select inputs in page.tsx")
