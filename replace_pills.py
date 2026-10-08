import re

file_path = 'apps/admin/src/app/(portal)/components/InvoicesSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

# We will literally find this exact block
old_block = """          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'all', label: 'All Performa' },
              { id: 'draft', label: 'Needs Review (Draft)' },
              { id: 'confirmed', label: 'Confirmed' },
              { id: 'delivered', label: 'Delivered' },
            ].map(p => (
              <button
                key={p.id}
                onClick={() => setStatusPill(p.id)}
                className={`filter-pill ${statusPill === p.id ? 'filter-pill--active' : ''}`}
              >
                {p.label}
              </button>
            ))}
          </div>"""

new_block = """          <nav className="-mb-px flex gap-6 overflow-x-auto border-b border-[var(--border-soft)] w-full mt-4 md:mt-0" aria-label="Tabs">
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
          </nav>"""

content = content.replace(old_block, new_block)

with open(file_path, 'w') as f:
    f.write(content)
print("Replaced pills with tabs.")
