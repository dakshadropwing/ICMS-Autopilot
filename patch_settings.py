import re

file_path = 'apps/admin/src/app/(portal)/components/SettingsSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

replacements = {
    r'\btext-gray-900\b': 'text-[var(--text-primary)]',
    r'\btext-gray-800\b': 'text-[var(--text-primary)]',
    r'\btext-gray-700\b': 'text-[var(--text-secondary)]',
    r'\btext-gray-600\b': 'text-[var(--text-secondary)]',
    r'\btext-gray-500\b': 'text-[var(--text-muted)]',
    r'\btext-gray-400\b': 'text-[var(--text-muted)]',
    r'\btext-gray-300\b': 'text-[var(--text-muted)]',
    r'\bbg-gray-50/50\b': 'bg-[var(--bg-surface)]',
    r'\bbg-gray-50\b': 'bg-[var(--bg-surface)]',
    r'\bbg-gray-100\b': 'bg-[var(--bg-surface-hover)]',
    r'\bborder-gray-100\b': 'border-[var(--border-soft)]',
    r'\bborder-gray-200\b': 'border-[var(--border-soft)]',
    r'\bborder-gray-300\b': 'border-[var(--border-strong)]',
    r'\bbg-white\b': 'bg-[var(--bg-card)]',
    r'\bdark:bg-slate-900\b': 'bg-[var(--bg-card)]',
    r'\bdark:text-white\b': 'text-[var(--text-primary)]',
}

def replace_classes(match):
    inner = match.group(2)
    for old, new in replacements.items():
        inner = re.sub(old, new, inner)
    return match.group(1) + inner + match.group(3)

content = re.sub(r'(className=")(.*?)(")', replace_classes, content, flags=re.DOTALL)
content = re.sub(r'(className=\{`)(.*?)(`\})', replace_classes, content, flags=re.DOTALL)
content = re.sub(r'(className=\{\')(.*?)(\'\})', replace_classes, content, flags=re.DOTALL)

# Also fix the input class manually because it might not be in className=""
content = content.replace(
    "'w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[var(--brand-hover)] focus:border-[var(--brand-hover)] outline-none transition-shadow text-sm'",
    "'w-full px-4 py-3 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-xl focus:ring-2 focus:ring-[var(--brand-hover)] focus:border-[var(--brand-hover)] outline-none transition-shadow text-sm'"
)

with open(file_path, 'w') as f:
    f.write(content)

print("Patched SettingsSection.tsx")
