import re

file_path = 'apps/admin/src/app/(portal)/components/InvoicesSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

# The filter row is currently a tr
filter_tr = r"""                {/* Per Column Search Row */}
                <tr className="bg-\[var\(--bg-surface\)\] border-b border-\[var\(--border-soft\)\]">
                  <td className="p-1\.5">
                    <input
                      type="text"
                      placeholder="Filter booking\.\.\."
                      value=\{colFilters\.booking\}
                      onChange=\{e => setColFilters\(f => \(\{ \.\.\.f, booking: e\.target\.value \}\)\)\}
                      className="w-full px-2 py-1\.5 border border-\[var\(--border-strong\)\] rounded-md text-xs font-semibold text-\[var\(--text-primary\)\] placeholder:text-\[var\(--text-muted\)\] focus:outline-none focus:ring-1 focus:ring-\[var\(--brand-primary\)\] focus:border-\[var\(--brand-primary\)\] bg-\[var\(--bg-card\)\] outline-none"
                    />
                  </td>
                  <td className="p-1\.5">
                    <input
                      type="text"
                      placeholder="Filter customer\.\.\."
                      value=\{colFilters\.customer\}
                      onChange=\{e => setColFilters\(f => \(\{ \.\.\.f, customer: e\.target\.value \}\)\)\}
                      className="w-full px-2 py-1\.5 border border-\[var\(--border-strong\)\] rounded-md text-xs font-semibold text-\[var\(--text-primary\)\] placeholder:text-\[var\(--text-muted\)\] focus:outline-none focus:ring-1 focus:ring-\[var\(--brand-primary\)\] focus:border-\[var\(--brand-primary\)\] bg-\[var\(--bg-card\)\] outline-none"
                    />
                  </td>
                  <td className="p-1\.5 text-right">
                    <input
                      type="text"
                      placeholder="Filter amount\.\.\."
                      value=\{colFilters\.amount\}
                      onChange=\{e => setColFilters\(f => \(\{ \.\.\.f, amount: e\.target\.value \}\)\)\}
                      className="w-full px-2 py-1\.5 border border-\[var\(--border-strong\)\] rounded-md text-xs font-semibold text-\[var\(--text-primary\)\] placeholder:text-\[var\(--text-muted\)\] focus:outline-none focus:ring-1 focus:ring-\[var\(--brand-primary\)\] focus:border-\[var\(--brand-primary\)\] bg-\[var\(--bg-card\)\] outline-none text-right"
                    />
                  </td>
                  <td className="p-1\.5">
                    <input
                      type="text"
                      placeholder="Filter shipment status\.\.\."
                      value=\{colFilters\.status\}
                      onChange=\{e => setColFilters\(f => \(\{ \.\.\.f, status: e\.target\.value \}\)\)\}
                      className="w-full px-2 py-1\.5 border border-\[var\(--border-strong\)\] rounded-md text-xs font-semibold text-\[var\(--text-primary\)\] placeholder:text-\[var\(--text-muted\)\] focus:outline-none focus:ring-1 focus:ring-\[var\(--brand-primary\)\] focus:border-\[var\(--brand-primary\)\] bg-\[var\(--bg-card\)\] outline-none"
                    />
                  </td>
                  <td className="p-1\.5">
                    <input
                      type="text"
                      placeholder="Filter performa \(draft/confirmed\)\.\.\."
                      value=\{colFilters\.invoiceStatus\}
                      onChange=\{e => setColFilters\(f => \(\{ \.\.\.f, invoiceStatus: e\.target\.value \}\)\)\}
                      className="w-full px-2 py-1\.5 border border-\[var\(--border-strong\)\] rounded-md text-xs font-semibold text-\[var\(--text-primary\)\] placeholder:text-\[var\(--text-muted\)\] focus:outline-none focus:ring-1 focus:ring-\[var\(--brand-primary\)\] focus:border-\[var\(--brand-primary\)\] bg-\[var\(--bg-card\)\] outline-none"
                    />
                  </td>
                  <td className="p-1\.5"></td>
                </tr>"""

content = re.sub(filter_tr, "", content, flags=re.DOTALL)

# Insert it above the table inside a flex toolbar
toolbar = """
          <div className="flex flex-wrap items-center gap-3 p-4 border-b border-[var(--border-soft)] bg-[var(--bg-surface)]">
            <div className="flex-1 min-w-[200px]">
              <input
                type="text"
                placeholder="Booking..."
                value={colFilters.booking}
                onChange={e => setColFilters(f => ({ ...f, booking: e.target.value }))}
                className="w-full px-3 py-1.5 border border-[var(--border-strong)] rounded-md text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
              />
            </div>
            <div className="flex-1 min-w-[200px]">
              <input
                type="text"
                placeholder="Customer..."
                value={colFilters.customer}
                onChange={e => setColFilters(f => ({ ...f, customer: e.target.value }))}
                className="w-full px-3 py-1.5 border border-[var(--border-strong)] rounded-md text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
              />
            </div>
            <div className="flex-1 min-w-[140px]">
              <input
                type="text"
                placeholder="Amount..."
                value={colFilters.amount}
                onChange={e => setColFilters(f => ({ ...f, amount: e.target.value }))}
                className="w-full px-3 py-1.5 border border-[var(--border-strong)] rounded-md text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
              />
            </div>
            <div className="flex-1 min-w-[160px]">
              <input
                type="text"
                placeholder="Shipment status..."
                value={colFilters.status}
                onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                className="w-full px-3 py-1.5 border border-[var(--border-strong)] rounded-md text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
"""

# Find where the table wrapper starts, which is after `<div className="overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-sm">` (which we patched earlier to something else!)

# Let's just find the table tag and insert the toolbar before it. But we want the toolbar to be inside the rounded-xl wrapper.
# Our wrapper is: `<div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] overflow-x-auto ring-1 ring-black/5 dark:ring-white/5 @container">`
# Actually let's just do:
old_wrapper_full = r'<div className="rounded-xl border border-\[var\(--border-soft\)\] bg-\[var\(--bg-card\)\] shadow-\[0_2px_12px_rgba\(0,0,0,0\.02\)\] overflow-x-auto ring-1 ring-black/5 dark:ring-white/5 @container">'
new_wrapper_full = '<div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container">\n' + toolbar

content = re.sub(old_wrapper_full, new_wrapper_full, content)

with open(file_path, 'w') as f:
    f.write(content)

print("Moved filters to toolbar")
