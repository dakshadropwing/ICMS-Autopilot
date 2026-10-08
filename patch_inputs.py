import re

with open('apps/admin/src/app/(portal)/components/DashboardSection.tsx', 'r') as f:
    content = f.read()

# Replace inputs in table
old_input_class = 'className="w-full px-2 py-1 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white"'
new_input_class = 'className="w-full px-2 py-1 border border-[var(--border-strong)] rounded-md text-xs font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] shadow-xs transition-shadow"'

content = content.replace(old_input_class, new_input_class)

with open('apps/admin/src/app/(portal)/components/DashboardSection.tsx', 'w') as f:
    f.write(content)

print("Updated inputs")
