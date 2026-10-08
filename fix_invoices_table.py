import os

path = 'apps/admin/src/app/(portal)/components/InvoicesSection.tsx'
with open(path, 'r') as f:
    content = f.read()

# Fix the STATUS_COLORS mapping to tailwind classes
new_status_colors = """const STATUS_COLORS: Record<string, string> = {
  delivered:       'bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400',
  pickup_assigned: 'bg-sky-500/10 text-sky-700 border-sky-500/20 dark:text-sky-400',
  dispatched:      'bg-sky-500/10 text-sky-700 border-sky-500/20 dark:text-sky-400',
  in_transit:      'bg-purple-500/10 text-purple-700 border-purple-500/20 dark:text-purple-400',
  out_for_delivery:'bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-400',
  awb_generated:   'bg-gray-500/10 text-gray-700 border-gray-500/20 dark:text-gray-400',
  booked:          'bg-gray-500/10 text-gray-700 border-gray-500/20 dark:text-gray-400',
  received_hub:    'bg-gray-500/10 text-gray-700 border-gray-500/20 dark:text-gray-400',
  ndr:             'bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-400',
  cancelled:       'bg-rose-500/10 text-rose-700 border-rose-500/20 dark:text-rose-400',
};"""

# Replace old STATUS_COLORS
import re
content = re.sub(r'const STATUS_COLORS: Record<string, string> = \{.*?\};', new_status_colors, content, flags=re.DOTALL)

# Fix filter inputs
old_amount_input = """<input
                      type="text"
                      placeholder="Filter amount..."
                      value={colFilters.amount}
                      onChange={e => setColFilters(f => ({ ...f, amount: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-hover)] outline-none text-right"
                    />"""

new_amount_input = """<input
                      type="text"
                      placeholder="Filter amount..."
                      value={colFilters.amount}
                      onChange={e => setColFilters(f => ({ ...f, amount: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-xs font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none text-right"
                    />"""
content = content.replace(old_amount_input, new_amount_input)

# Fix Shipment Status badges
old_badge = """<span className={`badge ${badgeCls}`}>
                          {s.status.replace(/_/g, ' ')}
                        </span>"""
new_badge = """<span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${badgeCls}`}>
                          {s.status.replace(/_/g, ' ')}
                        </span>"""
content = content.replace(old_badge, new_badge)
content = content.replace("const badgeCls = STATUS_COLORS[statusKey] || 'badge-gray';", "const badgeCls = STATUS_COLORS[statusKey] || 'bg-gray-500/10 text-gray-700 border-gray-500/20 dark:text-gray-400';")

# Fix Performa Status badges
content = content.replace('bg-emerald-50 text-emerald-700 border border-emerald-200', 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400')
content = content.replace('bg-amber-50 text-amber-700 border border-amber-200', 'bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-400')
content = content.replace('rounded-full text-xs font-bold', 'rounded-md text-[11px] font-bold')

# Fix Customs Action buttons
content = content.replace('bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300 shadow-sm', 'bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white border-[var(--brand-primary)] shadow-sm')
content = content.replace('text-amber-700', 'text-white') # For the Edit3 icon

# Fix icon button (printer)
content = content.replace('hover:bg-emerald-50 text-emerald-700 border border-emerald-200', 'hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border border-[var(--border-strong)]')

with open(path, 'w') as f:
    f.write(content)
print("InvoicesSection.tsx updated.")
