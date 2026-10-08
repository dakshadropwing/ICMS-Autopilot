import re

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'r') as f:
    content = f.read()

# Replace hardcoded layout hex colors
content = content.replace('bg-[#f4f6f8]', 'bg-transparent')
content = content.replace('text-[#333]', 'text-[var(--text-primary)]')
content = content.replace('bg-[#1c2438]', 'bg-[var(--brand-primary)]')

# Fix outer panel borders
content = content.replace(
    'className="border border-gray-300 rounded bg-[var(--bg-card)] relative pt-4 pb-3 px-3 shadow-sm"',
    'className="premium-bezel relative pt-5 pb-4 px-5 shadow-xs"'
)
content = content.replace(
    'className="border border-gray-300 rounded bg-[var(--bg-card)] relative pt-4 pb-3 px-3 shadow-sm h-full flex flex-col"',
    'className="premium-bezel relative pt-5 pb-4 px-5 shadow-xs h-full flex flex-col"'
)
content = content.replace(
    'absolute -top-2.5 left-3 bg-[#1c2438] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide',
    'absolute -top-3 left-4 bg-[var(--brand-primary)] text-white px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-widest shadow-sm'
)
content = content.replace(
    'absolute -top-2.5 left-3 bg-[var(--brand-primary)] text-white px-3 py-0.5 rounded-full text-[10px] font-bold tracking-wide',
    'absolute -top-3 left-4 bg-[var(--brand-primary)] text-white px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-widest shadow-sm'
)
content = content.replace(
    'border border-[var(--border-strong)] rounded-sm focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] text-xs text-gray-800 bg-[var(--bg-card)]',
    'border border-[var(--border-strong)] rounded-md focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] text-xs text-[var(--text-primary)] bg-[var(--bg-card)] shadow-xs transition-shadow'
)
content = content.replace('text-gray-800', 'text-[var(--text-primary)]')
content = content.replace('text-gray-700', 'text-[var(--text-secondary)]')
content = content.replace('text-gray-600', 'text-[var(--text-secondary)]')
content = content.replace('text-gray-500', 'text-[var(--text-muted)]')
content = content.replace('bg-gray-100', 'bg-[var(--bg-surface-hover)]')
content = content.replace('border-gray-200', 'border-[var(--border-soft)]')
content = content.replace('border-gray-300', 'border-[var(--border-strong)]')

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'w') as f:
    f.write(content)

print("Patched Create Booking")
