import re

with open('apps/admin/src/app/(portal)/components/PackageCategoriesSection.tsx', 'r') as f:
    content = f.read()

# Replace the custom table with data-table
old_table = r'<table className="w-full text-left text-sm text-gray-700">.*?<thead.*?</thead>\s*<tbody className="divide-y divide-gray-100">'
new_table = """<table className="data-table">
            <thead>
              <tr>
                <th>Code / Label</th>
                <th>Description</th>
                <th>Flags</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>"""

content = re.sub(old_table, new_table, content, flags=re.DOTALL)

# Also fix the hover background in tr
content = re.sub(r'<tr key=\{cat\.id\} className="hover:bg-gray-50/50 transition-colors group">', r'<tr key={cat.id}>', content)

# Fix the modal styles
content = content.replace('bg-white dark:bg-slate-900', 'bg-[var(--bg-card)]')
content = content.replace('border-slate-200 dark:border-white/10', 'border-[var(--border-soft)]')

# Update input fields inside the modal to match CRM style
old_input = r'className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-\[var\(--brand-primary\)\]/20 focus:border-\[var\(--brand-primary\)\]"'
new_input = r'className="w-full px-3 py-2 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] text-[var(--text-primary)] transition-all"'
content = re.sub(old_input, new_input, content)

with open('apps/admin/src/app/(portal)/components/PackageCategoriesSection.tsx', 'w') as f:
    f.write(content)

print("Patched PackageCategoriesSection")
