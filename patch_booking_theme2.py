import re

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'r') as f:
    content = f.read()

replacements = {
    r'\bbg-\[\#f4f6f8\]\b': 'bg-transparent',
    r'\btext-\[\#333\]\b': 'text-[var(--text-primary)]',
    r'\bbg-\[\#1c2438\]\b': 'bg-[var(--brand-primary)]',
    r'\btext-\[\#1c2438\]\b': 'text-[var(--brand-primary)]',
    r'\btext-gray-500\b': 'text-[var(--text-muted)]',
    r'\btext-gray-600\b': 'text-[var(--text-secondary)]',
    r'\btext-gray-700\b': 'text-[var(--text-secondary)]',
    r'\btext-gray-800\b': 'text-[var(--text-primary)]',
    r'\bbg-white\b': 'bg-[var(--bg-surface)]',
    r'\bborder-gray-300\b': 'border-[var(--border-strong)]',
    r'\bborder-gray-200\b': 'border-[var(--border-soft)]',
    r'\bbg-gray-50\b': 'bg-[var(--bg-surface-hover)]',
    r'\bbg-gray-200\b': 'bg-[var(--bg-surface-hover)]',
}

def replace_classes(match):
    inner = match.group(2)
    for old, new in replacements.items():
        inner = re.sub(old, new, inner)
    
    inner = ' '.join(list(dict.fromkeys(inner.split())))
    return match.group(1) + inner + match.group(3)

content = re.sub(r'(className=")(.*?)(")', replace_classes, content, flags=re.DOTALL)
content = re.sub(r'(className=\{`)(.*?)(`\})', replace_classes, content, flags=re.DOTALL)

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'w') as f:
    f.write(content)

print("Booking section theme patched again!")
