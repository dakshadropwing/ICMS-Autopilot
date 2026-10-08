import os

path = 'apps/admin/src/app/(portal)/components/PaymentsSection.tsx'
with open(path, 'r') as f:
    content = f.read()

# Fix STATUS_BADGE
new_status_badge = """const STATUS_BADGE: Record<string, { icon: typeof CheckCircle; cls: string; label: string }> = {
  paid:    { icon: CheckCircle, cls: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400',  label: 'Paid' },
  pending: { icon: Clock,       cls: 'bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-400',  label: 'Pending' },
  failed:  { icon: XCircle,     cls: 'bg-rose-500/10 text-rose-700 border-rose-500/20 dark:text-rose-400',    label: 'Failed' },
};"""
import re
content = re.sub(r'const STATUS_BADGE: Record<string, \{.*?\}\} = \{.*?\};', new_status_badge, content, flags=re.DOTALL)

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

# Fix render badge
old_render_badge = """<span className={sb.cls}>
                          <Ic size={12} className="mr-1" /> {sb.label}
                        </span>"""
new_render_badge = """<span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${sb.cls}`}>
                          <Ic size={12} className="mr-1" /> {sb.label}
                        </span>"""
content = content.replace(old_render_badge, new_render_badge)

# Fix button background
content = content.replace('bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300', 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300')

with open(path, 'w') as f:
    f.write(content)
print("PaymentsSection updated.")
