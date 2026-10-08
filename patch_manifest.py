import re

with open('apps/admin/src/app/(portal)/components/ManifestSection.tsx', 'r') as f:
    content = f.read()

# Replace table with data-table
content = content.replace(
    '<table className="w-full text-left text-[11px] text-[var(--text-primary)]">',
    '<table className="data-table">'
)

content = content.replace(
    '<thead className="bg-[var(--bg-surface-hover)] font-bold text-[var(--text-primary)] uppercase tracking-tight border-b border-slate-200">',
    '<thead>'
)

# Also fix the hover background in tr
content = re.sub(r'<tr\s*key=\{s\.id\}\s*onClick=\{.*?\}\s*className={`cursor-pointer transition-colors \$\{\s*isSelected \? \'bg-blue-50/50 hover:bg-blue-50\' : \'hover:bg-\[var\(--bg-surface\)\]\'\s*\}`}s*>', r'<tr key={s.id} onClick={() => handleToggleSelect(s.id)} className={`cursor-pointer transition-colors ${isSelected ? "bg-blue-50/50 hover:bg-blue-50" : ""}`}>', content, flags=re.DOTALL)

with open('apps/admin/src/app/(portal)/components/ManifestSection.tsx', 'w') as f:
    f.write(content)

print("Patched ManifestSection")
