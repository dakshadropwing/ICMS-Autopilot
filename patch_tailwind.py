import os
import re

directory = 'apps/admin/src/app/(portal)'

replacements = {
    r'\bbg-white\b': 'bg-[var(--bg-card)]',
    r'\bborder-slate-200\b': 'border-[var(--border-soft)]',
    r'\bborder-slate-300\b': 'border-[var(--border-strong)]',
    r'\bbg-slate-50\b': 'bg-[var(--bg-surface)]',
    r'\bbg-slate-100\b': 'bg-[var(--bg-surface-hover)]',
    r'\btext-slate-900\b': 'text-[var(--text-primary)]',
    r'\btext-slate-800\b': 'text-[var(--text-primary)]',
    r'\btext-slate-700\b': 'text-[var(--text-secondary)]',
    r'\btext-slate-600\b': 'text-[var(--text-secondary)]',
    r'\btext-slate-500\b': 'text-[var(--text-muted)]',
    r'\btext-slate-400\b': 'text-[var(--text-muted)]',
}

def process_file(filepath):
    with open(filepath, 'r') as f:
        content = f.read()

    original_content = content
    
    # We want to replace inside className="..." or className={`...`}
    def replace_classes(match):
        inner = match.group(2)
        for old, new in replacements.items():
            inner = re.sub(old, new, inner)
        return match.group(1) + inner + match.group(3)
        
    # Match className="..."
    content = re.sub(r'(className=")(.*?)(")', replace_classes, content, flags=re.DOTALL)
    # Match className={`...`}
    content = re.sub(r'(className=\{`)(.*?)(`\})', replace_classes, content, flags=re.DOTALL)
    # Match className={cn(...)} - a bit harder, but we can just replace everywhere if it's safe.
    # Since Tailwind classes are very specific, replacing them globally in a TSX file is usually safe.
    
    for old, new in replacements.items():
        content = re.sub(old, new, content)

    if content != original_content:
        with open(filepath, 'w') as f:
            f.write(content)
        print(f"Updated {filepath}")

for root, _, files in os.walk(directory):
    for file in files:
        if file.endswith('.tsx') or file.endswith('.ts'):
            # Skip CRM files, they already use TONES correctly and sometimes use slate explicitly
            if 'crm' in root or 'crm' in file:
                continue
            process_file(os.path.join(root, file))

print("Done patching.")
