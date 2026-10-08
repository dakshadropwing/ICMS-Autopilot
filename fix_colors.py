import re

file_path = 'apps/admin/src/app/(portal)/components/InvoicesSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

new_status_colors = """const STATUS_COLORS: Record<string, string> = {
  delivered:       'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20',
  pickup_assigned: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20',
  dispatched:      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20',
  in_transit:      'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-400 dark:border-purple-500/20',
  out_for_delivery:'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20',
  awb_generated:   'bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-500/10 dark:text-gray-400 dark:border-gray-500/20',
  booked:          'bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-500/10 dark:text-gray-400 dark:border-gray-500/20',
  received_hub:    'bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-500/10 dark:text-gray-400 dark:border-gray-500/20',
  ndr:             'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20',
  cancelled:       'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20',
};"""

content = re.sub(r'const STATUS_COLORS: Record<string, string> = \{.*?\};', new_status_colors, content, flags=re.DOTALL)

# And fix the default fallback in the render loop:
content = re.sub(r"const badgeCls = STATUS_COLORS\[statusKey\] \|\| '.*?';", "const badgeCls = STATUS_COLORS[statusKey] || 'bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-500/10 dark:text-gray-400 dark:border-gray-500/20';", content)

# And fix the Confirmed badge manually rendered below:
old_confirmed = r'bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400'
new_confirmed = r'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20'
content = content.replace(old_confirmed, new_confirmed)

with open(file_path, 'w') as f:
    f.write(content)
print("Fixed invoice colors.")
