import re

file_path = 'apps/admin/src/app/(portal)/components/InvoicesSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

old_footer = r'<div className="table-card__footer">\s*<span>Showing \{sortedShipments\.length\} of \{shipments\.length\} records in Performa Invoices</span>\s*<span className="text-xs font-semibold text-gray-600">\s*Total Amount: \{fmtCurr\(sortedShipments\.reduce\(\(a, s\) => a \+ \(s\.total_price \|\| 0\), 0\)\)\}\s*</span>\s*</div>'
new_footer = """<footer className="flex items-center justify-between gap-2 border-t border-[var(--border-soft)] bg-[var(--bg-card)] px-4 py-3 rounded-b-xl">
            <p className="text-xs tabular-nums text-[var(--text-subtle)]">
              Showing {sortedShipments.length} of {shipments.length} records in Performa Invoices
            </p>
            <p className="text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
              Total Amount: {fmtCurr(sortedShipments.reduce((a, s) => a + (s.total_price || 0), 0))}
            </p>
          </footer>"""

# The above regex might not match exactly due to spacing, so let's just do a string replace for the whole footer block.
content = re.sub(r'<div className="table-card__footer">.*?</div>', new_footer, content, flags=re.DOTALL)

with open(file_path, 'w') as f:
    f.write(content)
print("Fixed footer.")
