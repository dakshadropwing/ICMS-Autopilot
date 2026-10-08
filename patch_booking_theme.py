import re

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'r') as f:
    content = f.read()

replacements = {
    r'\bbg-white\b': 'bg-[var(--bg-surface)]',
    r'\bborder-gray-300\b': 'border-[var(--border-strong)]',
    r'\bborder-gray-200\b': 'border-[var(--border-soft)]',
    r'\bbg-gray-50\b': 'bg-[var(--bg-surface-hover)]',
    r'\bbg-gray-100\b': 'bg-[var(--bg-surface-hover)]',
    r'\bbg-gray-200\b': 'bg-[var(--bg-surface-hover)]',
    r'\btext-gray-900\b': 'text-[var(--text-primary)]',
    r'\btext-gray-800\b': 'text-[var(--text-primary)]',
    r'\btext-gray-700\b': 'text-[var(--text-secondary)]',
    r'\btext-gray-600\b': 'text-[var(--text-secondary)]',
    r'\btext-gray-500\b': 'text-[var(--text-muted)]',
    r'\btext-gray-400\b': 'text-[var(--text-muted)]',
    r'\bbg-\[\#1c2438\]\b': 'bg-[var(--brand-primary)]',
    r'\btext-\[\#1c2438\]\b': 'text-[var(--brand-primary)]',
    r'\bbg-\[\#0d1322\]\b': 'bg-[var(--brand-primary-hover)]',
    r'\boutline-none\b': 'outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)]',
    r'\btext-blue-600\b': 'text-[var(--brand-primary)]',
    r'\bbg-blue-500\b': 'bg-[var(--brand-primary)]',
    r'\bbg-blue-600\b': 'bg-[var(--brand-primary)]',
    r'\btext-red-500\b': 'text-rose-500',
    r'\bbg-\[\#48bb78\]\b': 'bg-emerald-600',
    r'\bhover:bg-\[\#38a169\]\b': 'hover:bg-emerald-700',
    r'\bbg-\[\#e53e3e\]\b': 'bg-rose-600',
    r'\bhover:bg-\[\#c53030\]\b': 'hover:bg-rose-700',
}

def replace_classes(match):
    inner = match.group(2)
    for old, new in replacements.items():
        inner = re.sub(old, new, inner)
    
    # Also deduplicate classes if we added focus:ring-1 multiple times
    inner = ' '.join(list(dict.fromkeys(inner.split())))
    return match.group(1) + inner + match.group(3)

content = re.sub(r'(className=")(.*?)(")', replace_classes, content, flags=re.DOTALL)
content = re.sub(r'(className=\{`)(.*?)(`\})', replace_classes, content, flags=re.DOTALL)

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'w') as f:
    f.write(content)

print("Booking section theme patched!")
