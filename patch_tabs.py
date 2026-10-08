import re

file_path = 'apps/admin/src/app/(portal)/components/InvoicesSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

old_pills = r"""        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-1\.5 p-1 bg-gray-100 rounded-lg overflow-x-auto w-full md:w-auto">
            \{\[
              \{ id: 'all', label: 'All Performa' \},
              \{ id: 'draft', label: 'Needs Review \(Draft\)' \},
              \{ id: 'confirmed', label: 'Confirmed' \},
              \{ id: 'delivered', label: 'Delivered' \},
            \]\.map\(p => \(
              <button
                key=\{p\.id\}
                onClick=\{.*?\}
                className=\{`filter-pill \$\{.*? \? 'filter-pill--active' : ''\}`\}
              >
                \{p\.label\}
              </button>
            \)\)\}
          </div>
        </div>"""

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
                className={`whitespace-nowrap border-b-2 py-3 px-1 text-sm font-medium transition-colors ${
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

content = re.sub(old_pills, new_tabs, content, flags=re.DOTALL)

with open(file_path, 'w') as f:
    f.write(content)
print("Tabs patched.")
