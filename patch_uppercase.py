import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# Replace uppercase in LABEL
c = c.replace(
    'const LABEL = "block text-[10px] sm:text-[11px] font-bold text-ink-soft uppercase tracking-wider mb-1";',
    'const LABEL = "block text-[11px] sm:text-[12px] font-bold text-ink-soft mb-1";'
)

# Replace other random uppercase classes
c = c.replace('uppercase tracking-widest text-ink-muted', 'text-ink-soft')
c = c.replace('uppercase tracking-wider text-gray-400', 'text-gray-500')
c = c.replace('uppercase tracking-wide', '')
c = c.replace('uppercase tracking-widest', '')
c = c.replace('uppercase ', '')
c = c.replace(' uppercase', '')

with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)

