import re
import os
import glob

replacements = {
    r'\btext-gray-900\b': 'text-[var(--text-primary)]',
    r'\btext-gray-800\b': 'text-[var(--text-primary)]',
    r'\btext-gray-700\b': 'text-[var(--text-secondary)]',
    r'\btext-gray-600\b': 'text-[var(--text-secondary)]',
    r'\btext-gray-500\b': 'text-[var(--text-muted)]',
    r'\btext-gray-400\b': 'text-[var(--text-muted)]',
    r'\btext-gray-300\b': 'text-[var(--text-muted)]',
    r'\bbg-gray-50\b': 'bg-[var(--bg-surface)]',
    r'\bbg-gray-100\b': 'bg-[var(--bg-surface-hover)]',
    r'\bborder-gray-200\b': 'border-[var(--border-soft)]',
    r'\bborder-gray-300\b': 'border-[var(--border-strong)]',
}

def replace_classes(match):
    inner = match.group(2)
    for old, new in replacements.items():
        inner = re.sub(old, new, inner)
    return match.group(1) + inner + match.group(3)

def patch_file(filepath):
    with open(filepath, 'r') as f:
        content = f.read()
    
    orig = content
    content = re.sub(r'(className=")(.*?)(")', replace_classes, content, flags=re.DOTALL)
    content = re.sub(r'(className=\{`)(.*?)(`\})', replace_classes, content, flags=re.DOTALL)
    
    if orig != content:
        with open(filepath, 'w') as f:
            f.write(content)
        print(f"Patched {filepath}")

patch_file('apps/admin/src/app/(portal)/components/ManifestSection.tsx')
patch_file('apps/admin/src/app/(portal)/components/DayEndReportSection.tsx')
patch_file('apps/admin/src/app/(portal)/pickup-ops/page.tsx')
