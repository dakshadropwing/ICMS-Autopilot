with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'r') as f:
    content = f.read()

# 1. Remove AWB / KYC buttons
content = content.replace(
    '<button type="button" className="px-4 py-1.5 bg-[var(--brand-primary)] text-white rounded text-[11px] font-bold shadow">AWB</button>',
    ''
)
content = content.replace(
    '<button type="button" className="px-4 py-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] rounded text-[11px] font-bold">KYC</button>',
    ''
)

# 2. Remove Magnifying Glass buttons
content = content.replace(
    '<button type="button" className="bg-[var(--brand-primary)] text-white p-1.5 rounded"><Search size={12} /></button>',
    ''
)

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'w') as f:
    f.write(content)

print("Dummy buttons removed!")
