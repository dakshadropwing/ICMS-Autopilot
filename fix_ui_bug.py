import re

file_path = 'apps/admin/src/app/(portal)/components/InvoicesSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

# 1. Remove the injected toolbar
toolbar_regex = r'<div className="flex flex-wrap items-center gap-3 p-4 border-b border-\[var\(--border-soft\)\] bg-\[var\(--bg-surface\)\]">.*?</div>\s*<div className="overflow-x-auto">'
content = re.sub(toolbar_regex, '<div className="overflow-x-auto">', content, flags=re.DOTALL)

# 2. Inject the filter row back into the thead
filter_row = """
                <tr className="bg-[var(--bg-surface)] border-b border-[var(--border-soft)]">
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter booking..."
                      value={colFilters.booking}
                      onChange={e => setColFilters(f => ({ ...f, booking: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter customer..."
                      value={colFilters.customer}
                      onChange={e => setColFilters(f => ({ ...f, customer: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter amount..."
                      value={colFilters.amount}
                      onChange={e => setColFilters(f => ({ ...f, amount: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none text-right"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter shipment status..."
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter performa status..."
                      value={colFilters.invoiceStatus}
                      onChange={e => setColFilters(f => ({ ...f, invoiceStatus: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5"></td>
                </tr>
"""
# Insert before </thead>
content = content.replace("</thead>", filter_row + "              </thead>")

# 3. Replace pills with CRM tabs. 
# We'll just search for the start of the div wrapping the pills.
# It starts with: <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
# And ends with: </div>\n        </div>\n\n        {/* Active Filter Chips */}
pills_regex = r'<div className="flex flex-col md:flex-row md:items-center justify-between gap-4">\s*<div className="flex items-center gap-1\.5 p-1 bg-\[var\(--bg-surface-hover\)\] rounded-lg overflow-x-auto w-full md:w-auto">.*?</div>\s*</div>'

new_tabs = """        <div className="border-b border-[var(--border-soft)]">
          <nav className="-mb-px flex gap-6 overflow-x-auto" aria-label="Tabs">
            {[
              { id: 'all', label: 'All Performa' },
              { id: 'draft', label: 'Needs Review (Draft)' },
              { id: 'confirmed', label: 'Confirmed' },
              { id: 'delivered', label: 'Delivered' },
            ].map(p => (
              <button
                key={p.id}
                onClick={() => setStatusPill(p.id)}
                className={`whitespace-nowrap border-b-2 py-3 px-1 text-[13px] font-medium transition-colors ${
                  statusPill === p.id
                    ? "border-[var(--brand-primary)] text-[var(--brand-primary)]"
                    : "border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </nav>
        </div>"""

content = re.sub(pills_regex, new_tabs, content, flags=re.DOTALL)

with open(file_path, 'w') as f:
    f.write(content)
print("UI bugs fixed.")
