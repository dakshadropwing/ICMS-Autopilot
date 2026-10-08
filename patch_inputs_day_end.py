import re

with open('apps/admin/src/app/(portal)/components/DayEndReportSection.tsx', 'r') as f:
    content = f.read()

old_input = 'className="text-xs border border-[var(--border-soft)] rounded-lg px-2.5 py-1.5 w-44 focus:border-blue-500 focus:outline-none"'
new_input = 'className="text-xs border border-[var(--border-strong)] bg-[var(--bg-card)] rounded-md px-2.5 py-1.5 w-44 focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] shadow-xs transition-shadow"'

content = content.replace(old_input, new_input)

with open('apps/admin/src/app/(portal)/components/DayEndReportSection.tsx', 'w') as f:
    f.write(content)

print("Patched DayEndReportSection inputs")
