import re

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'r') as f:
    content = f.read()

replacements = {
    r'bg-\[\#f4f6f8\]': 'bg-transparent',
    r'text-\[\#333\]': 'text-[var(--text-primary)]',
    r'bg-\[\#1c2438\]': 'bg-[var(--brand-primary)]',
    r'text-\[\#1c2438\]': 'text-[var(--brand-primary)]',
    r'border-\[\#1c2438\]': 'border-[var(--brand-primary)]',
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

print("Booking section theme patched 3!")
