import re

file_path = 'apps/admin/src/app/(portal)/components/InvoicesSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

# Replace thead properly
old_thead = 'className="bg-white dark:bg-[#111]/80 text-[var(--text-muted)] text-[11px] uppercase font-bold tracking-wider"'
new_thead = 'className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]"'
content = content.replace(old_thead, new_thead)

# Replace table wrapper
old_wrapper = '<div className="overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-sm">'
new_wrapper = '<div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] overflow-x-auto ring-1 ring-black/5 dark:ring-white/5 @container">'
content = content.replace(old_wrapper, new_wrapper)

with open(file_path, 'w') as f:
    f.write(content)
print("Fixed table wrapper and thead.")
