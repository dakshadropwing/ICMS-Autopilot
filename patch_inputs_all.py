import re

with open('apps/admin/src/app/(portal)/page.tsx', 'r') as f:
    content = f.read()

# The old input class pattern
old_input = 'className="w-full text-xs px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"'
new_input = 'className="w-full px-2 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] placeholder:text-[var(--text-muted)] transition-all"'

content = content.replace(old_input, new_input)

with open('apps/admin/src/app/(portal)/page.tsx', 'w') as f:
    f.write(content)

print("Patched all other inputs in page.tsx")
