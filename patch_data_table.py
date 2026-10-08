import re

with open('apps/admin/src/app/globals.css', 'r') as f:
    content = f.read()

# Pattern to replace `.data-table` rules
old_data_table_rules = re.search(r'\.data-table \{.*?/\* ── Page header ───────────────────────────────────────────────────────── \*/', content, re.DOTALL)

if not old_data_table_rules:
    print("Could not find data-table CSS block!")
    exit(1)

new_data_table_rules = """/* ── Data Tables (CRM & Operations Unified Style) ────────────────────────── */
.data-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 0.8125rem;
  background: var(--bg-card);
}
.data-table thead {
  position: sticky;
  top: 0;
  z-index: 2;
}
.data-table thead tr {
  background: var(--bg-surface);
}
/* Ensure the first and last th have border radii for the header strip */
.data-table thead tr:first-child th:first-child {
  border-top-left-radius: 0.5rem;
}
.data-table thead tr:first-child th:last-child {
  border-top-right-radius: 0.5rem;
}

.data-table thead th {
  padding: 0.875rem 1rem;
  text-align: left;
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-muted);
  white-space: nowrap;
  user-select: none;
  border-bottom: 1px solid var(--border-soft);
  border-top: 1px solid var(--border-soft);
}
.data-table thead th.is-sortable {
  cursor: pointer;
  transition: color 150ms ease, background-color 150ms ease;
}
.data-table thead th.is-sortable:hover { 
  color: var(--brand-hover);
  background-color: var(--bg-surface-hover);
}
/* Per-column filter row — a second <tr> of plain <td>s or <th>s inside the same <thead> */
.data-table thead tr:nth-child(2) th,
.data-table thead tr:nth-child(2) td {
  padding: 0.5rem 0.75rem;
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-soft);
  border-top: none;
}
.data-table tbody tr {
  transition: background 150ms ease;
}
.data-table tbody tr td {
  padding: 1rem;
  border-bottom: 1px solid var(--border-soft);
  color: var(--text-primary);
  vertical-align: middle;
}
.data-table tbody tr:hover td {
  background: var(--bg-surface-hover);
}
.data-table tbody tr:last-child td {
  border-bottom: none;
}
.data-table tbody tr.is-selected td {
  background: color-mix(in srgb, var(--brand-primary) 5%, transparent);
}
.data-table .cell-mono {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.8em;
  letter-spacing: -0.01em;
  font-weight: 600;
  color: var(--text-primary);
}
.data-table .cell-sub {
  color: var(--text-subtle);
  font-size: 0.75rem;
  font-weight: 500;
}
.data-table .cell-empty {
  text-align: center;
  padding: 3rem 1rem;
  color: var(--text-muted);
  font-style: italic;
}

/* ── Page header ───────────────────────────────────────────────────────── */"""

content = content.replace(old_data_table_rules.group(0), new_data_table_rules)

with open('apps/admin/src/app/globals.css', 'w') as f:
    f.write(content)

print("Updated data-table css")
